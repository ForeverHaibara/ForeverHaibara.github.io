import type { ManualLayer } from './manual.ts';
import type { Media } from './imageSources.ts';
import { emptyLayers, type Layers } from './layers.ts';
import { fetchGeometryTiebaOcr, fetchGeometryTiebaPosts, normalizeGeometryTiebaImagePath } from '../../services/geometryTiebaService.ts';

export type Point = [number, number];
export type Edge = [number, number, number];
export type Mode = 'mix' | 'geo' | 'guided';
export type Kind = 'world' | 'group' | 'near';
export interface Group {
  card?:string; manual?:ManualLayer; grades?:string[];
  name: string; region: number; point: Point; members: number[];
  xy: Point[]; lines: Edge[]; terms: [string, number][];
}
export interface Detail {
  book?: [number, number, string][];
  media: (Media | null)[];
  related: [number, string[]][];
  guided?: [number[], number[]];
  mix: [number[], number[]];
  geo: [number[], number[]];
}
export interface Graph {
  searchTags?: Record<string, number[]>;
  catalog: [string, number[], string, number[]][];
  terms: string[]; groups: Group[]; ties: Edge[];
}
export interface Manifest {
  schema: number; version: string; buckets: number; files: Record<string,string>;
}
const base = '/geometry/atlas/';
export async function request<T>(name: string, m?: Manifest): Promise<T> {
  const checksum = m?.files[name];
  const response = await fetch(base + name + (checksum ? '?v=' + checksum.slice(0,16) : ''),
    {cache: checksum ? 'default' : 'no-cache'});
  if (!response.ok) throw Error('题图数据暂时不可用');
  const raw = await response.arrayBuffer();
  if (checksum && crypto.subtle) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
    if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== checksum)
      throw Error('题图版本已更新，请刷新页面');
  }
  return JSON.parse(new TextDecoder().decode(raw));
}

export function createModel(graph: Graph, manifest: Manifest, layers:Layers=emptyLayers(graph)) {
  const {catalog, terms, groups} = graph;
  const index = new Map(catalog.map(([tid], i) => [tid, i]));
  const twins=new Map<string,number>();
  for(const g of groups)twins.set(g.name,1+(twins.get(g.name)??0));
  const membership = new Map<number, number>();
  const manual=groups.flatMap((g,i)=>g.card?[i]:[]);
  groups.forEach((g,i)=>g.members.forEach(n=>{
    if(!g.card||!membership.has(n))membership.set(n,i);
  }));
  const cache = new Map<string, Promise<Record<string,Detail>>>();
  const labels = catalog.map(() => new Set<string>());
  for (const [label, ids] of Object.entries(graph.searchTags ?? {})) {
    for (const i of ids) labels[i].add(label);
  }
  for(const i of manual)for(const n of groups[i].members)labels[n].add(groups[i].name);
  const fold = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[‐‑–—−·]/g, '-');
  const normalized = catalog.map(([, , title, keys], i) => {
    const [, , , , , top, pair, gaps] = layers.readings[i];
    for (const k of [...top, ...pair, ...gaps.map(([id]) => id)]) labels[i].add(layers.words[k]);
    const text = fold([title, ...keys.map(k => terms[k]), ...labels[i]].join(' '));
    return text.includes('steiner-gergonne') ? text + ' gergonne-steiner' : text;
  });
  return {
    ...graph, manual, index, membership, layers, hasLayers:manifest.schema===2,
    topics:new Map(layers.topics.map(t=>[t.id,t])),
    groupName(i:number) {
      const g=groups[i], [tid,numbers]=catalog[g.members[0]];
      return g.name+((twins.get(g.name)??0)>1?' · '+(numbers[0]??tid.slice(-5)):'');
    },
    short: (n: number) => String(catalog[n][1][0] ?? '·' + catalog[n][0].slice(-5)),
    search(query: string) {
      const words = fold(query).trim().split(/\s+/)
        .map(s => s.replace(/^x[_({]?(\d+)[)}]?$/, 'x$1').replace(/^#/, ''));
      return catalog.flatMap(([tid, nums, , keys], i) => words.every(w =>
        /^\d+$/.test(w) ? tid === w || nums.includes(Number(w)) :
        /^[xk]\d+$/.test(w) ? keys.some(k => terms[k].toLowerCase() === w) : normalized[i].includes(w)
      ) ? [i] : []);
    },
    async detail(tid: string) {
      const bucket = [...tid].reduce((n, digit) => (10 * n + Number(digit)) % manifest.buckets, 0);
      const file = 'part-' + String(bucket).padStart(2, '0') + '.json';
      let pending = cache.get(file);
      if (!pending) {
        pending = request<Record<string,Detail>>(file, manifest);
        cache.set(file, pending);
        pending.catch(() => cache.delete(file));
      }
      const item = (await pending)[tid];
      if (!item) throw Error('该帖暂未收录');
      return item;
    },
  };
}
export type Model = ReturnType<typeof createModel>;

async function init() {
  const manifest = await request<Manifest>('manifest.json');
  if (![1,2].includes(manifest.schema)) throw Error('请刷新以使用新版题图');
  const [graph,layers,manual]=await Promise.all([request<Graph>('graph.json',manifest),
    manifest.schema===2 ? request<Layers>('layers.json',manifest) : undefined,
    manifest.files['manual.json'] ? request<Record<string,ManualLayer>>('manual.json',manifest) : undefined]);
  if(manual)for(const g of graph.groups)if(g.card)g.manual=manual[g.card];
  return createModel(graph,manifest,layers);
}
let graphPromise: ReturnType<typeof init> | undefined;
export function loadAtlas() {
  if (!graphPromise) graphPromise = init().catch(e => { graphPromise = undefined; throw e; });
  return graphPromise;
}

async function loadPosts() {
  const posts = await fetchGeometryTiebaPosts();
  return new Map(posts.map(p => [p.tid, p]));
}
let postPromise: ReturnType<typeof loadPosts> | undefined;
let ocrPromise: ReturnType<typeof fetchGeometryTiebaOcr> | undefined;
export async function readPost(tid: string) {
  postPromise ??= loadPosts().catch(e => { postPromise = undefined; throw e; });
  return (await postPromise).get(tid);
}
export async function readOcr(keys: string[]) {
  ocrPromise ??= fetchGeometryTiebaOcr().catch(e => { ocrPromise = undefined; throw e; });
  const map = await ocrPromise;
  return keys.map(key => map.get(normalizeGeometryTiebaImagePath(key)) ?? '');
}

export function neighbors(detail: Detail, mode: Mode, limit: number, annotated: boolean) {
  const [flat, pairs] = detail[mode]??detail.mix;
  const picks: number[] = [];
  const scores = new Map<number, number>();
  for (let i = 0; i < flat.length; i += 2) {
    picks.push(flat[i]); scores.set(flat[i], flat[i+1]);
  }
  const labels = new Map(detail.related);
  const extra = annotated ? detail.related.map(([n]) => n).sort((a,b) =>
    (scores.get(b) ?? 0) - (scores.get(a) ?? 0)) : [];
  const ids = Array.from(new Set([...extra.slice(0, Math.floor(limit/3)), ...picks, ...extra])).slice(0, limit);
  const edges: Edge[] = ids.map((id, i) => [0, i+1, scores.get(id) ?? 0]);
  // Cross links are pairs of positions within the unmodified ranking.
  for (const code of pairs) {
    const a = ids.indexOf(picks[code >> 5]), b = ids.indexOf(picks[code % 32]);
    if (a >= 0 && b >= 0) edges.push([a+1, b+1, 0]);
  }
  return {ids, edges, labels, scores};
}
