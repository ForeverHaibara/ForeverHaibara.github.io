import Search from './engine.js';
import { request, type Manifest } from './data.ts';

export type Mode = 'fused' | 'blend' | 'chars' | 'visual';
export interface Post {
  tid:string; title:string; summary:string; ocr:string[]; book:string[];
  refs:[number,number][]; images:(number|null)[];
}
export type Probe = NonNullable<ReturnType<typeof Search.fingerprint>>;
export interface Hit { post:Post; score:number; clues:string[]; slot:number; visual:number }

export async function probe(file:File) {
  const img = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,96,96);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img,0,0,96,96);
    const rgba = ctx.getImageData(0,0,96,96).data;
    const gray = new Uint8Array(9216);
    for(let i=0;i<gray.length;i++)
      gray[i]=Math.round(.299*rgba[i*4]+.587*rgba[i*4+1]+.114*rgba[i*4+2]);
    return Search.fingerprint(gray,img.width,img.height,true);
  } finally { img.close(); }
}

async function patterns(m:Manifest) {
  const data=await request<([number,string]|null)[]>('patterns.json',m);
  return data.map(f=>f && ({ratio:f[0], bytes:Int8Array.from(atob(f[1]),c=>c.charCodeAt(0))}));
}

async function prepare() {
  const manifest=await request<Manifest>('manifest.json');
  const data=await request<{posts:Post[];rules:unknown}>('search.json',manifest);
  const {posts}=data;
  const steps=Search.build(data);
  let step=steps.next();
  while(!step.done){
    await new Promise(resolve=>setTimeout(resolve,0));
    step=steps.next();
  }
  const query=step.value;
  let photos:ReturnType<typeof patterns>|undefined;
  return {
    count:posts.length, manifest,
    async find(text:string, image:Probe|null, mode:Mode):Promise<Hit[]> {
      const result=query(text.split(/\n+/));
      const useImage=image && (mode==='visual'||mode==='fused');
      if(useImage) photos ??= patterns(manifest).catch(e=>{photos=undefined;throw e;});
      const match=useImage ? Search.imageQuery(await photos!,posts,[image],true) : null;
      const scores=mode==='visual' ? match!.visual : mode==='fused' ?
        (match ? Search.combine(result.blend,match.visual) : result.blend) : result[mode];
      return Search.top(scores,10,-1,mode==='visual'?0:.045).map((i:number)=>{
        const [chars,terms,local]=result.explain(i) as string[][];
        const visual=match && (mode==='visual'||match.visual[i]>=Search.imageGate) ? match.visual[i] : 0;
        const post=posts[i];
        return {post,score:scores[i],visual,
          clues:mode==='visual'?[]:mode==='chars'||!terms.length?chars:[...terms,...local.slice(0,2)],
          slot:visual ? post.images.indexOf(match!.index[i]) : post.images.findIndex(x=>x!==null)};
      });
    }
  };
}
let pending:ReturnType<typeof prepare>|undefined;
export function loadSearch(){
  return pending ??= prepare().catch(e=>{pending=undefined;throw e;});
}
