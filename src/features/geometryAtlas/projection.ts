import type { Point } from './data.ts';

type Node = {id:number; x:number; y:number; r:number};
export type ScreenNode = Node & {depth:number};
type Vector = [number,number,number];

export function fade(t:number) {
  const u=Math.max(0,Math.min(1,t));
  return u*u*(3-2*u);
}

// Map the rectangle into a disk, then invert the equal-area azimuthal projection.
export function sphereLayout(nodes:Node[],w:number,h:number,radius:number,world:boolean) {
  const density=Math.min(1.3,Math.sqrt((world?270:55)/nodes.length));
  const gap=(world?.147:.23)*density;
  const result=nodes.map(p=>{
    const a=p.x*2/w,b=p.y*2/h;
    const u=a*Math.sqrt(1-b*b/2),v=b*Math.sqrt(1-a*a/2);
    const d=u*u+v*v, k=2*Math.sqrt(Math.max(0,1-d));
    const xyz:Vector=[u*k,v*k,1-2*d];
    return {id:p.id,xyz,r:p.r*Math.min(1.25,2.55*radius/Math.sqrt(w*h))};
  });
  // Separate close pairs in 3D. Renormalize after each pass to stay on the sphere.
  for(let pass=0;pass<48;pass++){
    for(let i=0;i<result.length;i++){
      const a=result[i],p=a.xyz;
      for(let j=0;j<i;j++){
        const b=result[j],q=b.xyz;
        const dx=p[0]-q[0],dy=p[1]-q[1],dz=p[2]-q[2];
        const d2=dx*dx+dy*dy+dz*dz,min=(a.r+b.r)/radius+gap;
        if(d2>=min*min)continue;
        if(d2<1e-12){p[i%3]+=.001;continue;}
        const k=.48*(min/Math.sqrt(d2)-1);
        p[0]+=dx*k;p[1]+=dy*k;p[2]+=dz*k;
        q[0]-=dx*k;q[1]-=dy*k;q[2]-=dz*k;
      }
    }
    for(const {xyz:p} of result){
      const len=Math.hypot(...p);
      p[0]/=len;p[1]/=len;p[2]/=len;
    }
  }
  return result;
}

export function projection([yaw,pitch]:Point,radius:number){
  const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
  return ([u,v,q]:Vector)=>{
    const f=q*c-u*s;
    return {x:radius*(u*c+q*s),y:radius*(v*a-f*b),depth:f*a+v*b};
  };
}

export function grid(project:ReturnType<typeof projection>){
  let path='';
  function trace(lat:number,lon:number,dl:number,dm:number,count:number){
    let visible=false;
    for(let i=0;i<=count;i++,lat+=dl,lon+=dm){
      const {x,y,depth}=project([Math.cos(lat)*Math.sin(lon),Math.sin(lat),Math.cos(lat)*Math.cos(lon)]);
      if(depth>=0)path+=(visible?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);
      visible=depth>=0;
    }
  }
  const step=Math.PI/48;
  for(let j=-2;j<=2;j++)trace(j*Math.PI/6,0,0,step,96);
  for(let j=0;j<12;j++)trace(-Math.PI/2,j*Math.PI/6,step,0,48);
  return path;
}

export function arc(p:ScreenNode,q:ScreenNode,radius:number,bend:number){
  const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
  const gap=d-p.r-q.r;
  if(gap<.3)return '';
  const mx=(p.x+q.x)/2,my=(p.y+q.y)/2;
  // Approximate the projected great-circle midpoint, bounding lift for antipodal pairs.
  const length=radius?Math.hypot(mx/radius,my/radius,(p.depth+q.depth)/2):1;
  const lift=radius?Math.min(1.6,2/Math.max(.01,length)-2):0;
  const k=radius?bend*.32:bend*Math.min(1,325/d);
  const x=mx*(1+lift)+dy*k,y=my*(1+lift)-dx*k;
  const end=(n:ScreenNode,pad:number)=>{
    const t=Math.min(.95,(n.r+Math.min(pad,gap*.25))/(Math.hypot(x-n.x,y-n.y)||1));
    return (n.x+(x-n.x)*t)+' '+(n.y+(y-n.y)*t);
  };
  return 'M'+end(p,1.5)+' Q'+x+' '+y+' '+end(q,2.5);
}
