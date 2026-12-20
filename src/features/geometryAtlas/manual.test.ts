import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { CONCEPT, manualGraph, manualLayout, projectedLinks, type ManualLayer } from './manual.ts';
import type { Graph, Model } from './data.ts';

const read=(file:string)=>readFileSync('public/geometry/atlas/'+file,'utf8');
const graph:Graph=JSON.parse(read('graph.json'));
const data:Record<string,ManualLayer>=JSON.parse(read('manual.json'));
const groups=graph.groups.filter(g=>g.card);
const key=(a:number,b:number)=>[Math.min(a,b),Math.max(a,b)].join('/');

it('keeps candidate and boundary posts distinct and maps links to valid, unique pairs',()=>{
  const checksum=createHash('sha256').update(read('manual.json')).digest('hex');
  expect(JSON.parse(read('manifest.json')).files['manual.json']).toBe(checksum);
  expect(Object.keys(data).sort()).toEqual(groups.map(g=>g.card).sort());
  for(const g of groups){
    const layer=data[g.card!];
    const {ids,edges,kinds}=manualGraph(g,layer,420);
    expect(ids[ids.length-1]).toBe(CONCEPT);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(0,-1).every(id=>graph.catalog[id])).toBe(true);
    expect(ids.length).toBe(g.members.length+layer.boundary.length+layer.candidates.length+1);
    const pairs=new Set(edges.map(([a,b])=>key(ids[a],ids[b])));
    expect(pairs.size).toBe(edges.length);
    expect(edges.every(([a,b])=>a!==b&&ids[a]>=0&&ids[b]>=0)).toBe(true);
    expect(layer.context.every(([a,b])=>pairs.has(key(a,b)))).toBe(true);
    expect(g.lines.every(([a,b])=>pairs.has(key(g.members[a],g.members[b])))).toBe(true);
    expect(kinds.filter(k=>k==='rated')).toHaveLength(layer.rated.length);
    const strict=manualGraph(g,layer,900);
    expect(strict.ids).toEqual([...g.members,...layer.boundary,...layer.candidates.filter(([,s])=>s>=900).map(([i])=>i),CONCEPT]);
    expect(strict.edges.every(([a,b])=>strict.ids[a]>=0&&strict.ids[b]>=0)).toBe(true);
  }
});

it.each(['1544','tangent'])('retains visible bridges and on-demand weaker links in %s',card=>{
  const g=groups.find(g=>g.card===card)!;
  const {branches,kinds,edges,candidates}=manualGraph(g,data[card],420);
  expect(candidates.length).toBeGreaterThan(0);
  expect(kinds).toContain('weak');
  expect(edges.some(([a,b],i)=>branches[a]>=0&&branches[b]>=0&&branches[a]!==branches[b]&&kinds[i]!=='weak')).toBe(true);
});

it.each([[300,240],[355,325],[820,460]])('fits all manual nodes above the toolbar at %i × %i',(w,h)=>{
  for(const g of groups){
    const layer=data[g.card!];
    const {ids}=manualGraph(g,layer,420);
    const nodes=manualLayout(g,layer,ids,w,h);
    expect(nodes.every(p=>Math.abs(p.x)+p.r+5<=w/2&&Math.abs(p.y+25)+p.r+5<=(h-50)/2)).toBe(true);
    expect(nodes.every((p,i)=>nodes.slice(i+1).every(q=>Math.hypot(q.x-p.x,q.y-p.y)>p.r+q.r+5))).toBe(true);
  }
});

it('projects only supported guesses without duplicating confirmed global links',()=>{
  const manual=graph.groups.flatMap((g,i)=>g.card?[i]:[]);
  const membership=new Map<number,number>();
  const groups=graph.groups.map((g,i)=>{
    if(!g.card)g.members.forEach(n=>membership.set(n,i));
    return g.card?{...g,manual:data[g.card]}:g;
  });
  const model={manual,membership,groups,ties:graph.ties} as Model;
  const links=projectedLinks(model);
  expect(links.length).toBeGreaterThan(0);
  const known=new Set(graph.ties.map(([a,b])=>key(a,b)));
  expect(links.every(([a,b,v])=>groups[a].card&&!groups[b].card&&v>=450&&!known.has(key(a,b)))).toBe(true);
});
