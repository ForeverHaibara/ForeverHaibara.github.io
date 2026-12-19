import type { Graph, Point } from './data.ts';

export type Reading = [level:number|null, rare:number|null, count:number|null, evidence:number,
  cites:number, terms:number[], pair:number[], gaps:[number,number,number][]];
export type Topic = {id:number;name:string;links:Point[];items:Point[]};
export type Layers = {
  words:string[]; readings:Reading[]; strengths:Point[][];
  groups:{tier:string;share:number;core:number[];degree:number[];more:[number,number,number[]][];topics:Point[]}[];
  topics:Topic[]; refs:[number,number,Point[]][];
};

export function emptyLayers(graph:Graph):Layers {
  return {
    words:[], topics:[], refs:[], strengths:graph.catalog.map(()=>[]),
    readings:graph.catalog.map(()=>[null,null,null,0,0,[],[],[]]),
    groups:graph.groups.map(()=>({tier:'',share:0,core:[],degree:[],more:[],topics:[]})),
  };
}
export const tones = {
  base:'构型分区', level:'术语层次', rare:'组合稀有度', gap:'回帖落差', cite:'被引用数', evidence:'题面证据',
};
export type Tone = keyof typeof tones;
export const evidenceLabels = ['缺词','最高层仅 OCR','单词线索','多词线索'];
export const hints = {
  base:'同色表示同一分区。点群内每个小点代表一个帖子。',
  level:'题面术语的平滑高值，与解题难度无关。最高层仅由 OCR 支持时减淡。',
  rare:'在术语数量接近的帖子中，组合稀有程度的百分位。样本少或只靠 OCR 时减淡。',
  gap:'回帖中解题或背景线索新增的最高术语刻度与题面的差。短题面或候选线索减淡。',
  cite:'有多少篇不同帖子的回帖提到此帖。颜色上限为 16 帖。',
  evidence:'根据术语条数和最高层的文字依据标记，不能据此判断数学正确性。',
};
const ramps:Record<Exclude<Tone,'base'>,[number[],string[]]> = {
  level:[[10,21,35,56,76,95],['#5681b5','#009baf','#339857','#cc9926','#e16b27','#c52c6d']],
  rare:[[0,50,75,90,97,100],['#627d98','#70a4c4','#00a886','#287ad4','#9751c7','#dc8212']],
  gap:[[20,30,40,55,70,85],['#496fb4','#1b9ccb','#00a289','#b99512','#ec773c','#d43972']],
  cite:[[0,1,2,4,8,16],['#7992a9','#138ac9','#1b9b84','#9f9d23','#ea8a21','#d13671']],
  evidence:[[0,1,2,3],['#8595ab','#9556bd','#228ed0','#03917e']],
};
export function reading(r:Reading,t:Tone) {
  switch(t) {
    case 'level': return r[0];
    case 'rare': return r[1];
    case 'gap': return r[7][0]?.[1]??null;
    case 'cite': return r[4];
    case 'evidence': return r[3];
    default:return null;
  }
}
export function display(t:Tone,v:number|null) {
  if(v===null)return '—';
  return t==='evidence'?evidenceLabels[v]:t==='rare'?'P'+v:t==='gap'?'+'+v:t==='cite'?v+' 帖':String(v);
}
export function ink(t:Tone,r:Reading) {
  const v=reading(r,t);
  if(t==='base'||v===null)return {color:'#8899ab',opacity:0.42};
  const [marks,colors]=ramps[t];
  const i=marks.findIndex(n=>n>=v);
  const color=colors[i<0?marks.length-1:i];
  const weak=(t==='level'&&r[3]===1)||(t==='rare'&&(r[3]===1||(r[2]??0)<3))||(t==='gap'&&r[7][0]?.[2]);
  return {color,opacity:weak?0.58:1};
}
export function keyItems(t:Tone) {
  if(t==='base')return [];
  const [marks,colors]=ramps[t];
  return marks.map((n,i)=>({color:colors[i],text:display(t,n)}));
}
