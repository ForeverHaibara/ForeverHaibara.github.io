import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadSearch, probe, type Hit, type Mode, type Probe } from './problemSearch.ts';
import { request, type Detail, type Manifest } from './data.ts';
import { imageSources, isMirror, isPlaceholder, unpackPhoto } from './imageSources.ts';
import './problemSearch.css';

const modes = {fused:'Best match',blend:'Text & geometry',chars:'Literal text',visual:'Image only'};
const example='如图，△ABC中，I1为旁心，以DE为直径的M交ABC于PQ，FH⊥ED，求证：MH平分∠PHQ．';

function Preview({tid,slot,manifest}:{tid:string;slot:number;manifest:Manifest}) {
  const [src,setSrc]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    let blob='';
    async function load(){
      const bucket=String(Number(tid)%manifest.buckets).padStart(2,'0');
      const rows=await request<Record<string,Detail>>('part-'+bucket+'.json',manifest);
      const item=rows[tid].media[slot];
      if(!item)return;
      const urls=imageSources(item);
      for(const url of [...urls.filter(isMirror),...urls.filter(x=>!isMirror(x))]){
        if(controller.signal.aborted)return;
        try{
          let path=url;
          if(isMirror(url)){
            const res=await fetch(url,{signal:controller.signal,referrerPolicy:'no-referrer'});
            if(!res.ok)continue;
            const photo=unpackPhoto(await res.arrayBuffer());
            if(controller.signal.aborted)return;
            path=blob=URL.createObjectURL(photo);
          }
          const img=new Image();
          img.referrerPolicy='no-referrer';
          img.src=path;
          await img.decode();
          if(isPlaceholder(url,img.naturalWidth,img.naturalHeight))continue;
          if(!controller.signal.aborted)setSrc(path);
          return;
        } catch { /* Try the next public source. */ }
      }
    }
    load().catch(()=>{});
    return ()=>{controller.abort();if(blob)URL.revokeObjectURL(blob);};
  },[tid,slot,manifest]);
  return src?<a className="ps-photo" href={src} target="_blank" rel="noreferrer">
    <img src={src} alt="Open diagram" referrerPolicy="no-referrer"/></a>:null;
}

function Result({hit,rank,manifest}:{hit:Hit;rank:number;manifest:Manifest}) {
  const {post:p,score,clues,visual,slot}=hit;
  return <article>
    <div className="ps-copy">
      <div className="ps-row"><span className="ps-rank">{String(rank).padStart(2,'0')}</span>
        <h3>{/^\d+$/.test(p.title)?'Problem '+p.title:p.title || p.tid}</h3><small>Score {score.toFixed(3)}</small></div>
      {p.book.map((line,i)=><div key={i} className="ps-book">
        <small>《平几晚宴》 #{p.refs[i][0]} · p. {p.refs[i][1]}</small><p>{line}</p></div>)}
      {p.summary && p.summary!==p.title && <p>{p.summary}</p>}
      {!!p.ocr.length && <details open={!p.book.length&&!p.summary}>
        <summary>Image transcript</summary>{p.ocr.map((line,i)=><p key={i}>{line}</p>)}</details>}
      <div className="ps-row ps-tags">{visual>0&&<span>Image {visual.toFixed(3)}</span>}
        {clues.map(c=><span key={c}>{c}</span>)}</div>
      <div className="ps-row ps-links">
        <a href={'https://tieba.baidu.com/p/'+p.tid} target="_blank" rel="noreferrer">Original post ↗</a>
        <Link to={'/geometry/atlas?view=near&tid='+p.tid} target="_blank" rel="noreferrer">Neighbors ↗</Link>
      </div>
    </div>
    {slot>=0&&<Preview key={slot} tid={p.tid} slot={slot} manifest={manifest}/>}
  </article>;
}

export default function ProblemSearch(){
  const [model,setModel]=useState<Awaited<ReturnType<typeof loadSearch>>>();
  const [text,setText]=useState('');
  const [mode,setMode]=useState<Mode>('fused');
  const [image,setImage]=useState<{url:string;value:Probe}>();
  const [hits,setHits]=useState<Hit[]>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const revision=useRef(0);
  const upload=useRef(0);
  useEffect(()=>{ loadSearch().then(setModel).catch(()=>setError('Could not load the index. Reload to try again.')); },[]);
  useEffect(()=>()=>{if(image)URL.revokeObjectURL(image.url);},[image]);
  function reset(){
    revision.current++;
    setHits(undefined);setError('');setBusy(false);
  }
  async function attach(file?:File){
    const id=++upload.current;
    reset();setImage(undefined);
    if(!file)return;
    try{
      const value=await probe(file);
      if(!value)throw Error();
      if(id===upload.current){reset();setImage({url:URL.createObjectURL(file),value});}
    }catch{if(id===upload.current)setError('Choose a readable image with visible lines or text.');}
  }
  useEffect(()=>{
    function paste(e:ClipboardEvent){
      const file=Array.from(e.clipboardData?.files??[]).find(f=>f.type.startsWith('image/'));
      if(file){e.preventDefault();void attach(file);}
    }
    window.addEventListener('paste',paste);
    return ()=>{window.removeEventListener('paste',paste);upload.current++;};
  },[]);
  async function run(next:Mode){
    reset();
    if(!model)return;
    if(next==='visual'&&!image)return setError('Add an image to compare diagrams.');
    if((next==='blend'||next==='chars'||!image)&&!text.trim())return setError('Enter a statement or choose an image search mode.');
    const id=revision.current;
    setBusy(true);
    try{
      const rows=await model.find(text,image?.value??null,next);
      if(id===revision.current)setHits(rows);
    }catch{if(id===revision.current)setError('Search data unavailable. Please reload and try again.');}
    finally{if(id===revision.current)setBusy(false);}
  }
  return <div className="ps">
    <section>
      <div className="ps-row ps-top"><h1>Find similar problems</h1>
        <small>{model?model.count.toLocaleString('en-US')+' posts':'Preparing index…'}</small></div>
      <p>Paste a Chinese problem statement, add a diagram, or use both. Your input stays in this browser.</p>
      <div className="ps-fields">
        <textarea aria-label="Problem statement" placeholder="Enter a statement or key conditions…" value={text}
          maxLength={8000} onChange={e=>{reset();setText(e.target.value);}}
          onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))void run(mode);}}/>
        <div className="ps-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void attach(e.dataTransfer.files[0]);}}>
          <label>
            {image?<img src={image.url} alt="Query preview"/>:<svg width="76" height="58" viewBox="0 0 76 58" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <circle cx="38" cy="29" r="25"/><path d="M15 39L44 5L60 41Z M44 5L43 40 M15 39L57 13"/>
              <circle cx="43" cy="22" r="3" fill="currentColor"/></svg>}
            {image?'Replace image':'Choose, drop or paste an image'}
            <input type="file" accept="image/*" onChange={e=>{void attach(e.target.files?.[0]);e.target.value='';}}/>
          </label>
          {image&&<button onClick={()=>void attach()}>Remove</button>}
        </div>
      </div>
      <div className="ps-row ps-controls">
        <button onClick={()=>{void attach();setText(example);setMode('fused');}}>Try an example</button>
        <button onClick={()=>{void attach();setText('');setMode('fused');}}>Clear</button>
        <select aria-label="Ranking" value={mode} onChange={e=>{
          const next=e.target.value as Mode;setMode(next);if(hits)void run(next);else reset();
        }}>{Object.entries(modes).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
        <button className="ps-go" disabled={!model||busy} onClick={()=>void run(mode)}>{busy?'Searching…':'Search'}</button>
      </div>
      <small>Best match uses text and close visual matches. Image search compares layouts without reading text. Scores indicate rank, not probability.</small>
    </section>
    <div role="status">{error || (hits && (hits.length ? hits.length+' top matches' :
      'No close matches. Add a distinctive condition or try Image only for looser visual matches.'))}</div>
    {model&&hits?.map((hit,i)=><Result key={hit.post.tid} hit={hit} rank={i+1} manifest={model.manifest}/>)}
    <footer>Statements from 《平几晚宴》 are used with the author’s permission. Check formulas against the original post.</footer>
  </div>;
}
