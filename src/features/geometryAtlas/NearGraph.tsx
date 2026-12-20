import type { Edge, Model } from './data.ts';
import type { ScreenNode } from './projection.ts';
import { nearPath } from './nearLayout.ts';

export function NearLinks({points,edges,model,marks,lit,secondary,active,wire,onWire,onPair}:{
  points:ScreenNode[];edges:Edge[];model:Model;marks?:Map<number,string[]>;
  lit:number;secondary?:number;active:number;wire?:number;onWire:(i?:number)=>void;onPair:(a:number,b:number)=>void;
}){
  const tracing=wire!==undefined||lit!==points[0].id;
  const links=edges.map(([a,b,s],i)=>{
    const p=points[a],q=points[b],center=a===0;
    const tags=center?marks?.get(q.id):undefined;
    const pair=(p.id===active&&q.id===secondary)||(q.id===active&&p.id===secondary);
    const hot=wire!==undefined?wire===i:tracing&&(p.id===lit||q.id===lit);
    const color=tags?'var(--at-topic)':center?'var(--near-spoke)':'var(--at-link)';
    const width=center?1.1+3.6*s/1000:1.15;
    const opacity=hot?1:tracing?.14:tags?.85:center?.39+.52*s/1000:.52;
    const path=nearPath(points,a,b);
    const hint=[model.short(p.id)+' ↔ '+model.short(q.id),...(tags??[]),
      center&&s?'相似度 '+(s/1000).toFixed(2):'','点击对照'].filter(Boolean).join(' · ');
    return {priority:wire===i?4:hot&&pair?3:hot?2:tags?1:0,
      element:<g key={i} fill="none" strokeLinecap="round" opacity={opacity} cursor="pointer"
        onPointerEnter={e=>{if(e.pointerType!=='touch')onWire(i);}} onPointerLeave={()=>onWire()}
        onClick={()=>onPair(p.id,q.id)}>
        <title>{hint}</title>
        {hot&&<path d={path} stroke={color} strokeWidth={width+6} opacity=".16"/>}
        <path d={path} stroke={hot&&!tags?'var(--near-focus)':color} strokeWidth={width+(hot?1:0)}
          strokeDasharray={tags?'7 5':center?undefined:'2 5'}/>
        <path d={path} stroke="transparent" strokeWidth={12}/>
      </g>};
  });
  return <>{links.sort((a,b)=>a.priority-b.priority).map(l=>l.element)}</>;
}

export function NearPaint(){
  return <>
    <linearGradient id="at-near-core" x1="0" y1="0" x2="1" y2="1">
      <stop stopColor="var(--near-core-light)"/>
      <stop offset="1" stopColor="var(--near-core-deep)"/>
    </linearGradient>
    <linearGradient id="at-facet" x2=".65" y2="1">
      <stop stopColor="white" stopOpacity=".49"/>
      <stop offset=".54" stopColor="white" stopOpacity=".05"/>
      <stop offset="1" stopColor="var(--at-topic)" stopOpacity=".32"/>
    </linearGradient>
  </>;
}

export function TopicDiamond({r,color,active,filled=false,children}:{
  r:number;color:string;active:boolean;filled?:boolean;children?:React.ReactNode;
}){
  const half=r*.8;
  return <g pointerEvents="none" textAnchor="middle">
    <g transform="rotate(45)">
      {active&&<rect x={-half-3} y={-half-3} width={2*half+6} height={2*half+6} rx={r*.25+2}
        fill="none" stroke={color} strokeWidth="1.4"/>}
      <rect x={-half} y={-half} width={half*2} height={half*2} rx={r*.25}
        fill={filled?'url(#at-near-core)':'var(--at-surface)'} stroke={color} strokeWidth={Math.min(1.8,r*.25)}/>
      {!filled&&<rect x={-half} y={-half} width={half*2} height={half*2} rx={r*.25}
        fill={color} opacity={children?.14:.29}/>}
      <rect x={-half} y={-half} width={half*2} height={half*2} rx={r*.25} fill="url(#at-facet)" opacity={filled?.32:.75}/>
    </g>
    <path d={`M0 ${-r}l${r*.28} ${r*.28}H${-r*.28}Z M0 ${r}l${r*.28} ${-r*.28}H${-r*.28}Z`} fill={color}/>
    {children??<path d={`M0 ${-r*.48} L${r*.4} 0 0 ${r*.48} ${-r*.4} 0Z`} fill={color}/>}
  </g>;
}

export function similarityColor(score:number){
  if(score<200)return '#7796c6';
  if(score<300)return '#388bd9';
  if(score<400)return '#009da7';
  if(score<550)return '#24a66d';
  if(score<700)return '#de9220';
  return '#dc5046';
}

export function NearGlyph({r,center,label,score,tags,lit,selected,topic,tint}:{
  r:number;center:boolean;label:string;score?:number;tags?:string[];lit:boolean;
  selected:boolean;topic:boolean;tint:{color:string;opacity:number}|null;
}){
  const color=tint?.color??(score===undefined?'#8795a4':similarityColor(score));
  const size=Math.min(center?19:16,r*.56,r*2.42/label.length);
  const relation=(tags?.find(t=>t!=='关联标注')??tags?.[0])?.split(' · ').pop();
  const sub=center?'中心':score!==undefined?(score/1000).toFixed(2):'标注';
  const extra=relation&&r>=26&&score!==undefined;
  const caption=relation&&!extra&&score===undefined?relation:sub;
  const small=Math.min(12,r*.43,1.68*r/(caption.length*(caption===sub?.62:1)));
  if(topic)return <TopicDiamond r={r} color={tint?.color??'var(--at-topic)'} active={selected||lit} filled={center}>
    <text y={-r*.035} fontSize={Math.min(size,r*2.12/label.length)} fontWeight="750" fill={center?'white':'var(--ink)'}>{label}</text>
    <text y={r*.44} fontSize={Math.min(small,r*1.08/(caption.length*(caption===sub?.62:1)))} fontWeight="600" fill={center?'#dcf5ff':'var(--at-topic-text)'}>{caption}</text>
  </TopicDiamond>;
  if(center)return <g pointerEvents="none" textAnchor="middle" className="at-near-glyph">
    <circle r={r} fill="var(--center-fill)" stroke="var(--node-rim)" strokeWidth={2.5}/>
    <text y={r*.05} fontSize={size} fontWeight="750" fill="white">{label}</text>
    <text y={r*.51} fontSize={Math.min(11,r*.33)} fill="#d1efff" letterSpacing=".12em">中心</text>
  </g>;
  return <g pointerEvents="none" textAnchor="middle" className="at-near-glyph">
    {(lit||selected)&&<circle r={r+4} fill="none" stroke={selected?'var(--at-selection)':'var(--near-focus)'} strokeWidth={2}/>}
    <circle r={r} fill={`color-mix(in srgb, ${color} ${tint?32*tint.opacity:29}%, var(--at-surface))`}
      stroke={`color-mix(in srgb, ${color} 55%, var(--node-rim))`} strokeWidth={lit?3:2}/>
    <text y={extra?-r*.29:-r*.09} fill={center?'white':'var(--ink)'} fontWeight={750} fontSize={size}>{label}</text>
    <text y={extra?r*.14:r*.48} fill={center?'#daefff':'var(--muted)'} fontSize={small} fontWeight={600}>{caption}</text>
    {extra&&<text y={r*.61} fill="var(--at-topic-text)" fontWeight={600} fontSize={Math.min(10,r*1.21/relation.length)}>{relation}</text>}
  </g>;
}
