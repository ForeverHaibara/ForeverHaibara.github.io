import { useEffect, useMemo, useRef, useState } from 'react';
import { display, ink, reading, tones, type Tone } from './layers.ts';
import type { Edge, Kind, Model, Point } from './data.ts';

const colors = ['#1279bc','#098879','#7958bb','#c56531','#4270c2','#b44379','#458345'];
type Camera = { x:number; y:number; z:number };
const origin = {x:0,y:0,z:1};
const clamp = (v:number,a:number,b:number) => Math.min(b,Math.max(a,v));

interface Props {
  model:Model; scene:string; kind:Kind; ids:number[]; edges:Edge[]; group:number;
  tone:Tone; globe:boolean; references:boolean; matches?:Set<number>;
  active:number; secondary?:number; marks:Set<number>; onPost:(n:number)=>void;
  onPair:(a:number,b:number)=>void; onGroup:(g:number)=>void;
}

function position(model:Model, kind:Kind, ids:number[], group:number, w:number,h:number) {
  const world = kind === 'world', near = kind === 'near';
  const compressed = Math.min(1, Math.sqrt(w*h/520000));
  const points = ids.map((id,i) => {
    let x:number, y:number, r:number;
    if (world) {
      const host=id<0 ? model.topics.get(-id-1)!.links[0][0] : id;
      const g = model.groups[host];
      const zone = g.region, angle = (zone-1)*Math.PI/3 - 0.8;
      const ring = zone < 0 ? 0.86 : zone === 0 ? 0 : 0.6;
      const a = zone < 0 ? i*2.4 : angle;
      x = (ring*Math.cos(a)+g.point[0]*0.35)*w*0.47;
      y = (ring*Math.sin(a)+g.point[1]*0.38)*h*0.47;
      r = Math.max(3,(2.6+Math.sqrt(g.members.length)*1.91)*compressed);
      if(id<0) {
        x+=Math.cos(id*2.4)*(r+17);y+=Math.sin(id*2.4)*(r+17);r=6*compressed+1;
      }
    } else if (near) {
      const t = (i-1)*2.4-1.7, d = i ? (ids.length>9 && i<=Math.floor(ids.length*.35) ? 0.22 : 0.38) : 0;
      x = Math.cos(t)*d*w; y = Math.sin(t)*d*h;
      r = clamp(Math.sqrt(w*h/ids.length)*0.15,16,32) + (i===0 ? 7 : 0);
    } else {
      const xy = model.groups[group].xy[i];
      if(!xy) {
        const angle=2.4*(i-model.groups[group].members.length);
        return {x:Math.cos(angle)*w*.45,y:Math.sin(angle)*h*.44,r:7,id};
      }
      const span=ids.length>model.groups[group].members.length?.34:.42;
      const spread=(v:number)=>v+.26*(1-v*v)*Math.tanh(3.5*v);
      x = spread(xy[0])*w*span; y = spread(xy[1])*h*span;
      r = clamp(Math.sqrt(w*h/ids.length)*0.074,5,17) + Math.min(7,Math.sqrt(model.layers.groups[group].degree[i]??1)*1.7);
    }
    return {x,y,r, id};
  });
  for (let iter=0;iter<65;iter++) {
    for (let i=0;i<points.length;i++) {
      const p=points[i];
      for (let j=0;j<i;j++) {
        const q=points[j], dx=p.x-q.x || 0.01, dy=p.y-q.y || 0.01;
        const min=p.r+q.r+(world?8*compressed:near?12:Math.min(24,24*compressed));
        if (Math.abs(dx)>min || Math.abs(dy)>min) continue;
        const d=Math.hypot(dx,dy);
        if(d>=min) continue;
        const fixed=near && j===0, k=(min-d)/d*(fixed?1:0.5);
        p.x+=dx*k; p.y+=dy*k;
        if(!fixed) { q.x-=dx*k; q.y-=dy*k; }
      }
      const a=w/2-p.r-12, b=h/2-p.r-(world || !near ? 23:12);
      p.x=clamp(p.x,-a,a); p.y=clamp(p.y,-b,b);
    }
  }
  return points;
}

function clouds(m:Model,t:Tone) {
  return m.groups.map(g=>{
    const paths=new Map<string,string>();
    g.members.forEach((n,i)=>{
      const a=i*2.39996, d=Math.sqrt((i+.18)/g.members.length)*.92;
      const {color,opacity}=ink(t,m.layers.readings[n]);
      const key=t==='base'?'currentColor:1':color+':'+opacity;
      const segment='M'+(d*Math.cos(a)).toFixed(3)+' '+(d*Math.sin(a)).toFixed(3)+'h.001';
      paths.set(key,(paths.get(key)??'')+segment);
    });
    return [...paths].map(([key,path])=>{
      const [color,alpha]=key.split(':');
      return <path key={key} d={path} stroke={color} opacity={Number(alpha)}
        strokeLinecap="round" strokeWidth={1.53/Math.sqrt(g.members.length)}/>;
    });
  });
}

function onSphere(x:number,y:number,w:number,h:number) {
  const u=x*2/w,v=y*2/h;
  const theta=Math.atan2(v,u), phi=Math.min(.965,Math.hypot(u,v))*Math.PI;
  return {u:Math.cos(theta)*Math.sin(phi),v:Math.sin(theta)*Math.sin(phi),q:Math.cos(phi)};
}

export function MapView({model,scene,tone,globe,references,matches,kind,ids,edges,group,active,secondary,marks,onPost,onPair,onGroup}:Props) {
  const root = useRef<HTMLDivElement>(null);
  const [size,setSize]=useState<Point>([860,540]);
  const [w,h]=size, world=kind==='world', near=kind==='near';
  const [cameras,setCameras]=useState<Record<string,Camera>>({});
  const cameraKey=scene+(globe?'sphere':'plane');
  const camera=cameras[cameraKey] ?? origin;
  const [spin,setSpin]=useState(false);
  const [angle,rotate]=useState<Point>([0,0]);
  const [yaw,pitch]=angle;
  const radius=Math.min(w,h)*.45;
  const cloudsByGroup=useMemo(()=>clouds(model,tone),[model,tone]);
  const {x,y,z}=camera;
  const drag=useRef<{x:number;y:number;base:Camera;angles:Point}|null>(null);
  const moved=useRef(false);
  const [hover,setHover]=useState<number>();
  const plane=useMemo(()=>position(model,kind,ids,group,w,h),[model,kind,ids,group,w,h]);
  const select=world? active<0?active:group : active;
  const orient=(id:number)=>{
    const p=plane.find(p=>p.id===id);
    if(!p)return;
    const {u,v,q}=onSphere(p.x,p.y,w,h);
    rotate([-Math.atan2(u,q),Math.atan2(v,Math.hypot(u,q))]);
  };
  useEffect(()=>{if(globe)orient(select);},[scene,globe,select]);
  useEffect(()=>{
    if(!spin||!globe||hover!==undefined)return;
    const timer=window.setInterval(()=>rotate(([a,b])=>[a+0.009,b]),60);
    return ()=>window.clearInterval(timer);
  },[spin,globe,hover]);
  const points=plane.map(p=>{
    if(!globe)return {...p,depth:1};
    const {u,v,q}=onSphere(p.x,p.y,w,h);
    const f=q*Math.cos(yaw)-u*Math.sin(yaw);
    const depth=f*Math.cos(pitch)+v*Math.sin(pitch);
    return {...p,depth,x:radius*(u*Math.cos(yaw)+q*Math.sin(yaw)),
      y:radius*(v*Math.cos(pitch)-f*Math.sin(pitch)),r:p.r*(.54+.38*depth)};
  });
  const point=hover===undefined?undefined:points.find(p=>p.id===hover);
  const lit=point?.id??select;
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
  const shown=new Map<number,number>();
  if(world){
    const occupied:number[][]=[];
    const ranked=[...points].sort((a,b)=>Number(b.id===lit)-Number(a.id===lit)||b.r-a.r);
    for(const p of ranked) {
      if(p.id<0||p.depth<0)continue;
      const width=(model.groups[p.id].name.length*6.2+7)/z;
      if(p.id!==lit && (p.r*z<6 || shown.size>w*h*z*z/20500)) continue;
      for(const sign of [1,-1]) {
        const cy=p.y+sign*(p.r+11/z);
        const left=(p.x-width)*z+x+w/2, top=cy*z+y+h/2;
        if(p.id!==lit && (left<2 || left+2*width*z>w-2 || top<12 || top>h-12 ||
          occupied.some(([a,b,k])=>Math.abs(p.x-a)<width+k+18/z && Math.abs(cy-b)<38/z) ||
          points.some(q=>q!==p && Math.abs(p.x-q.x)<width+q.r/2 && Math.abs(cy-q.y)<q.r*0.7+3/z))) continue;
        occupied.push([p.x,cy,width]); shown.set(p.id,cy); break;
      }
    }
  }
  return <div className="at-map" ref={root}>
    <svg viewBox={`0 0 ${w} ${h}`} aria-label={world?'全局题簇图':near?'近邻关系图':'题簇成员图'} tabIndex={0}
      onPointerDown={e=>{
        moved.current=false;
        drag.current={x:e.clientX,y:e.clientY,base:camera,angles:angle};
        setSpin(false);
        if(e.target===e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        if(!drag.current) return;
        const d=drag.current,dx=e.clientX-d.x,dy=e.clientY-d.y;
        if(Math.hypot(dx,dy)>4) moved.current=true;
        if(moved.current&&globe)rotate([d.angles[0]+dx/radius,d.angles[1]-dy/radius]);
        else if(moved.current) change({...d.base,x:d.base.x+dx,y:d.base.y+dy});
      }}
      onPointerLeave={()=>{drag.current=null; setHover(undefined);}}
      onPointerCancel={()=>{drag.current=null;}}
      onPointerUp={()=>{drag.current=null;}}>
      <g transform={`translate(${w/2+x} ${h/2+y}) scale(${z})`}>

        <defs>
          <marker id="at-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0 0L8 4 0 8Z" fill="var(--at-ref)"/>
          </marker>
          <radialGradient id="at-ocean"><stop stopColor="#3299cb" stopOpacity=".02"/>
            <stop offset="1" stopColor="#3299cb" stopOpacity=".16"/></radialGradient>
        </defs>
        {globe&&<g pointerEvents="none" stroke="#5296b7" strokeOpacity=".32">
          <circle r={radius} fill="url(#at-ocean)"/>
          {[-.65,0,.65].map(k=><ellipse key={k} rx={radius*Math.sqrt(1-k*k)} ry={radius*.13} cy={k*radius} fill="none"/>)}
          {[.32,.72].map(k=><ellipse key={k} rx={radius*k} ry={radius} fill="none"/>)}
        </g>}
        {edges.map(([a,b,s],i)=>{
          const p=points[a],q=points[b];
          if(!p||!q||p.depth<0||q.depth<0) return null;
          const hot=lit===p.id||lit===q.id;
          const topic=world && (p.id<0||q.id<0);
          if(world&&!hot&&(topic||s<(references?2:3)))return null;
          const marked=near && a===0 && marks.has(q.id);
          const direct=world&&references&&!topic;
          const dx=q.x-p.x,dy=q.y-p.y;
          const k=direct?Math.min(.42,(q.r+3)/(Math.hypot(dx,dy)||1)):0;
          return <g key={i} onClick={()=>{if(!world&&!moved.current)onPair(p.id,q.id);}}>
            <line x1={p.x} y1={p.y} x2={q.x-k*dx} y2={q.y-k*dy}
              stroke={direct?'var(--at-ref)':marked||topic?'#d7932d':hot?'#159e99':near&&a===0?'#5b98c3':'#8caac5'}
              markerEnd={direct?'url(#at-arrow)':undefined}
              opacity={hot?.88:world?.45:near&&a!==0?.28:.53} strokeDasharray={marked||topic?'5 4':undefined}
              strokeWidth={world?Math.min(4,Math.sqrt(s)*.72):near&&a===0?1.7+s/480:hot?2:1.2}/>
            {!world && <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="transparent" strokeWidth={10} cursor="pointer">
              <title>{model.short(p.id)} ↔ {model.short(q.id)}</title>
            </line>}
          </g>;
        })}
        {points.map(({x:px,y:py,r,id,depth},i)=>{
          const selected=id===select, hot=id===lit, center=!world&&i===0;
          const g=world&&id>=0?model.groups[id]:undefined;
          const post=world?-id-1:id;
          const topic=!g&&model.topics.get(post);
          const extension=kind==='group'&&i>=model.groups[group].members.length;
          const label=g?g.name:model.short(post);
          const data=!g?model.layers.readings[post]:undefined;
          const value=data&&tone!=='base'?ink(tone,data):null;
          const color=g?colors[g.region]??'#7893aa':value?.color??(topic?'#d8881a':center?'#1276ad':extension?'#7399bc':marks.has(id)?'#c77225':'#059692');
          const activate=()=>g?onGroup(id):onPost(post);
          const below=r<16||!!topic;
          const textSize=below?clamp(11/z,6,14):clamp(r*1.7/label.length,8,14);
          const score=near&&r>=24&&edges[i-1]?.[2];
          const tip=g?model.groupName(id)+' · '+g.members.length+' 帖':(topic?topic.name:model.catalog[post][2])+
            (data&&tone!=='base'?' · '+display(tone,reading(data,tone)):'');
          const muted=matches&&!matches.has(id);
          return <g key={id} transform={`translate(${px} ${py})`}
            opacity={depth<0?.12:muted?.14:globe?.52+depth*.48:1} pointerEvents={depth<0?'none':undefined}
            role="button" tabIndex={depth<0?-1:0} aria-label={tip} className="at-node"
            onPointerEnter={e=>{if(e.pointerType!=='touch')setHover(id);}} onPointerLeave={()=>setHover(undefined)}
            onClick={()=>{if(!moved.current)activate();}}
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}}} cursor="pointer">
            <circle r={Math.max(11/z,r+2)} fill="transparent"/>
            {(selected||hot||secondary===id||center)&&<circle r={r+4} stroke={selected?'#ea9d27':center?'#328fcb':'#18a89b'} fill="none" strokeWidth={selected?3:1.7}/>}
            {topic?<path d={`M0 ${-r-2} L${r+2} 0 0 ${r+2} ${-r-2} 0Z`} fill={color} stroke="var(--at-surface)" strokeWidth="1.5"/>:
            <circle r={r} fill={g?color:center&&!below?'#115681':below?color:'var(--at-surface)'} strokeDasharray={extension?'3 2':undefined}
              fillOpacity={g?.09:extension?.28:below?value?.opacity??1:1} stroke={color} strokeOpacity={g?.3:value?.opacity??1} strokeWidth={center||value?2.6:1.45}/>}
            {g&&<g transform={`scale(${r})`} color={color}>{cloudsByGroup[id]}</g>}
            {!g&&depth>=0&&(!world||hot||selected||z>1.8)&&<text textAnchor="middle" y={below?r+textSize+2:score?-1:textSize*.34}
              fontSize={textSize} fontWeight={center||hot?800:600} fill={center&&!below?'white':'var(--ink)'}
              stroke={below?'var(--at-field)':'none'} strokeWidth={below?textSize*.3:0} paintOrder="stroke">{label}</text>}
            {!!score&&<text y={14} fontSize={10.5} textAnchor="middle" fill="var(--muted)">{(score/1000).toFixed(2)}</text>}
            {value&&r>=16&&<circle cx={r*.73} cy={-r*.73} r={5} fill={color} fillOpacity={value.opacity} stroke="var(--at-surface)"/>}
          </g>;
        })}
        {world&&[...shown].reverse().map(([id,cy])=>
          <text key={id} x={points[id].x} y={cy+4/z} fontSize={12/z} fontWeight={700}
            onClick={()=>{if(!moved.current)onGroup(id);}} cursor="pointer" textAnchor="middle"
            className="at-world-label" stroke="var(--at-field)" fill={lit===id?'var(--accent)':'var(--ink)'} strokeWidth={5/z}
            strokeLinejoin="round" paintOrder="stroke">{model.groups[id].name}</text>)}
      </g>
    </svg>
    {point&&point.depth>=0&&!drag.current&&<div className="at-tip"
      style={{left:clamp(w/2+point.x*z+x,110,w-110),top:clamp(h/2+point.y*z+y-point.r*z-12,74,h-16)}}>
      {hoverGroup?<><strong>{model.groupName(point.id)}</strong>
        <span>{hoverGroup.members.length} 帖 · {hoverGroup.lines.length} 条边 · 代表帖 {model.short(hoverGroup.members[0])}</span></>:
        info&&<><strong>{model.topics.get(postId)?.name??model.catalog[postId][2]}</strong>
          <span>{tone==='base'?'术语层次 '+display('level',info[0])+' · 被引 '+info[4]+' 帖':tones[tone]+' '+display(tone,reading(info,tone))}</span></>}
    </div>}
    <div className="at-zoom">
      <button hidden={!globe} aria-pressed={spin} onClick={()=>setSpin(!spin)}>{spin?'暂停':'自转'}</button>
      <button aria-label="缩小"  onClick={()=>zoom(0.8)}>−</button>
      <button title="重置位置" onClick={()=>change(origin)}>{Math.round(z*100)}%</button>
      <button aria-label="放大" onClick={()=>zoom(1.25)}>＋</button>
      <button onClick={()=>{
        const p=points.find(v=>v.id===select);
        if(globe){setSpin(false);orient(select);change({...origin,z});}
        else if(p)change({z,x:-p.x*z,y:-p.y*z});
      }}>定位</button>
    </div>
  </div>;
}
