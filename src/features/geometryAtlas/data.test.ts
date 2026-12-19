import { expect, it } from 'vitest';
import { createModel, type Graph } from './data.ts';
import { emptyLayers } from './layers.ts';

it('searches lexicon and layer tags without changing similarity terms', () => {
  const graph:Graph = {
    catalog:[['101',[1],'',[0]],['102',[2],'',[]]], terms:['X74'], groups:[], ties:[],
    searchTags:{'Steiner-Gergonne 点':[0], Miquel:[1]},
  };
  const layers = emptyLayers(graph);
  layers.words = ['甲','乙','丙'];
  layers.readings[1] = [null,null,null,0,0,[0],[1],[[2,65,1]]];
  const model = createModel(graph,{schema:2,version:'test',buckets:1,files:{}},layers);
  for (const q of ['gergonne-steiner','Steiner–Gergonne 点','Gergonne—Steiner X(74)'])
    expect(model.search(q)).toEqual([0]);
  expect(model.search('Miquel 甲 乙 丙')).toEqual([1]);
  expect(model.search('X7')).toEqual([]);
  expect(graph.catalog[1][3]).toEqual([]);
});
