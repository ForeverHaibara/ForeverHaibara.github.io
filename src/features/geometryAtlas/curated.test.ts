import { expect, it } from 'vitest';
import { createModel, neighbors, type Detail, type Graph, type Group } from './data.ts';
import { nearLayout, nearPath } from './nearLayout.ts';

it('keeps the original home and indexes overlapping curated groups',()=>{
  const base:Group={name:'原簇',region:0,point:[0,0],members:[0],xy:[[0,0]],lines:[],terms:[]};
  const graph:Graph={catalog:[['123',[1],'',[]]],terms:[],ties:[],groups:[
    base,{...base,name:'共轴',card:'axis'},{...base,name:'反演',card:'hagge'}]};
  const m=createModel(graph,{schema:2,version:'test',buckets:1,files:{}});
  expect(m.membership.get(0)).toBe(0);
  expect(m.manual).toEqual([1,2]);
  expect(m.search('共轴 反演')).toEqual([0]);
});

it('keeps guided rankings and cross links independent from annotation overlays',()=>{
  const d:Detail={media:[],related:[[4,['提及']]],mix:[[1,200],[]],geo:[[],[]],
    guided:[[2,550,1,310],[32]]};
  expect(neighbors(d,'mix',3,false).ids).toEqual([1]);
  const result=neighbors(d,'guided',3,true);
  expect(result.ids).toEqual([4,2,1]);
  expect(result.edges).toContainEqual([3,2,0]);
  expect(neighbors({...d,guided:undefined},'guided',3,false).ids).toEqual([1]);
});

it('draws straight spokes on small and large maps',()=>{
  for(const [w,h] of [[358,382],[912,680]]){
    const ids=Array.from({length:13},(_,i)=>i);
    const nodes=nearLayout(ids,ids.slice(1).map(i=>[0,i,550]),w,h);
    for(const n of nodes.slice(1)){
      expect(nearPath(nodes,0,n.id)).toBe('M0 0L'+n.x+' '+n.y);
    }
  }
});
