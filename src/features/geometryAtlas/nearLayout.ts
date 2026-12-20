import type { Edge } from './data.ts';
import { arc, type ScreenNode } from './projection.ts';

// Fix the query at the origin. Springs use the actual center scores, while
// unscored neighbor pairs exert only a small attraction toward each other.
export function nearLayout(ids:number[],edges:Edge[],w:number,h:number){
  const scale=Math.sqrt(w*h/ids.length);
  const size=Math.min(34,Math.max(14,scale*.205),Math.min(w,h)*.108);
  const nodes=ids.map((id,i)=>{
    const angle=i*2.4-2, d=i?.19+.21*Math.sqrt(i/ids.length):0;
    return {id,x:w*d*Math.cos(angle),y:h*d*Math.sin(angle),r:i?size:size*1.24,dx:0,dy:0};
  });
  const gap=Math.min(19,size*.54);
  for(let step=0;step<180;step++){
    const cooling=Math.min(1,(180-step)/45);
    function force(i:number,j:number,s?:number){
      const p=nodes[i],q=nodes[j];
      const x=p.x-q.x,y=p.y-q.y,d=Math.hypot(x,y)||1;
      const min=p.r+q.r+gap;
      const reach=Math.min(.38*Math.sqrt(w*h),size*8);
      const pull=s===undefined?Math.min(24,scale*scale*.32/(d*d))+.66*Math.max(0,min-d):
        i===0?(reach*(1-.62*s/1000)-d)*.072:(min*1.24-d)*.025;
      const k=pull/d;
      p.dx+=x*k;p.dy+=y*k;q.dx-=x*k;q.dy-=y*k;
    }
    for(let i=1;i<nodes.length;i++)for(let j=0;j<i;j++)force(i,j);
    for(const [a,b,s] of edges)force(a,b,s);
    for(const n of nodes){
      if(n===nodes[0])continue;
      n.x+=Math.max(-9,Math.min(9,n.dx-n.x*.014*h/w))*cooling;
      n.y+=Math.max(-9,Math.min(9,n.dy-n.y*.014*w/h))*cooling;
      n.dx=n.dy=0;
    }
  }
  // Keep the spring ordering, but separate spokes that would hide behind a closer node.
  const ring=nodes.slice(1).sort((a,b)=>Math.atan2(a.y,a.x)-Math.atan2(b.y,b.x));
  ring.forEach((n,i)=>{
    const angle=-Math.PI+2*Math.PI*(i+.5)/ring.length;
    const d=Math.max(Math.hypot(n.x,n.y),Math.min(w,h)*.29);
    n.x=Math.cos(angle)*Math.min(w*.41,d*Math.sqrt(w/h));
    n.y=Math.sin(angle)*Math.min(h*.40,d);
  });
  // Separate remaining overlaps and leave room for the zoom controls.
  for(let step=0;step<60;step++){
    for(let i=1;i<nodes.length;i++){
      const p=nodes[i];
      for(let j=0;j<i;j++){
        const q=nodes[j],x=p.x-q.x||.01,y=p.y-q.y||.01,d=Math.hypot(x,y);
        const push=(p.r+q.r+gap-d)/d*(j?.5:1);
        if(push<=0)continue;
        p.x+=x*push;p.y+=y*push;
        if(j){q.x-=x*push;q.y-=y*push;}
      }
      const a=w/2-p.r-9,b=h/2-p.r-9;
      p.x=Math.max(-a,Math.min(a,p.x));
      p.y=Math.max(-b,Math.min(p.x+p.r>w/2-182?b-43:b,p.y));
    }
  }
  return nodes;
}

export function nearPath(points:Pick<ScreenNode,'x'|'y'>[],a:number,b:number){
  const p=points[a],q=points[b];
  return 'M'+p.x+' '+p.y+'L'+q.x+' '+q.y;
}

// Prefer a light bend, routing longer links around intervening glyphs.
export function groupPath(points:ScreenNode[],a:number,b:number){
  const p=points[a],q=points[b],dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
  const sign=(a+b)%2?1:-1;
  let best=0,cost=Infinity;
  for(const bend of [a?.13:.04,-.13,.24,-.24,.39,-.39]){
    let penalty=Math.abs(bend)*3;
    for(const n of points){
      if(n===p||n===q)continue;
      const t=((n.x-p.x)*dx+(n.y-p.y)*dy)/(d*d||1);
      if(t<=0||t>=1)continue;
      const offset=2*t*(1-t)*bend*sign*Math.min(325,d);
      const distance=Math.abs(((n.x-p.x)*dy-(n.y-p.y)*dx)/(d||1)-offset);
      penalty+=Math.max(0,n.r+4-distance)**2;
    }
    if(penalty<cost){best=bend*sign;cost=penalty;}
    if(cost<1)break;
  }
  return arc(p,q,0,best);
}
