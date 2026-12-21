import { ManualLinks } from './ManualLinks.tsx';
import { CONCEPT, branchColor, branchOf, manualLayout, role, type ManualGraph } from './manual.ts';
import { NearGlyph, NearLinks, NearPaint, TopicDiamond } from './NearGraph.tsx';
import { nearLayout, groupPath } from './nearLayout.ts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { display, ink, reading, tones, type Tone } from './layers.ts';
import type { Edge, Kind, Model, Point } from './data.ts';
import { arc, fade, grid, projection, sphereLayout } from './projection.ts';
import { captions } from './labels.ts';
import { worldLayout } from './worldLayout.ts';
import { useMapDrift, useReducedMotion } from './useMapDrift.ts';

const regionColor=(region:number)=>region<0?'var(--at-isolated)':`var(--at-zone-${region}, var(--at-link))`;
type Camera = { x:number; y:number; z:number };
const origin = {x:0,y:0,z:1};
const clamp = (v:number,a:number,b:number) => Math.min(b,Math.max(a,v));

interface Props {
  manual?:ManualGraph; branch:number; expanded:boolean; projections:number;
  model:Model; scene:string; kind:Kind; ids:number[]; edges:Edge[]; group:number;
  tone:Tone; globe:boolean; references:boolean; matches?:Set<number>;
  active:number; secondary?:number; marks?:Map<number,string[]>; scores?:Map<number,number>; onPost:(n:number)=>void;
  onPair:(a:number,b:number)=>void; onGroup:(g:number)=>void;
}

function position(model:Model, kind:Kind, ids:number[], group:number, w:number,h:number) {
  if(kind==='world')return worldLayout(model,ids,w,h);

  const cluster=model.groups[group], stats=model.layers.groups[group];
  if(cluster.manual)return manualLayout(cluster,cluster.manual,ids,w,h);
  const means=[0,1].map(k=>cluster.xy.reduce((sum,p)=>sum+p[k],0)/Math.max(1,cluster.xy.length));
  const compressed = Math.min(1.25,Math.sqrt(w*h/520000));
  const points = ids.map((id,i) => {
    const xy=cluster.xy[i];
    if(!xy){
      const topic=model.topics.get(id);
      const extra=stats.more.find(([n])=>n===id);
      const links=topic?topic.items.map(([n])=>n):extra?.[2]??[];
      const host=links.map(n=>cluster.members.indexOf(n)).find(j=>j>=0);
      const anchor=host===undefined?undefined:cluster.xy[host];
      const angle=anchor?Math.atan2(anchor[1],anchor[0])+.23*Math.sin(i*4):2.4*(i-cluster.members.length);
      const strength=extra?.[1]??stats.topics.find(([n])=>n===id)?.[1]??0;
      const radius=(topic?8:5)+strength/120;
      return {x:Math.cos(angle)*w*.44,y:Math.sin(angle)*h*.43,r:radius*Math.max(.72,compressed),id};
    }
    const span=ids.length>cluster.members.length?.34:.42;
    const spread=(v:number,k:number)=>v+.33*(1-v*v)*Math.tanh(2.7*(v-means[k]));
    const x=spread(xy[0],0)*w*span,y=spread(xy[1],1)*h*span;
    const scale=clamp(Math.sqrt(w*h/ids.length)/91,.64,1.52);
    const r=clamp((6+3.1*Math.sqrt(stats.degree[i]??1)+(i===0?3:0))*scale,5,26);
    return {x,y,r,id};
  });
  for (let iter=0;iter<65;iter++) {
    for (let i=0;i<points.length;i++) {
      const p=points[i];
      for (let j=0;j<i;j++) {
        const q=points[j], dx=p.x-q.x || 0.01, dy=p.y-q.y || 0.01;
        const min=p.r+q.r+Math.min(24,24*compressed);
        if (Math.abs(dx)>min || Math.abs(dy)>min) continue;
        const d=Math.hypot(dx,dy);
        if(d>=min) continue;
        const k=(min-d)/d*.5;
        p.x+=dx*k; p.y+=dy*k;
        q.x-=dx*k; q.y-=dy*k;
      }
    }
    for(const p of points){
      const a=w/2-p.r-12, b=h/2-p.r-20;
      p.x=clamp(p.x,-a,a); p.y=clamp(p.y,-b,b);
    }
  }
  return points;
}

function clouds(m:Model,t:Tone) {
  return m.groups.map((g,id)=>{
    const paths=new Map<string,string>();
    const count=g.members.length;
    g.members.forEach((n,i)=>{
      const a=i*2.39996+id+.09*Math.sin(n);
      const d=Math.sqrt((i+.12)/count)*(.91+.115*Math.cos(29*i+id));
      const x=d*Math.cos(a),y=d*Math.sin(a);
      // One dot per post. Catch light on the upper left and vary the grain.
      const variant=(i+id)%5;
      let key=variant===0?'var(--at-glint):.94:1.07':
        variant===1||x+y<-.75?'var(--at-tint):.91:1.29':
        variant===2?'currentColor:.64:1.06':'currentColor:1:1.54';
      if(g.manual)key=branchColor(branchOf(g.manual,n))+':1:1.55';
      if(t!=='base'){
        const {color,opacity}=ink(t,m.layers.readings[n]);
        key=color+':'+opacity+':1.53';
      }
      const segment='M'+x.toFixed(3)+' '+y.toFixed(3)+'h.001';
      paths.set(key,(paths.get(key)??'')+segment);
    });
    return [...paths].map(([key,path])=>{
      const [color,alpha,width]=key.split(':');
      return <path key={key} d={path} stroke={color} opacity={Number(alpha)}
        strokeLinecap="round" strokeWidth={Number(width)/Math.sqrt(count)}/>;
    });
  });
}

function Lighting({model}:{model:Model}){
  const regions=useMemo(()=>Array.from(new Set(model.groups.map(g=>g.region))),[model]);
  return <>
    {regions.map(region=>
      <radialGradient key={region} id={'at-haze'+region}>
        <stop stopColor={regionColor(region)} stopOpacity=".52"/>
        <stop offset=".42" stopColor={regionColor(region)} stopOpacity=".2"/>
        <stop offset="1" stopColor={regionColor(region)} stopOpacity="0"/>
      </radialGradient>)}
    <radialGradient id="at-flare">
      <stop stopColor="var(--at-link)" stopOpacity=".52"/>
      <stop offset=".42" stopColor="var(--at-link)" stopOpacity=".25"/>
      <stop offset="1" stopColor="var(--at-link)" stopOpacity="0"/>
    </radialGradient>
    <radialGradient id="at-sheen" cx=".32" cy=".18" r=".83">
      <stop stopColor="white" stopOpacity=".45"/>
      <stop offset=".54" stopColor="white" stopOpacity="0"/>
      <stop offset="1" stopColor="#143352" stopOpacity=".14"/>
    </radialGradient>
    <radialGradient id="at-mask">
      <stop offset=".6" stopColor="var(--at-field)" stopOpacity="0"/>
      <stop offset="1" stopColor="var(--at-field)" stopOpacity=".86"/>
    </radialGradient>
  </>;
}

export function MapView({manual,branch,expanded,projections,model,scene,tone,globe,references,matches,kind,ids,edges,group,active,secondary,marks,scores,onPost,onPair,onGroup}:Props) {
  const root = useRef<HTMLDivElement>(null);
  const [size,setSize]=useState<Point>([860,540]);
  const [w,h]=size, world=kind==='world', near=kind==='near';
  const [cameras,setCameras]=useState<Record<string,Camera>>({});
  const cameraKey=scene+(globe?'sphere':'plane');
  const camera=cameras[cameraKey] ?? origin;
  const reduced=useReducedMotion();
  const [still,setStill]=useState(false);
  const [dragging,setDragging]=useState(false);
  const [spin,setSpin]=useState(false);
  const [angle,rotate]=useState<Point>([0,0]);

  const radius=Math.min(w,h)*.45;
  const cloudsByGroup=useMemo(()=>clouds(model,tone),[model,tone]);
  const {x,y,z}=camera;
  const [placements,setPlacements]=useState<Record<string,Record<number,[number,number,number]>>>({});
  const placed=placements[cameraKey]??{};
  const drag=useRef<{x:number;y:number;base:Camera;angles:Point;node?:{id:number;x:number;y:number}}|null>(null);
  const moved=useRef(false);
  const [hover,setHover]=useState<number>();
  const [focusId,setFocusId]=useState<number>();
  useEffect(()=>{
    setFocusId(undefined);
    setHover(undefined);
  },[scene,globe]);
  const [wire,setWire]=useState<number>();
  useEffect(()=>setWire(undefined),[edges]);
  const plane=useMemo(()=>near?nearLayout(ids,edges,w,h):position(model,kind,ids,group,w,h),[model,kind,ids,group,w,h,near,edges]);
  const sphere=useMemo(()=>globe?sphereLayout(plane,w,h,radius,world):[],[globe,plane,w,h,radius,world]);
  const project=projection(angle,radius);
  const select=world? active<0?active:group : active;
  const orient=(id:number)=>{
    const p=sphere.find(p=>p.id===id);
    if(!p)return;
    const [u,v,q]=placed[id]??p.xyz;
    rotate([-Math.atan2(u,q),Math.atan2(v,Math.hypot(u,q))]);
  };
  useLayoutEffect(()=>{if(globe)orient(select);},[scene,globe,select,w,h]);
  useEffect(()=>{
    if(!spin||!globe||hover!==undefined||focusId!==undefined)return;
    let last=performance.now();
    function tick(now:number){
      const step=Math.min(64,now-last)*.00009/Math.max(1,z);
      last=now;
      rotate(([a,b])=>[a+step,b]);
      frame=requestAnimationFrame(tick);
    }
    let frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[spin,globe,hover,focusId,z]);
  const points=globe?sphere.map(({id,r,xyz})=>{
    const projected=project(placed[id]??xyz);
    return {id,...projected,r:r*(.28+.7*fade((projected.depth+.34)/1.27))};
  }):plane.map(p=>{
    const pos=placed[p.id];
    return {...p,depth:1,x:pos?pos[0]*w:p.x,y:pos?pos[1]*h:p.y};
  });
  const order=points.map((p,i)=>({...p,i}));
  if(globe)order.sort((a,b)=>a.depth-b.depth);
  const point=hover===undefined?undefined:points.find(p=>p.id===hover);
  const tracing=!near&&!dragging&&(point!==undefined||focusId!==undefined);
  const lit=dragging?select:point?.id??focusId??select;
  const adjacent=new Set<number>();
  if(manual&&lit===CONCEPT)ids.forEach(n=>adjacent.add(n));
  if(!near)for(const [a,b,s] of edges){
    const p=ids[a],q=ids[b];
    if(p!==lit&&q!==lit)continue;
    if(!world||tracing||(p<0||q<0?s>=370:references||s>=3||model.groups[p].card||model.groups[q].card))adjacent.add(p===lit?q:p);
  }
  const drifting=world&&!globe&&!reduced;
  const paused=still||tracing||dragging;
  useMapDrift(root,points,drifting,paused,select,z);
  const postId=point?(world?-point.id-1:point.id):-1;
  const info=postId>=0?model.layers.readings[postId]:null;
  const hoverGroup=world&&point&&point.id>=0?model.groups[point.id]:undefined;
  const change=(next:Camera)=>setCameras(prev=>({...prev,[cameraKey]:next}));
  function zoom(factor:number,px=0,py=0) {
    const nz=clamp(z*factor,0.65,5);
    change({z:nz,x:px-(px-x)*nz/z,y:py-(py-y)*nz/z});
  }
  useEffect(()=>{
    const ro=new ResizeObserver(([e])=>setSize([Math.max(250,e.contentRect.width),Math.max(230,e.contentRect.height)]));
    ro.observe(root.current!);
    return ()=>ro.disconnect();
  },[]);
  useEffect(()=>{
    const el=root.current!;
    const wheel=(e:WheelEvent)=>{
      if(!e.ctrlKey && !e.metaKey && !el.matches(':focus-within')) return;
      e.preventDefault();
      const bounds=el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY*0.002),e.clientX-bounds.left-w/2,e.clientY-bounds.top-h/2);
    };
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>el.removeEventListener('wheel',wheel);
  });
  const tipLeft=(world||manual)&&point&&point.id!==select&&(!manual||point.id!==CONCEPT)?(point.x*z+x>0?116:w-116):undefined;
  // Keep both endpoints readable when isolating a branch.
  const across=new Set<number>();
  if(manual&&branch>=0&&!tracing)edges.forEach(([a,b],i)=>{
    const from=manual.branches[a]===branch,to=manual.branches[b]===branch;
    if(manual.kinds[i]==='weak'&&!expanded&&ids[from?a:b]!==lit)return;
    if(from!==to)across.add(ids[from?b:a]);
  });
  const subdued=(id:number)=>!!manual&&branch>=0&&manual.branches[ids.indexOf(id)]!==branch&&
    !across.has(id)&&!(tracing&&(id===lit||adjacent.has(id)));
  const allowed=manual?new Set(ids.filter(id=>id!==CONCEPT&&!subdued(id))):undefined;
  const shown=near?[]:captions(points,model,world,lit,select,w,h,camera,globe,matches,adjacent,tracing,tipLeft,allowed);
  return <div className={`at-map${world?' at-world':''}${tracing?' at-tracing':''}`} ref={root}>
    <svg viewBox={`0 0 ${w} ${h}`} aria-label={world?'全局题簇图':near?'近邻关系图':'题簇成员图'} tabIndex={0}
      onPointerDown={e=>{
        moved.current=false;
        const target=(e.target as Element).closest('[data-node-id]');
        const node=target?points.find(p=>p.id===Number(target.getAttribute('data-node-id'))):undefined;
        drag.current={x:e.clientX,y:e.clientY,base:camera,angles:angle,node};
        setSpin(false);
        if(e.target===e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        if(!drag.current) return;
        const d=drag.current,dx=e.clientX-d.x,dy=e.clientY-d.y;
        if(!moved.current&&Math.hypot(dx,dy)>4){
          moved.current=true;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        if(moved.current&&d.node){
          const {id}=d.node;
          const px=d.node.x+dx/d.base.z,py=d.node.y+dy/d.base.z;
          let position:[number,number,number]=[px/w,py/h,0];
          if(globe){
            // Unproject the pointer onto the visible hemisphere, undoing pitch then yaw.
            const scale=Math.max(radius,Math.hypot(px,py)/.999);
            const u=px/scale,v=py/scale,q=Math.sqrt(Math.max(0,1-u*u-v*v));
            const [yaw,pitch]=d.angles;
            const f=q*Math.cos(pitch)-v*Math.sin(pitch);
            position=[u*Math.cos(yaw)-f*Math.sin(yaw),v*Math.cos(pitch)+q*Math.sin(pitch),
              u*Math.sin(yaw)+f*Math.cos(yaw)];
          }
          setPlacements(prev=>({...prev,[cameraKey]:{...prev[cameraKey],[id]:position}}));
        }else if(moved.current&&globe)rotate([d.angles[0]+dx/(radius*z),d.angles[1]-dy/(radius*z)]);
        else if(moved.current) change({...d.base,x:d.base.x+dx,y:d.base.y+dy});
      }}
      onPointerLeave={()=>{drag.current=null;setDragging(false); setHover(undefined);}}
      onPointerCancel={()=>{drag.current=null;setDragging(false);}}
      onPointerUp={()=>{drag.current=null;setDragging(false);}}>
      <g key={globe?'globe':drifting?'drift':'plane'} transform={`translate(${w/2+x} ${h/2+y}) scale(${z})`}>

        <defs>
          <Lighting model={model}/>
          <NearPaint/>
          <marker id="at-arrow" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0 1L10 5 0 9 2.5 5Z" fill="var(--at-ref)"/>
          </marker>
          <radialGradient id="at-ocean" cx=".43" cy=".36" r=".66">
            <stop stopColor="var(--at-surface)" stopOpacity=".84"/>
            <stop offset=".72" stopColor="var(--at-water)" stopOpacity=".08"/>
            <stop offset="1" stopColor="var(--at-water)" stopOpacity=".24"/>
          </radialGradient>
        </defs>
        {globe&&<g pointerEvents="none" stroke="var(--at-water)" strokeOpacity=".42">
          <circle r={radius} fill="url(#at-ocean)"/>
          <path d={grid(project)} fill="none" strokeDasharray="1 5" strokeLinecap="round" strokeOpacity=".29"/>
        </g>}
        {world&&!globe&&<rect x={-w/2} y={-h/2} width={w} height={h} fill="url(#at-mask)" pointerEvents="none"/>}
        {manual?<ManualLinks view={manual} points={points} model={model} group={group} lit={lit} branch={branch}
          expanded={expanded} radius={globe?radius:0} tracing={tracing} onPair={(a,b)=>{if(!moved.current)onPair(a,b);}}/>:
        near?<NearLinks points={points} edges={edges} model={model} marks={marks} lit={lit}
          active={active} secondary={secondary} wire={dragging?undefined:wire} onWire={setWire}
          onPair={(a,b)=>{if(!moved.current)onPair(a,b);}}/>:edges.map(([a,b,s],i)=>{
          const p=points[a],q=points[b];
          if(!p||!q)return null;
          const depth=Math.min(p.depth,q.depth);
          if(depth<=0)return null;
          const hot=lit===p.id||lit===q.id;
          const soft=!world&&Math.max(a,b)>=model.groups[group].members.length;
          const thematic=soft&&(model.topics.has(p.id)||model.topics.has(q.id));
          const weight=clamp((s-240)/430,0,1);
          const topic=world&&(p.id<0||q.id<0);
          const projected=world&&!references&&i>=model.ties.length&&i<model.ties.length+projections;
          const shared=world&&!references&&!topic&&!projected&&(model.groups[a].card||model.groups[b].card);
          const weak=world&&!projected&&(topic?references||s<370:s<(shared||references?2:3));
          if(weak&&!hot)return null;
          const direct=world&&references&&!topic;
          const bend=direct?.23:topic?.18:world?(a%2?1:-1)*(.155+.048*(i%3)):.055;
          const path=!world&&!globe?groupPath(points,a,b):arc(p,q,globe?radius:0,bend);
          if(!path)return null;
          const cross=world&&!topic&&model.groups[p.id].region!==model.groups[q.id].region;
          const color=projected?'var(--at-link)':shared?'var(--manual-ring)':direct?'var(--at-ref)':topic||thematic?'var(--at-topic)':hot?'var(--at-link)':
            !world&&soft?'var(--near-spoke)':world&&!cross?regionColor(model.groups[p.id].region):'var(--at-edge)';
          const emphasis=hot&&(direct||!weak||tracing);
          const strength=!hot&&(projected||shared)?tracing?.035:projected?.23:.28:hot?(emphasis?.94:.42):tracing?.045:direct?.48:topic?.3:world?Math.min(.52,.22+s*.025):soft?.52:.28+.42*weight;
          const width=projected?hot?2:1.15:world?(emphasis?topic?1.55:1.9:weak?.9:topic?1:Math.min(2.6,Math.sqrt(s)*.58)):
            (soft?1.35:.9+1.85*weight)+(hot?.85:0);
          return <g key={i} fill="none" opacity={strength*fade(depth/.44)} className="at-edge"
            data-from={a} data-to={b} data-bend={bend} pointerEvents={world?'none':undefined}
            onClick={()=>{if(!world&&!moved.current)onPair(p.id,q.id);}}>
            {emphasis&&<>
              <path d={path} stroke="var(--at-field)" strokeWidth={width+4} opacity=".72"/>
              <path d={path} stroke={color} strokeWidth={width+3} opacity=".18"/>
            </>}
            {emphasis&&world&&!direct&&!topic&&!projected&&!shared&&<linearGradient id={'at-arc-'+i} gradientUnits="userSpaceOnUse"
              x1={p.x} y1={p.y} x2={q.x} y2={q.y}>
              <stop stopColor={regionColor(model.groups[p.id].region)}/>
              <stop offset=".45" stopColor="var(--at-link)"/>
              <stop offset="1" stopColor={regionColor(model.groups[q.id].region)}/>
            </linearGradient>}
            <path d={path} stroke={emphasis&&world&&!direct&&!topic&&!projected&&!shared?`url(#at-arc-${i})`:color} markerEnd={direct?'url(#at-arrow)':undefined}
              strokeDasharray={projected||topic||soft?'4 4':weak&&!direct?'1 3.5':undefined} strokeLinecap="round"
              strokeWidth={width}/>
            {!world && <path d={path} stroke="transparent" strokeWidth={10} cursor="pointer">
              <title>{model.short(p.id)} ↔ {model.short(q.id)}</title>
            </path>}
          </g>;
        })}
        {order.map(({x:px,y:py,r,id,depth,i})=>{
          if(manual&&id===CONCEPT)return <g key="concept" transform={`translate(${px} ${py})`} opacity={globe?fade(depth/.6):1}
            pointerEvents={depth<=0?'none':undefined} onPointerEnter={()=>setHover(id)} onPointerLeave={()=>setHover(undefined)}>
            <title>{model.groups[group].name} · 构型归属，不代表题对相似</title>
            <circle r={r} fill="var(--manual-ring)" stroke="var(--at-surface)" strokeWidth={2}/>
            <text fontSize={r*.74} fontWeight={700} y={r*.25} textAnchor="middle" fill="var(--at-surface)">构型</text>
          </g>;
          const selected=id===select, hot=id===lit, center=!manual&&!world&&i===0;
          const g=world&&id>=0?model.groups[id]:undefined;
          const post=world?-id-1:id;
          const topic=!g&&model.topics.get(post);
          const extension=kind==='group'&&i>=model.groups[group].members.length;
          const label=g?g.name:model.short(post);
          const data=!g?model.layers.readings[post]:undefined;
          const value=data&&tone!=='base'?ink(tone,data):null;
          const multi=kind==='group'&&!extension&&!center&&model.layers.strengths[id]?.some(([j,v])=>
            j!==group&&j<model.groups.length&&v>=Math.max(110,model.layers.groups[group].core[i]*.55));
          const boundary=manual&&model.groups[group].manual?.boundary.includes(id);
          const localColor=manual?branchColor(manual.branches[i]):undefined;
          const color=g?regionColor(g.region):value?.color??localColor??(topic?'var(--at-topic)':center?'var(--near-spoke)':extension?'var(--at-edge)':multi?'var(--at-ref)':'var(--at-link)');
          const activate=()=>g?onGroup(id):onPost(post);
          const below=r<16||!!topic;
          const textSize=below?clamp(11/z,6,14):clamp(r*(manual?2.2:1.7)/label.length,8,14);
          const endpoint=near&&wire!==undefined&&edges[wire]?.slice(0,2).includes(i);
          const tip=g?(g.card?'人工簇 · ':'')+model.groupName(id)+' · '+g.members.length+' 帖':(manual?role(model.groups[group],id)+' · ':'')+(topic?topic.name:model.catalog[post][2])+
            (data&&tone!=='base'?' · '+display(tone,reading(data,tone)):'');
          const neighbor=adjacent.has(id);
          const muted=subdued(id)||matches&&!matches.has(id);
          const alpha=muted?.14:across.has(id)?.58:tracing&&!hot&&!neighbor?.18:g&&!hot&&!neighbor?Math.min(1,.63+r*.029):1;
          const rim=hot||selected||neighbor;
          const rimColor=selected?'var(--at-selection)':hot?'var(--at-link)':color;
          return <g key={id} transform={`translate(${px} ${py})`}
            opacity={alpha*(globe?.055+.19*fade(depth+1)+.755*fade(depth/.74):1)} pointerEvents={depth<0?'none':undefined}
            role="button" tabIndex={depth<0?-1:0} aria-label={tip} className="at-node" data-node-id={id}
            onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))setFocusId(id);}}
            onBlur={()=>setFocusId(undefined)}
            onPointerEnter={e=>{if(e.pointerType!=='touch')setHover(id);}} onPointerLeave={()=>setHover(undefined)}
            onClick={()=>{if(!moved.current)activate();}}
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}}} cursor="pointer">
            <circle r={Math.max((world?7:11)/z,r+2)} fill="transparent"/>
            {near?<NearGlyph r={r} center={center} label={label} score={scores?.get(id)} tags={marks?.get(id)}
              lit={!!endpoint||hot&&!center||secondary===id&&!center} selected={selected} topic={!!topic} tint={value}/>:<>
            <g pointerEvents="none" color={color}>
              {manual&&<circle r={r+2.6} fill="none" stroke={boundary?'var(--at-topic)':extension?'var(--at-link)':'var(--manual-ring)'}
                strokeWidth={1.2} strokeDasharray={extension?'3 3':undefined} opacity=".82"/>}
              {world&&rim&&<circle r={r*(hot?2.85:1.8)} fill="url(#at-flare)" opacity={hot?1:.43}/>}
              {g?<g transform={`scale(${r})`}>
                <circle r={tone==='base'?2.24:1.45} fill={`url(#at-haze${g.region})`} opacity={tone==='base'?'var(--at-mist)':.28}/>
                {g.card&&<circle r="1.12" fill="none" stroke="var(--manual-ring)" strokeWidth={1.8/(r*z)} />}
                <g key={tone} className={tone==='base'?'at-grains':undefined}>
                  {cloudsByGroup[id]}
                </g>
              </g>:topic?<TopicDiamond r={r} color={color} active={hot||selected}/>:<>
                {(hot||center||neighbor)&&<circle r={r*1.85} fill="url(#at-flare)" opacity={hot?.68:.32}/>}
                <circle r={r} fill={center?'url(#at-near-core)':'var(--at-surface)'}/>
                <circle r={r} fill={color} fillOpacity={center?0:extension?manual?.26:.1:below?value?.opacity??.85:.17}
                  stroke={color} strokeOpacity={value?.opacity??1} strokeDasharray={extension&&!manual?'3 3':undefined}
                  strokeWidth={value?2.4:1.5}/>
                {!center&&!extension&&<circle r={r} fill="url(#at-sheen)" opacity=".68"/>}
              </>}
              {world&&!topic&&rim&&<circle r={r+(selected||hot?4:2.4)} stroke={rimColor} fill="none"
                strokeWidth={hot?2:1.1} opacity={hot?1:neighbor?.67:.9}/>}
              {world&&!topic&&hot&&<circle r={r+7} stroke={rimColor} strokeOpacity=".36" fill="none" strokeWidth="1"/>}
              {!world&&!topic&&(selected||hot||secondary===id||neighbor&&!manual)&&<circle r={r+(neighbor?2.5:4)} stroke={selected?'var(--at-selection)':color} fill="none" strokeWidth={neighbor?1:2} opacity={neighbor?.65:1}/>}
            </g>
            {!world&&depth>=0&&!below&&<text textAnchor="middle" y={textSize*.34}
              fontSize={textSize} fontWeight={center||hot?800:600} fill={center&&!below?'white':'var(--ink)'}
              stroke={below?'var(--at-field)':'none'} strokeWidth={below?textSize*.3:0} paintOrder="stroke">{label}</text>}
            {value&&r>=16&&<circle cx={r*.73} cy={-r*.73} r={5} fill={color} fillOpacity={value.opacity} stroke="var(--at-surface)"/>}
            </>}
          </g>;
        })}
      </g>
      {shown.map(({id,x,y,name,size,focus,topic,depth})=>
        <text key={`${scene}-${globe}-${drifting}-${id}`} data-node-id={id} data-caption={world?ids.indexOf(id):undefined} x={x} y={y+size*.34} fontSize={size} fontWeight={focus?800:650}
          opacity={(globe?fade(depth/(focus?.23:.5)):1)*(across.has(id)?.72:tracing&&id!==lit&&!adjacent.has(id)?.14:1)}
          onClick={()=>{if(!moved.current)world&&id>=0?onGroup(id):onPost(world?-id-1:id);}}
          cursor="pointer" textAnchor="middle" className="at-world-label" stroke="var(--at-field)"
          fill={focus?'var(--accent)':topic?'var(--at-topic-text)':size>=13?'var(--ink)':'var(--at-caption)'} strokeWidth={4}
          strokeLinejoin="round" paintOrder="stroke">{name}</text>)}
    </svg>
    {point&&(!manual||point.id!==CONCEPT)&&point.id!==select&&point.depth>=0&&!dragging&&<div className="at-tip"
      style={world||manual?{left:tipLeft,top:86}:{left:clamp(w/2+point.x*z+x,110,w-110),top:clamp(h/2+point.y*z+y-point.r*z-12,74,h-16)}}>
      {hoverGroup?<><strong>{model.groupName(point.id)}</strong>
        <span>{hoverGroup.members.length} 帖 · {hoverGroup.lines.length} 条边 · 代表帖 {model.short(hoverGroup.members[0])}</span></>:
        info&&<><strong>{model.topics.get(postId)?.name??model.catalog[postId][2]}</strong>
          <span>{manual?role(model.groups[group],postId)+' · '+(model.groups[group].manual?.branches[branchOf(model.groups[group].manual!,postId)]?.name??'未分组'):tone==='base'?'术语层次 '+display('level',info[0])+' · 被引 '+info[4]+' 帖':tones[tone]+' '+display(tone,reading(info,tone))}</span></>}
    </div>}
    {drifting&&<button className="at-drift" aria-label={still?'继续漂移':'暂停漂移'} title={still?'继续漂移':'暂停漂移'}
      onClick={()=>setStill(!still)}><span aria-hidden="true">{still?'▶':'Ⅱ'}</span></button>}
    <div className="at-zoom">
      <button hidden={!globe} aria-pressed={spin} onClick={()=>setSpin(!spin)}>{spin?'暂停':'自转'}</button>
      <button aria-label="缩小"  onClick={()=>zoom(0.8)}>−</button>
      <button aria-label="重置视图" title="重置视图" onClick={()=>{
        change(origin);
        setPlacements(prev=>({...prev,[cameraKey]:{}}));
        setSpin(false);
        if(globe){
          const p=sphere.find(p=>p.id===select);
          if(p){
            const [u,v,q]=p.xyz;
            rotate([-Math.atan2(u,q),Math.atan2(v,Math.hypot(u,q))]);
          }else rotate([0,0]);
        }
      }}>重置</button>
      <span aria-label={`缩放 ${Math.round(z*100)}%`}>{Math.round(z*100)}%</span>
      <button aria-label="放大" onClick={()=>zoom(1.25)}>＋</button>
      <button onClick={()=>{
        const p=points.find(v=>v.id===select);
        if(globe){setSpin(false);orient(select);change({...origin,z});}
        else if(p)change({z,x:-p.x*z,y:-p.y*z});
      }}>定位</button>
    </div>
  </div>;
}
