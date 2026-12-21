import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createModel, type Graph } from './data.ts';
import { worldLayout } from './worldLayout.ts';

const graph:Graph=JSON.parse(readFileSync('public/geometry/atlas/graph.json','utf8'));

it.each([false,true])('lays out the published world with an extra unconfigured region: %s',extra=>{
  const groups=graph.groups.slice();
  if(extra)groups.push({...groups[0],region:37});
  const model=createModel({...graph,groups},{version:'test',schema:2,buckets:64,files:{}});
  const ids=groups.map((_,i)=>i);
  const points=worldLayout(model,ids,960,640);
  expect(points.map(p=>p.id)).toEqual(ids);
  expect(points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.r>0)).toBe(true);
});
