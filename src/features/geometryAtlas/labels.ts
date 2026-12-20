import type { Model } from './data.ts';
import type { ScreenNode } from './projection.ts';

type Box = {x:number;y:number;rx:number;ry:number};

export function captions(points:ScreenNode[],model:Model,world:boolean,lit:number,selected:number,
  w:number,h:number,camera:{x:number;y:number;z:number},globe:boolean,matches?:Set<number>,adjacent=new Set<number>(),tracing=false,tipLeft?:number,allowed?:Set<number>){
  const {x,y,z}=camera;
  const visible=points.filter(p=>p.depth>=0).map(p=>({
    ...p,x:w/2+x+p.x*z,y:h/2+y+p.y*z,r:p.r*z,
    priority:(p.id===lit?2000:adjacent.has(p.id)?tracing?1500:4:p.id===selected?1000:0)+p.r*(.6+.4*p.depth)
  })).filter(p=>p.x+p.r>=0&&p.x-p.r<=w&&p.y+p.r>=0&&p.y-p.r<=h);
  visible.sort((a,b)=>b.priority-a.priority);
  const used:Box[]=[{x:w-(globe?136:106),y:h-23,rx:globe?136:106,ry:25}];
  if(world&&!globe)used.push({x:22,y:h-22,rx:22,ry:22});
  if(tipLeft!==undefined)used.push({x:tipLeft,y:48,rx:110,ry:39});
  const names=new Set<string>();
  const labels=[];
  for(const p of visible){
    if(allowed&&!allowed.has(p.id))continue;
    const focus=p.id===lit||!tracing&&p.id===selected;
    const linked=adjacent.has(p.id);
    const post=world?-1-p.id:p.id;
    const topic=model.topics.get(post);
    if(!world&&!topic&&p.r/z>=16)continue;
    if(!focus&&(p.depth<.22||matches&&!matches.has(p.id)))continue;
    if(!focus&&!linked&&world&&(p.r<5.8||topic&&z<1.5&&topic.links[0][1]<520||labels.length>=w*h/(z>1.4?12200:20500)))continue;
    const title=world?topic?.name??model.groups[p.id].name:model.short(post);
    const name=world&&topic&&title.length>9?title.slice(0,8)+'…':title;
    if(world&&!focus&&z<1.5&&names.has(name))continue;
    const size=focus?14:w<540?11:world&&!topic&&p.r>13?13:world?12:11;
    const rx=Array.from(name).reduce((sum,c)=>sum+(c.charCodeAt(0)<128?.64:1)*size/2,4),ry=size*.7+1;
    const gap=p.r+(focus?9:linked?5:3);
    // Allow the text halo to graze a rim in tight spaces, never another label.
    const tolerance=focus?Infinity:world?(p.r>12?22:9):2;
    let best:Box|undefined,cost=Infinity;
    for(const [sx,sy] of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,-1],[-1,1],[1,-1]]){
      const offset=sx&&sy?gap*.72:gap;
      const cx=p.x+sx*(offset+rx),cy=p.y+sy*(offset+ry);
      if(cx<rx+2||cx>w-rx-2||cy<ry+2||cy>h-ry-2||
        used.some(b=>Math.abs(cx-b.x)<rx+b.rx+4&&Math.abs(cy-b.y)<ry+b.ry+3))continue;
      let penalty=0;
      for(const q of visible){
        if(p===q||!allowed&&tracing&&linked&&!adjacent.has(q.id)&&q.id!==lit)continue;
        const dx=Math.max(0,Math.abs(q.x-cx)-rx),dy=Math.max(0,Math.abs(q.y-cy)-ry);
        if(dx*dx+dy*dy<(q.r+1)**2){
          if(allowed&&q.id<0){penalty=Infinity;break;}
          penalty+=(q.r+1-Math.hypot(dx,dy))**2;
          if(penalty>tolerance||penalty>=cost)break;
        }
      }
      if(penalty<cost){best={x:cx,y:cy,rx,ry};cost=penalty;}
      if(!cost)break;
    }
    if(!best||cost>tolerance)continue;
    used.push(best);names.add(name);
    labels.push({...best,id:p.id,name,size,focus,topic:!!topic,depth:p.depth});
  }
  return labels;
}
