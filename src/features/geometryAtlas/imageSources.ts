const mirrorBase = 'https://raw.githubusercontent.com/ForeverHaibara/cjhb-data-images/master/assets/';

export function isMirror(src: string) {
  return src.startsWith(mirrorBase);
}

export type Media = string | { asset: string; url?: string };

export function imageSources(media: Media): string[] {
  const url = typeof media === 'string' ? media : media.url;
  const sources = new Set<string>();
  if (url) {
    sources.add(url);
    const match = /^https:\/\/(imgsa|imgsrc|tiebapic)\.baidu\.com\/forum\/[^?#]*\/([a-f0-9]{40}\.jpg)(?:\?.*)?$/.exec(url);
    if (match) {
      for (const domain of ['imgsrc', 'imgsa', match[1]]) {
        sources.add(`https://${domain}.baidu.com/forum/pic/item/${match[2]}`);
      }
    }
  }
  if (typeof media !== 'string' && /^[0-9a-f]{32}$/.test(media.asset)) {
    const id = media.asset;
    sources.add(`${mirrorBase}${id.slice(0, 2)}/${id}.bin`);
  }
  return [...sources];
}

// CAT1 is a reversible packaging format for public images.
export function unpackPhoto(buffer: ArrayBuffer): Blob {
  const bytes = new Uint8Array(buffer);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length < 20 || tag(0) !== 'CAT1' ||
      new DataView(buffer).getUint32(4, true) !== bytes.length - 8) {
    throw Error('Invalid photo envelope');
  }
  for (let i = 8; i < bytes.length; i++) bytes[i] ^= 255;
  if (tag(8) !== 'RIFF' || tag(16) !== 'WEBP') throw Error('Invalid photo payload');
  return new Blob([bytes.subarray(8)], { type: 'image/webp' });
}

// Baidu serves both placeholder images with a successful HTTP status.
export function isPlaceholder(src: string, width: number, height: number) {
  if (width !== height) return false;
  return (width === 238 && src.startsWith('https://tiebapic.baidu.com/')) ||
    (width === 200 && /^https:\/\/(imgsa|imgsrc)\.baidu\.com\//.test(src));
}
