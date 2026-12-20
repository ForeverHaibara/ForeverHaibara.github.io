import type { Edge, Group, Model, Point } from './data.ts';

export interface ManualLayer {
  branches:{name:string;members:number[]}[];
  candidates:Point[];
  boundary:number[];
  weights:Record<number,number>;
  context:Edge[];
  rated:Point[];
}

export const CONCEPT=-1;
export const branchColor=(branch:number)=>branch<0?'var(--at-isolated)':`var(--at-zone-${branch%10})`;
export const branchOf=(data:ManualLayer,id:number)=>data.branches.findIndex(b=>b.members.includes(id));

export function role(g:Group,id:number){
  const i=g.members.indexOf(id);
  if(i>=0)return g.grades?.[i]?.replace(/^([34])$/,'$1 分')??'核心';
  const score=g.manual?.candidates.find(([n])=>n===id)?.[1];
  return score===undefined?'边界例':'推测 '+(score/1000).toFixed(2);
}

export function manualGraph(g:Group,data:ManualLayer,cut:number){
  const candidates=data.candidates.filter(([,v])=>v>=cut);
  const ids=[...g.members,...data.boundary,...candidates.map(([id])=>id),CONCEPT];
  const index=new Map(ids.map((id,i)=>[id,i]));
  const edges:Edge[]=[], kinds:('rated'|'context'|'bridge'|'weak')[]=[];
  const seen=new Set<string>(),bridges=new Set<string>();
  const branches=ids.map(id=>branchOf(data,id));
  const parent=ids.map((_,i)=>i);
  const root=(i:number)=>{while(parent[i]!==i)i=parent[i];return i;};
  function add(a:number,b:number,s:number,kind:typeof kinds[number]){
    const key=[Math.min(a,b),Math.max(a,b)].join('/');
    if(seen.has(key))return;
    seen.add(key);
    const x=branches[a],y=branches[b];
    const bridge=[Math.min(x,y),Math.max(x,y)].join('/');
    // Keep the strongest available bridge between subgroups and connect
    // disconnected components only when the exported ranking supports it.
    if(kind==='weak'&&(root(a)!==root(b)||(x!==y&&x>=0&&y>=0&&!bridges.has(bridge))))kind='bridge';
    bridges.add(bridge);
    parent[root(a)]=root(b);
    edges.push([a,b,s]);kinds.push(kind);
  }
  for(const [u,v] of data.rated){
    const a=index.get(u),b=index.get(v);
    if(a!==undefined&&b!==undefined)add(a,b,0,'rated');
  }
  for(const [u,v,s] of data.context){
    const a=index.get(u),b=index.get(v);
    if(a!==undefined&&b!==undefined)add(a,b,s,'context');
  }
  for(const [a,b,s] of [...g.lines].sort((a,b)=>b[2]-a[2]))add(a,b,s,'weak');
  return {ids,edges,kinds,branches,candidates};
}
export type ManualGraph=ReturnType<typeof manualGraph>;

// Only project candidate support to automatic groups without confirmed overlap.
export function projectedLinks(m:Model){
  const links:Edge[]=[];
  for(const i of m.manual){
    const data=m.groups[i].manual;
    if(!data)continue;
    const support=new Map<number,number>();
    const existing=new Set(m.ties.filter(([a,b])=>a===i||b===i).map(([a,b])=>a===i?b:a));
    for(const [n] of data.candidates){
      const j=m.membership.get(n);
      if(j===undefined||m.groups[j].card||existing.has(j))continue;
      support.set(j,(support.get(j)??0)+(data.weights[n]??0));
    }
    for(const [j,v] of [...support].filter(([,v])=>v>=450).sort((a,b)=>b[1]-a[1]).slice(0,3))
      links.push([i,j,v]);
  }
  return links;
}

export function manualLayout(g:Group,data:ManualLayer,ids:number[],w:number,h:number){
  const height=Math.max(100,h-50);
  const density=Math.min(1.35,Math.sqrt(w*height/ids.length)/69);
  const hub=Math.min(21,Math.max(12,17*density));
  const branches=data.branches;
  // Keep strongly connected branches side by side. Use the full layer so
  // changing the candidate cutoff never reorders the map.
  const affinity=branches.map(()=>branches.map(()=>0));
  const neighbors=new Map<number,Point[]>();
  function relate(a:number,b:number,s:number){
    const i=branchOf(data,a),j=branchOf(data,b);
    if(i===j)return;
    if(i>=0&&j>=0){
      affinity[i][j]+=s;
      affinity[j][i]+=s;
    }else{
      const id=i<0?a:b;
      if(!neighbors.has(id))neighbors.set(id,[]);
      neighbors.get(id)!.push([Math.max(i,j),s]);
    }
  }
  for(const [a,b,s] of data.context)relate(a,b,s);
  for(const [a,b] of data.rated)relate(a,b,1000);
  const order:number[]=[],remaining=branches.map((_,i)=>i);
  while(remaining.length){
    const last=order[order.length-1];
    if(last!==undefined)remaining.sort((a,b)=>affinity[last][b]-affinity[last][a]||a-b);
    order.push(remaining.shift()!);
  }
  const total=branches.reduce((sum,b)=>sum+Math.sqrt(b.members.length),0);
  let angle=-Math.PI*.8;
  const anchors:number[]=[];
  for(const i of order){
    const b=branches[i];
    const span=2*Math.PI*Math.sqrt(b.members.length)/total;
    angle+=span;
    anchors[i]=angle-span/2;
  }
  let loose=0;
  const seed=ids.map(id=>{
    if(id===CONCEPT)return {id,x:0,y:0,r:hub};
    const branch=branchOf(data,id),core=g.members.includes(id);
    const r=Math.max(4,(5.2+(data.weights[id]??500)*.011)*density);
    if(branch<0){
      let x=0,y=0;
      for(const [i,s] of neighbors.get(id)??[]){
        x+=s*Math.cos(anchors[i]);y+=s*Math.sin(anchors[i]);
      }
      const a=x||y?Math.atan2(y,x)+.12*Math.sin(id):loose++*2.39996;
      const d=core?.19:.455;
      return {id,x:w*d*Math.cos(a),y:height*d*Math.sin(a),r};
    }
    const members=branches[branch].members,i=members.indexOf(id);
    const a=anchors[branch],t=i*2.39996+a;
    const d=(core?.105:.16)*Math.sqrt((i+.5)/members.length);
    return {id,x:w*(.317*Math.cos(a)+d*Math.cos(t)),y:height*(.316*Math.sin(a)+d*Math.sin(t)),r};
  });
  const points=seed.map(p=>({...p}));
  const gap=Math.min(24,Math.max(5,17*density));
  const last=points.length-1;
  for(let k=0;k<90;k++){
    for(let i=0;i<last;i++){
      const p=points[i],pull=Math.max(0,1-k/55)*.09;
      p.x+=(seed[i].x-p.x)*pull;p.y+=(seed[i].y-p.y)*pull;
      for(let j=i+1;j<=last;j++){
        const q=points[j],dx=p.x-q.x||.01,dy=p.y-q.y||.01;
        const min=p.r+q.r+gap+(j===last?6:0);
        if(Math.abs(dx)>min||Math.abs(dy)>min)continue;
        const d=Math.hypot(dx,dy);
        if(d>=min)continue;
        const f=(min/d-1)*(j===last?1:.5);
        p.x+=dx*f;p.y+=dy*f;
        if(j!==last){q.x-=dx*f;q.y-=dy*f;}
      }
      const x=w/2-p.r-10,y=height/2-p.r-10;
      p.x=Math.max(-x,Math.min(x,p.x));p.y=Math.max(-y,Math.min(y,p.y));
    }
  }
  return points.map(p=>({...p,y:p.y-25}));
}
