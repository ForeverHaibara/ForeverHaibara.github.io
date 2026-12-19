import { useEffect, useMemo, useRef, useState } from 'react';
import type { Edge, Kind, Model, Point } from './data.ts';

const colors = ['#1279bc','#098879','#7958bb','#c56531','#4270c2','#b44379','#458345'];
type Camera = { x:number; y:number; z:number };
const origin = {x:0,y:0,z:1};
const clamp = (v:number,a:number,b:number) => Math.min(b,Math.max(a,v));

interface Props {
  model:Model; scene:string; kind:Kind; ids:number[]; edges:Edge[]; group:number;
  active:number; secondary?:number; marks:Set<number>; onPost:(n:number)=>void;
  onPair:(a:number,b:number)=>void; onGroup:(g:number)=>void;
}

function position(model:Model, kind:Kind, ids:number[], group:number, w:number,h:number) {
  const world = kind === 'world', near = kind === 'near';
  const compressed = Math.min(1, Math.sqrt(w*h/520000));
  const points = ids.map((id,i) => {
    let x:number, y:number, r:number;
    if (world) {
      const g = model.groups[id];
      const zone = g.region, angle = (zone-1)*Math.PI/3 - 0.8;
      const ring = zone < 0 ? 0.86 : zone === 0 ? 0 : 0.6;
      const a = zone < 0 ? i*2.4 : angle;
      x = (ring*Math.cos(a)+g.point[0]*0.35)*w*0.47;
      y = (ring*Math.sin(a)+g.point[1]*0.38)*h*0.47;
      r = Math.max(3,(2.6+Math.sqrt(g.members.length)*1.82)*compressed);
    } else if (near) {
      const t = (i-1)*2.4-1.7, d = i ? (ids.length>9 && i<=Math.floor(ids.length*.35) ? 0.22 : 0.38) : 0;
      x = Math.cos(t)*d*w; y = Math.sin(t)*d*h;
      r = clamp(Math.sqrt(w*h/ids.length)*0.15,16,32) + (i===0 ? 7 : 0);
    } else {
      const xy = model.groups[group].xy[i];
      x = xy[0]*w*0.43; y = xy[1]*h*0.41;
      r = clamp(Math.sqrt(w*h/ids.length)*0.11,7,24);
    }
    return {x,y,r, id};
  });
  for (let iter=0;iter<65;iter++) {
    for (let i=0;i<points.length;i++) {
      const p=points[i];
      for (let j=0;j<i;j++) {
        const q=points[j], dx=p.x-q.x || 0.01, dy=p.y-q.y || 0.01;
        const min=p.r+q.r+(world?9*compressed:near?12:17);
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
function cloud(n:number,r:number) {
  return Array.from({length:n},(_,i)=>{
    const a=i*2.4, d=Math.sqrt((i+0.1)/n)*r;
    return 'M'+(d*Math.cos(a)).toFixed(1)+' '+(d*Math.sin(a)).toFixed(1)+'h.01';
  }).join('');
}

export function MapView({model,scene,kind,ids,edges,group,active,secondary,marks,onPost,onPair,onGroup}:Props) {
  const root = useRef<HTMLDivElement>(null);
  const [size,setSize]=useState<Point>([860,540]);
  const [w,h]=size, world=kind==='world', near=kind==='near';
  const [cameras,setCameras]=useState<Record<string,Camera>>({});
  const camera=cameras[scene] ?? origin;
  const {x,y,z}=camera;
  const drag=useRef<{x:number;y:number;base:Camera}|null>(null);
  const moved=useRef(false);
  const [hover,setHover]=useState<number>();
  const points=useMemo(()=>position(model,kind,ids,group,w,h),[model,kind,ids,group,w,h]);
  const select=world? group: active;
  const lit=hover ?? select;
  const change=(next:Camera)=>setCameras(prev=>({...prev,[scene]:next}));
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
        drag.current={x:e.clientX,y:e.clientY,base:camera};
        if(e.target===e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        if(!drag.current) return;
        const d=drag.current,dx=e.clientX-d.x,dy=e.clientY-d.y;
        if(Math.hypot(dx,dy)>4) moved.current=true;
        if(moved.current) change({...d.base,x:d.base.x+dx,y:d.base.y+dy});
      }}
      onPointerLeave={()=>{drag.current=null; setHover(undefined);}}
      onPointerCancel={()=>{drag.current=null;}}
      onPointerUp={()=>{drag.current=null;}}>
      <g transform={`translate(${w/2+x} ${h/2+y}) scale(${z})`}>
        {edges.map(([a,b,s],i)=>{
          const p=points[a],q=points[b];
          if(!p||!q) return null;
          const hot=lit===p.id||lit===q.id;
          if(world && s<3 && !hot) return null;
          const marked=near && a===0 && marks.has(q.id);
          return <g key={i} onClick={()=>{if(!world && !moved.current)onPair(p.id,q.id);}}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y}
              stroke={marked?'#ce7425':hot?'#14998f':near && a===0?'#5b98c3':'#8caac5'}
              opacity={hot?0.8:world?0.42:near&&a!==0?0.34:0.6} strokeDasharray={marked?'5 4':undefined}
              strokeWidth={world?Math.min(4,Math.sqrt(s)*0.74):near && a===0?1.7+s/480:hot?2:1.15}/>
            {!world && <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="transparent" strokeWidth={10} cursor="pointer">
              <title>{model.short(p.id)} ↔ {model.short(q.id)}</title>
            </line>}
          </g>;
        })}
        {points.map(({x:px,y:py,r,id},i)=>{
          const selected=id===select, hot=id===lit, center=!world && i===0;
          const g=world?model.groups[id]:undefined;
          const label=g?g.name:model.short(id);
          const color=g?colors[g.region]??'#7893aa':center?'#115b91':marks.has(id)?'#b85b18':'#087d81';
          const activate=()=>world?onGroup(id):onPost(id);
          const below=r<16;
          const textSize=below?11:clamp(r*1.7/label.length,8,14);
          const score=near&&r>=24&&edges[i-1]?.[2];
          return <g key={id} transform={`translate(${px} ${py})`}
            role="button" tabIndex={0} aria-label={g?g.name+' · '+g.members.length+' 帖':model.catalog[id][2]}
            onPointerEnter={()=>setHover(id)} onPointerLeave={()=>setHover(undefined)}
            onClick={()=>{if(!moved.current)activate();}}
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}}} cursor="pointer">
            <title>{g?g.name+' · '+g.members.length+' 帖':model.catalog[id][2]}</title>
            {(selected||hot||secondary===id)&&<circle r={r+4} stroke={selected?'#e39326':'#18a89b'} fill="none" strokeWidth="2.5"/>}
            <circle r={r} fill={g?color:center?color:selected?'#c6f5ee':'#fff'}
              fillOpacity={g?0.085:1} stroke={color} strokeOpacity={g?0.24:1} strokeWidth={center?2:1.45}/>
            {g&&<path d={cloud(g.members.length,r*0.91)} stroke={color} fill="none" strokeLinecap="round"
              strokeWidth={r/Math.sqrt(g.members.length)*1.43}/>}
            {!world&&<text textAnchor="middle" y={below?r+textSize+2:score?-1:textSize*0.34}
              fontSize={textSize} fontWeight={center||hot?800:600} fill={center&&!below?'white':hot?'#074870':'#234760'}
              stroke={below?'#f6fbff':'none'} strokeWidth={below?textSize*0.28:0} paintOrder="stroke">{label}</text>}
            {!!score&&<text y={14} fontSize={10.5} textAnchor="middle" fill="#476681">{(score/1000).toFixed(2)}</text>}
          </g>;
        })}
        {world&&[...shown].reverse().map(([id,cy])=>
          <text key={id} x={points[id].x} y={cy+4/z} fontSize={12/z} fontWeight={700}
            onClick={()=>{if(!moved.current)onGroup(id);}} cursor="pointer" textAnchor="middle"
            stroke="#f6fbff" fill={lit===id?'#955010':'#244962'} strokeWidth={5/z}
            strokeLinejoin="round" paintOrder="stroke">{model.groups[id].name}</text>)}
      </g>
    </svg>
    <div className="at-zoom">
      <button aria-label="缩小" onClick={()=>zoom(0.8)}>−</button>
      <button title="重置位置" onClick={()=>change(origin)}>{Math.round(z*100)}%</button>
      <button aria-label="放大" onClick={()=>zoom(1.25)}>＋</button>
      <button onClick={()=>{
        const p=points.find(v=>v.id===select);
        if(p)change({z,x:-p.x*z,y:-p.y*z});
      }}>定位</button>
    </div>
  </div>;
}
