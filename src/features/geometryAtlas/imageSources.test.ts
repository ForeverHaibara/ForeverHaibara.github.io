import { describe, expect, it } from 'vitest';
import { imageSources, isPlaceholder, unpackPhoto } from './imageSources.ts';

describe('atlas images', () => {
  const id = '024f78f0f736afc3c3462d1ea419ebc4b7451206';
  const signed = `https://tiebapic.baidu.com/forum/w%3D580%3B/sign=abc/${id}.jpg?tbpicau=old`;
  const asset = '1234567890abcdef1234567890abcdef';
  const mirror = `https://raw.githubusercontent.com/ForeverHaibara/cjhb-data-images/master/assets/12/${asset}.bin`;

  it('tries Tieba first and uses a stable repository path for signed photos', () => {
    expect(imageSources({url:signed, asset})).toEqual([
      signed,
      `https://imgsrc.baidu.com/forum/pic/item/${id}.jpg`,
      `https://imgsa.baidu.com/forum/pic/item/${id}.jpg`,
      `https://tiebapic.baidu.com/forum/pic/item/${id}.jpg`,
      mirror,
    ]);
    expect(imageSources({url:signed.replace('old', 'new'), asset}).at(-1)).toBe(mirror);
  });

  it('uses only remote candidates for unsigned photos and avoids duplicates', () => {
    const url = `https://imgsa.baidu.com/forum/pic/item/${id}.jpg`;
    expect(imageSources(url)).toEqual([url, url.replace('imgsa', 'imgsrc')]);
    expect(imageSources('/other.jpg')).toEqual(['/other.jpg']);
  });

  it('restricts placeholder sizes to the corresponding remote hosts', () => {
    expect(isPlaceholder(signed, 238, 238)).toBe(true);
    expect(isPlaceholder(signed.replace('tiebapic', 'imgsrc'), 200, 200)).toBe(true);
    expect(isPlaceholder(mirror, 238, 238)).toBe(false);
    expect(isPlaceholder(signed, 238, 320)).toBe(false);
  });

  it('keeps overrides independent of the original host', () => {
    expect(imageSources({asset})).toEqual([mirror]);
    expect(imageSources({asset:'../bad'})).toEqual([]);
  });

  it('decodes CAT1 and rejects unknown or incomplete formats', async () => {
    const payload = new TextEncoder().encode('RIFFabcdWEBP');
    const bytes = new Uint8Array([67,65,84,49,12,0,0,0,...payload.map(b=>255-b)]);
    expect(()=>unpackPhoto(bytes.buffer.slice(0,-1))).toThrow();
    expect(()=>unpackPhoto(new ArrayBuffer(20))).toThrow();
    const blob = unpackPhoto(bytes.buffer);
    expect(blob.type).toBe('image/webp');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(payload);
  });
});
