import { type ManualGraph, CONCEPT } from './manual.ts';
import type { Model } from './data.ts';
import { arc, fade, type ScreenNode } from './projection.ts';
import { groupPath } from './nearLayout.ts';

export function ManualLinks({view,points,model,group,lit,branch,expanded,radius,tracing,onPair}:{
  view:ManualGraph;points:ScreenNode[];model:Model;group:number;lit:number;branch:number;
  expanded:boolean;radius:number;tracing:boolean;onPair:(a:number,b:number)=>void;
}){
  const g=model.groups[group],data=g.manual!;
  const hub=points[points.length-1];
  const active=tracing||branch<0||view.branches[view.ids.indexOf(lit)]===branch;
  const connected=new Set<number>();
  const links=view.edges.flatMap(([a,b,s],i)=>{
    const p=points[a],q=points[b],kind=view.kinds[i];
    const hot=active&&(p.id===lit||q.id===lit);
    const depth=Math.min(p.depth,q.depth);
    if(depth<=0||kind==='weak'&&!hot&&!expanded)return [];
    const path=radius?arc(p,q,radius,.08):groupPath(points,a,b);
    if(!path)return [];
    connected.add(a);connected.add(b);
    const x=view.branches[a],y=view.branches[b];
    const bridge=x>=0&&y>=0&&x!==y;
    const dim=tracing||branch>=0&&x!==branch&&y!==branch;
    const rated=kind==='rated',weak=kind==='weak';
    const color=rated?'var(--at-selection)':bridge?'var(--near-spoke)':'var(--at-link)';
    const alpha=hot?.96:dim?.055:rated?.88:weak?.12:bridge?.56:.39;
    const width=(rated?2.6:weak?.8:.75+2.1*s/1000)+(hot?.9:0);
    const title=rated?'人工高分题对':(kind==='context'?'组内联系':'近邻联系')+' '+(s/1000).toFixed(3);
    return [{rank:hot?3:rated?2:weak?0:1,element:<g key={i} opacity={alpha*fade(depth/.4)} fill="none"
      strokeLinecap="round" className="at-manual-edge" cursor="pointer" onClick={()=>onPair(p.id,q.id)}>
      <title>{model.short(p.id)} ↔ {model.short(q.id)} · {title}{bridge?' · 跨子组':''}</title>
      {hot&&<path d={path} stroke="var(--at-field)" strokeWidth={width+3}/>}
      <path d={path} stroke={color} strokeDasharray={weak?'1 3':undefined} strokeWidth={width}/>
      {!weak&&<path d={path} stroke="transparent" strokeWidth={7}/>}
    </g>}];
  });
  return <>
    <g pointerEvents="none" fill="none">
      {points.map((p,i)=>{
        if(p===hub||data.boundary.includes(p.id))return null;
        const core=i<g.members.length,hot=active&&(p.id===lit||lit===CONCEPT);
        const alpha=hot?.78:tracing||branch>=0&&view.branches[i]!==branch?.04:connected.has(i)?.095:.4;
        return <path key={p.id} d={arc(hub,p,radius,.06)}
          stroke={core?'var(--manual-ring)':'var(--at-link)'} strokeDasharray={core?undefined:'4 4'}
          strokeWidth={hot?1.9:1.05} opacity={alpha*fade(Math.min(hub.depth,p.depth)/.34)}/>;
      })}
    </g>
    {links.sort((a,b)=>a.rank-b.rank).map(l=>l.element)}
  </>;
}
