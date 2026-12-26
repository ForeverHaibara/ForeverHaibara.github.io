"""Build a public binary mirror and matching atlas snapshot from a raw export."""
import argparse
import hashlib
import io
import json
import re
import struct
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

from PIL import Image, ImageOps

# A presentation format only. Anyone with the public decoder can read it.
INVERT = bytes(reversed(range(256)))


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_bytes(data)
    temp.replace(path)


def encode(path):
    buf = io.BytesIO()
    with Image.open(path) as image:
        animated = getattr(image, "is_animated", False)
        frame = image if animated else ImageOps.exif_transpose(image)
        frame.save(buf, "WEBP", save_all=animated, quality=85, exif=b"", icc_profile=b"", xmp=b"")
    return buf.getvalue()


def pack(data):
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise ValueError("Expected WebP")
    return struct.pack("<4sI", b"CAT1", len(data)) + data.translate(INVERT)


def main(dump, snapshot, image_root=None, dry_run=False, force=False, legacy=None):
    base = dump.resolve().parent
    private = base / "publication"
    root = image_root or base / "cjhb-data-images"
    if (root / "images").exists():
        raise ValueError("Choose a clean mirror directory without legacy images")
    exclusions = set(json.loads((private / "image_exclusions.json").read_bytes()))
    overrides = json.loads((private / "image_overrides.json").read_bytes())
    for key in exclusions | set(overrides):
        if not re.fullmatch("[0-9a-f]{40}", key):
            raise ValueError("Expected a 40-character Baidu image ID")
    if exclusions.intersection(overrides):
        raise ValueError("Conflicting image rules")
    mapping = private / "image_mapping.json"
    cache = json.loads(mapping.read_bytes()) if mapping.exists() else {}
    current = {}
    paths = {}
    registry = dump / "image_registry.jsonl"
    if registry.exists():
        with registry.open(encoding="utf8") as rows:
            for row in map(json.loads, rows):
                key = Path(urlsplit(row["url"]).path).stem
                if set(row.get("aliases", [])) & (exclusions | set(overrides)):
                    raise ValueError(f"Review publication rules for identical photo {key}")
                path = dump / "images" / row["path"]
                if not path.resolve().is_relative_to((dump / "images").resolve()):
                    raise ValueError("Invalid registry path")
                if digest(path.read_bytes()) != row["sha256"]:
                    raise ValueError(f"Corrupt photo {key}")
                paths[row["url"]] = path
    else:
        # Legacy snapshots before the first offline import.
        with (dump / "assets_manifest.jsonl").open(encoding="utf8") as rows:
            for row in map(json.loads, rows):
                if row["status"] == "ok":
                    folder, name = Path(row["local_path"].replace(chr(92), "/")).parts[-2:]
                    paths[row["image_url"]] = dump / "images" / folder / name
    stats = dict(written=0, excluded=0, replaced=0)
    expected = set()

    def resource(key, url, replaced):
        if key in current:
            return current[key]["id"]
        source = private / overrides[key] if replaced else paths[url]
        fingerprint = ("override:" if replaced else "original:") + digest(source.read_bytes())
        old = cache.get(key, {})
        rid = old.get("id", "")
        def destination(value):
            return root / "assets" / value[:2] / (value + ".bin")
        if (force or fingerprint != old.get("source") or not re.fullmatch("[0-9a-f]{32}", rid)
                or not destination(rid).is_file() or digest(destination(rid).read_bytes())[:32] != rid):
            if legacy and not replaced and not force:
                data = (legacy / key[:2] / (key + ".webp")).read_bytes()
                with Image.open(io.BytesIO(data)) as im:
                    if any(im.info.get(k) for k in ("exif", "icc_profile", "xmp")):
                        data = encode(source)
            else:
                data = encode(source)
            packed = pack(data)
            rid = digest(packed)[:32]
            target = destination(rid)
            if not target.exists() or target.read_bytes() != packed:
                stats["written"] += 1
                if not dry_run:
                    write(target, packed)
        expected.add(destination(rid))
        current[key] = dict(source=fingerprint, id=rid)
        return rid

    def transform(url):
        if url is None:
            return None
        if not isinstance(url, str):
            raise ValueError("Use the raw export, not a processed snapshot")
        parsed = urlsplit(url)
        key = Path(parsed.path).stem
        if key in exclusions:
            stats["excluded"] += 1
            return None
        replaced = key in overrides
        if not registry.exists() and not replaced and "tbpicau" not in parse_qs(parsed.query):
            return url
        if not re.fullmatch("[0-9a-f]{40}", key):
            raise ValueError(key)
        rid = resource(key, url, replaced)
        if replaced:
            stats["replaced"] += 1
            return dict(asset=rid)
        return dict(asset=rid, url=url)

    m = json.loads((snapshot / "manifest.json").read_bytes())
    files = {}
    photos = 0
    for name, sha in m["files"].items():
        if not re.fullmatch(r"(graph|layers|part-[0-9]{2})[.]json", name):
            raise ValueError(name)
        raw = (snapshot / name).read_bytes()
        if digest(raw) != sha:
            raise ValueError("Checksum mismatch: " + name)
        if name.startswith("part-"):
            posts = json.loads(raw)
            for post in posts.values():
                post["media"] = [transform(u) for u in post["media"]]
                photos += sum(map(bool, post["media"]))
            raw = compact(posts)
        files[name] = raw
    extra = [p for p in root.rglob("*") if p.is_file() and ".git" not in p.relative_to(root).parts
             and p not in expected and p.name not in ("README.md", ".gitignore", ".gitattributes")]
    print(root, len(current), "IDs,", len(expected), "assets,", stats)
    if extra:
        if not dry_run:
            write(private / "unexpected_files.json", compact([str(p) for p in extra]))
        raise ValueError(f"{len(extra)} unexpected files. Review locally or build into a fresh directory.")
    m["files"] = {name: digest(data) for name, data in files.items()}
    m["version"] = digest(compact(m["files"]))[:16]
    m["photos"] = photos
    target = base / "outputs" / "atlas-ready" / m["version"]
    if not dry_run:
        write(mapping, compact(current))
        for name, data in files.items():
            write(target / name, data)
        write(target / "manifest.json", compact(m))
    print(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dump", type=Path)
    parser.add_argument("snapshot", type=Path, help="Raw atlas export folder")
    parser.add_argument("--image-root", type=Path, help="Mirror repository root")
    parser.add_argument("--legacy", type=Path, help="First migration only: existing WebP images directory")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    main(**vars(parser.parse_args()))
