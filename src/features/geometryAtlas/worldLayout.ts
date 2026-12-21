import type { Model } from './data.ts';

// Anchors, spans and tilt of the main connected regions. Preserve the relative
// coordinates within each region, leaving channels between the dense cores.
const presets = [
  [.36,.265,.173,.192,-.40],
  [.565,.555,.155,.189,.28],
  [.68,.208,.146,.143,-.22],
  [.745,.785,.162,.148,-.43],
  [.875,.465,.102,.187,.02],
  [.133,.454,.092,.204,.32],
  [.295,.748,.156,.170,-.21],
  [.515,.835,.092,.103,.18],
];

// Community detection can add regions with every snapshot. Keep their local
// coordinates together by assigning one deterministic anchor per new region.
function regionPlacement(id:number){
  if(presets[id])return presets[id];
  const angle=(id-presets.length)*2.4;
  return [.5+.37*Math.cos(angle),.5+.37*Math.sin(angle),.088,.096,angle];
}

export function worldLayout(model:Model,ids:number[],w:number,h:number){
  const scale=Math.min(1.55,Math.sqrt(w*h/520000));
  const regions=new Map<number,number[]>();
  for(const {region} of model.groups){
    if(region>=0&&!regions.has(region))regions.set(region,regionPlacement(region));
  }
  let isolated=0;
  const groups=model.groups.map((g,id)=>{
    const r=Math.max(g.card?6:2.1,1.13*g.members.length**.708*scale);
    if(g.region<0){
      const angle=isolated++*2.4;
      const orbit=.46+.025*Math.sin(id*11);
      return {x:w*orbit*Math.cos(angle),y:h*orbit*Math.sin(angle),r,id};
    }
    const [cx,cy,sx,sy,tilt]=regions.get(g.region)!;
    const [u,v]=g.point;
    const x=u*Math.cos(tilt)-v*Math.sin(tilt);
    const y=u*Math.sin(tilt)+v*Math.cos(tilt);
    return {x:w*(cx-.5+sx*x),y:h*(cy-.5+sy*y),r,id};
  });
  const anchors=ids.map(id=>{
    if(id>=0)return groups[id];
    const [[host,strength]]=model.topics.get(-id-1)!.links;
    const p=groups[host],a=id*2.4;
    const d=p.r+(23+10*Math.sin(id))*scale;
    const r=Math.max(2.4,(3+strength/142)*scale);
    return {x:p.x+d*Math.cos(a),y:p.y+d*Math.sin(a),r,id};
  });
  const points=anchors.map(p=>({...p}));
  // Large clusters resist displacement. Topics and small clusters fill the gaps.
  const mobility=points.map(p=>p.id<0?1.5:1/(1+(p.r/(12*scale))**2));
  const padding=points.map(p=>(2.3+1.15*Math.sin(17*p.id))*scale+.105*p.r);
  // Keep a small pocket for the title of the largest group in each region.
  // Pick its side from the available space before moving any neighboring nodes.
  const leaders=Array.from(regions.keys(),i=>groups.filter(g=>model.groups[g.id].region===i)
    .sort((a,b)=>b.r-a.r)[0]).filter(Boolean);
  const slots=leaders.map(({id,x,y,r})=>{
    const rx=model.groups[id].name.length*(w<540?5.5:6.5)+4;
    const sign=y>0?1:-1;
    const outward=y+sign*(r+14);
    return {id,rx,side:Math.abs(outward)<h/2-22&&!(outward>h/2-66&&x>w/2-200)?sign:-sign};
  });
  for(let pass=0;pass<64;pass++){
    const pull=.12*Math.max(0,1-pass/40);
    for(let i=0;i<points.length;i++){
      const p=points[i];
      p.x+=(anchors[i].x-p.x)*pull;
      p.y+=(anchors[i].y-p.y)*pull;
      for(let j=0;j<i;j++){
        const q=points[j],dx=p.x-q.x||.01,dy=p.y-q.y||.01;
        const min=p.r+q.r+padding[i]+padding[j];
        if(Math.abs(dx)>=min||Math.abs(dy)>=min)continue;
        const d=Math.hypot(dx,dy);
        if(d>=min)continue;
        const f=(min/d-1)/(mobility[i]+mobility[j]);
        p.x+=dx*f*mobility[i];p.y+=dy*f*mobility[i];
        q.x-=dx*f*mobility[j];q.y-=dy*f*mobility[j];
      }
    }
    if(pass<56)for(const {id,rx,side} of slots){
      const host=points[id];
      const cy=host.y+side*(host.r+14);
      for(const p of points){
        if(p===host)continue;
        const dx=p.x-host.x,dy=p.y-cy;
        const overlapX=rx+p.r+2-Math.abs(dx),overlapY=11+p.r+2-Math.abs(dy);
        if(overlapX<=0||overlapY<=0)continue;
        if(overlapX<overlapY)p.x+=Math.sign(dx||1)*overlapX*.7;
        else p.y+=Math.sign(dy||1)*overlapY*.7;
      }
    }
    for(const p of points){
      const a=w/2-p.r-12,b=h/2-p.r-14;
      const dist=Math.hypot((p.x/a)**2,(p.y/b)**2);
      if(dist>1){p.x/=Math.sqrt(dist);p.y/=Math.sqrt(dist);}
      if(p.x+p.r>w/2-190)p.y=Math.min(p.y,h/2-51-p.r);
    }
  }
  return points;
}
