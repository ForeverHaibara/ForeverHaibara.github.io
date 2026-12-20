"""Refresh the manual map layer after installing a matching public atlas export.

Usage: python scripts/atlas_manual.py <cjhb directory>
Only export graph fields. Do not copy private review notes or the source page.
"""
import hashlib
import json
from pathlib import Path
import sys


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def export(root):
    target = Path(__file__).resolve().parents[1] / "public/geometry/atlas"
    graph = json.loads((target / "graph.json").read_bytes())
    ids = {row[0]: i for i, row in enumerate(graph["catalog"])}
    html = (root / "outputs/atlas/index.html").read_text(encoding="utf8")
    data = json.loads(html.split('id="curation">', 1)[1].split("</script>", 1)[0])
    votes = {}
    for file in ("seeds.json", "labels.json"):
        votes.update(json.loads((root / "explore/atlas" / file).read_text(encoding="utf-8-sig")))
    veto = {frozenset(k.split(":")[1:]) for k, v in votes.items() if v in ("仅图片相似", "无关")}
    result = {}
    for group in graph["groups"]:
        if "card" not in group:
            continue
        card = data["cards"][group["card"]]
        rows = card["rows"]
        core = set(card["roots"]) | {
            r["t"] for r in rows if r["g"] in ("3", "4")
            or (r["g"] is None and r["role"] in ("代表", "下位例"))
        }
        if {ids[t] for t in core} != set(group["members"]):
            raise ValueError("Public core differs for " + group["card"])
        candidates = [[ids[r["t"]], round(1000*r["value"])] for r in rows
                      if r.get("candidate") and r["t"] not in core]
        boundary = [ids[r["t"]] for r in rows if r.get("boundary") and r["t"] not in core]
        shown = set(group["members"] + boundary + [n for n, _ in candidates])

        def allowed(a, b):
            return (ids.get(a) in shown and ids.get(b) in shown
                    and a != b and frozenset((a, b)) not in veto)

        result[group["card"]] = dict(
            branches=[dict(name=b["name"], members=[ids[t] for t in b["tids"] if ids[t] in shown])
                      for b in card["branches"]],
            candidates=candidates, boundary=boundary,
            weights={ids[r["t"]]: round(1000*r["weight"]) for r in rows
                     if ids.get(r["t"]) in shown and r.get("weight") is not None},
            context=[[ids[a], ids[b], round(1000*v)] for a,b,v in card["local"] if allowed(a,b)],
            rated=[[ids[p["a"]],ids[p["b"]]] for p in data["pairs"]
                   if p["g"] in ("3","4") and allowed(p["a"],p["b"])],
        )
    manifest = json.loads((target / "manifest.json").read_bytes())
    blob = compact(result)
    manifest["files"]["manual.json"] = hashlib.sha256(blob).hexdigest()
    manifest["version"] = hashlib.sha256(compact(manifest["files"])).hexdigest()[:16]
    (target / "manual.json").write_bytes(blob)
    (target / "manifest.json").write_bytes(compact(manifest))


if __name__ == "__main__":
    export(Path(sys.argv[1]))
