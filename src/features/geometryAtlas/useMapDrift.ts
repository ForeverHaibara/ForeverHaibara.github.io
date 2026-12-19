import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { arc, type ScreenNode } from './projection.ts';

export function useReducedMotion(){
  const [reduced,setReduced]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{
    const query=window.matchMedia('(prefers-reduced-motion: reduce)');
    const change=()=>setReduced(query.matches);
    query.addEventListener('change',change);
    return ()=>query.removeEventListener('change',change);
  },[]);
  return reduced;
}

// Move the SVG geometry together without rerendering hundreds of React nodes
// or changing the chosen label slots at every animation frame.
export function useMapDrift(root:RefObject<HTMLDivElement|null>,points:ScreenNode[],
  enabled:boolean,paused:boolean,selected:number,zoom:number){
  const elapsed=useRef(0);
  useLayoutEffect(()=>{
    if(!enabled)return;
    const map=root.current!;
    const nodes=map.querySelectorAll<SVGGElement>('.at-node');
    const labels=[...map.querySelectorAll<SVGTextElement>('[data-caption]')];
    const paths=[...map.querySelectorAll<SVGGElement>('[data-bend]')].map(g=>({
      a:Number(g.dataset.from),b:Number(g.dataset.to),bend:Number(g.dataset.bend),
      strokes:g.querySelectorAll('path')
    }));
    const offsets=points.map((p,i)=>{
      const phase=p.id*2.39996;
      let space=9;
      for(const q of points){
        if(q===p||Math.abs(p.x-q.x)>p.r+q.r+space)continue;
        space=Math.min(space,Math.hypot(p.x-q.x,p.y-q.y)-p.r-q.r);
      }
      // Both axes can peak together and two neighbors can drift toward each other.
      const amplitude=Math.max(0,Math.min(2.1,Math.sqrt(p.r)*.62,space*.32))/Math.max(1,zoom);
      const cloud=nodes[i].querySelector('.at-grains');
      return {phase,amplitude,cloud};
    });
    function paint(t:number){
      const moved=points.map((p,i)=>{
        const {phase,amplitude,cloud}=offsets[i];
        cloud?.setAttribute('transform',`rotate(${t*(p.id%2?1:-1)*(1.8+p.id%5*.42)})`);
        const amount=p.id===selected?0:amplitude*Math.min(1,t/2);
        const x=p.x+amount*Math.sin(t*.67+phase);
        const y=p.y+amount*Math.cos(t*.49+phase);
        nodes[i].setAttribute('transform',`translate(${x} ${y})`);
        return {...p,x,y};
      });
      for(const label of labels){
        const i=Number(label.dataset.caption);
        const dx=(moved[i].x-points[i].x)*zoom,dy=(moved[i].y-points[i].y)*zoom;
        label.setAttribute('transform',`translate(${dx} ${dy})`);
      }
      for(const {a,b,bend,strokes} of paths){
        const path=arc(moved[a],moved[b],0,bend);
        for(const stroke of strokes)stroke.setAttribute('d',path);
      }
    }
    paint(elapsed.current);
    if(paused)return;
    let last=performance.now();
    function step(now:number){
      frame=requestAnimationFrame(step);
      if(now-last<32)return;
      const dt=Math.min(80,now-last);
      last=now;
      const bounds=map.getBoundingClientRect();
      if(document.hidden||bounds.bottom<0||bounds.top>innerHeight)return;
      elapsed.current+=dt/1000;
      paint(elapsed.current);
    }
    let frame=requestAnimationFrame(step);
    return ()=>cancelAnimationFrame(frame);
  },[root,points,enabled,paused,selected,zoom]);
}
