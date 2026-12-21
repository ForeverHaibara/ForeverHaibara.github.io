import { branchColor, branchOf, manualGraph, projectedLinks, role } from './manual.ts';
import { createPortal } from 'react-dom';
import { useLayoutEffect } from 'react';
import { type Edge } from './data.ts';
import { type Tone, tones } from './layers.ts';
import { ClusterStats, Legend, PostStats } from './Insights.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { type Detail, type Kind, type Model, loadAtlas, neighbors, readPost, readOcr } from './data.ts';
import { MapView } from './Map.tsx';
import { imageSources, isMirror, isPlaceholder, unpackPhoto } from './imageSources.ts';
import './atlas.css';

function useResource<T>(load:()=>Promise<T>,key:string):{value?:T;error?:string} {
  const [result,set]=useState<{key:string;value?:T;error?:string}>();
  useEffect(()=>{
    let live=true;
    load().then(value=>{if(live)set({key,value});}, e=>{
      if(live)set({key,error:e instanceof Error?e.message:'加载失败'});
    });
    return ()=>{live=false;};
  },[key]);
  return result?.key===key?result:{};
}

function Document({model,n,detail}:{model:Model;n:number;detail?:Detail}) {
  const [tid,,title,keys]=model.catalog[n];
  const {value:post,error}=useResource(async()=>{
    const data=await readPost(tid);
    if(!data)throw Error('未收录');
    return data;
  },tid);
  const {value:ocr}=useResource(()=>post?.images.length ? readOcr(post.images) : Promise.resolve([]),
    tid+String(!!post));
  const lightbox=useRef<HTMLDialogElement>(null);
  const backdropPress=useRef<{x:number;y:number;pointerId:number}|null>(null);
  const [zoomed,showImage]=useState(false);
  const [image,setImage]=useState(0);
  const [failed,setFailed]=useState(new Set<string>());
  const [expanded,setExpanded]=useState(false);
  const media=detail?.media[image];
  const sources=media ? imageSources(media) : [];
  const [loaded,setLoaded]=useState('');
  const candidates=sources.filter(src=>!failed.has(src));
  const url=candidates.includes(loaded) ? loaded : candidates[0];
  const mirror=candidates.find(isMirror);
  const [backup,setBackup]=useState<string>();
  // Keep the timer running across placeholder responses from different Baidu hosts.
  const pendingMirror=loaded!==url && url!==mirror ? mirror : undefined;
  useEffect(()=>{
    setBackup(undefined);
    if(!pendingMirror)return;
    const timer=window.setTimeout(()=>setBackup(pendingMirror),1000);
    return ()=>window.clearTimeout(timer);
  },[pendingMirror]);
  const activeMirror=mirror && (url===mirror || backup===pendingMirror && pendingMirror) ? mirror : undefined;
  const [decoded,setDecoded]=useState<{source:string;objectUrl:string}>();
  useEffect(()=>{
    if(!activeMirror)return;
    const controller=new AbortController();
    let objectUrl:string|undefined;
    let live=true;
    const fail=()=>{
      if(live)setFailed(prev=>new Set(prev).add(activeMirror));
    };
    const timer=window.setTimeout(()=>{controller.abort();fail();},12000);
    async function download(source:string){
      const response=await fetch(source,{signal:controller.signal,referrerPolicy:'no-referrer'});
      if(!response.ok)throw Error('Photo unavailable');
      const blob=unpackPhoto(await response.arrayBuffer());
      if(!live)return;
      objectUrl=URL.createObjectURL(blob);
      const img=new Image();
      img.src=objectUrl;
      await img.decode();
      if(!live)return;
      window.clearTimeout(timer);
      setDecoded({source,objectUrl});
      setLoaded(source);
    }
    download(activeMirror).catch(fail);
    return ()=>{
      live=false;
      controller.abort();
      window.clearTimeout(timer);
      if(objectUrl)URL.revokeObjectURL(objectUrl);
      setDecoded(undefined);
      setLoaded(prev=>prev===activeMirror?'':prev);
    };
  },[activeMirror]);
  const displayUrl=url && isMirror(url) ? (decoded?.source===url ? decoded.objectUrl : undefined) : url;
  useEffect(()=>{
    if(!url || isMirror(url) || loaded===url)return;
    const timer=window.setTimeout(()=>setFailed(prev=>new Set(prev).add(url)),6000);
    return ()=>window.clearTimeout(timer);
  },[url,loaded]);
  const text=post?.text.trim()===post?.title.trim()?'':post?.text.trim();
  const recognition=ocr?.[image]?.trim();
  const useText=!text || text.length<12 || !url;
  const changePhoto=(step:number)=>{
    const total=detail?.media.length??1;
    setImage(i=>(i+step+total)%total);
  };
  return <>
    <div className="at-heading">
      <h2>{post?.title || title}</h2>
      <a href={'https://tieba.baidu.com/p/'+tid} target="_blank" rel="noreferrer">贴吧原帖 ↗</a>
    </div>
    <div className="at-meta">{post ? (post.author || '作者未记录')+' · '+post.createTime :
      error ? '原帖资料暂不可用' : '正在读取原帖资料…'}</div>
    {text && <p className="at-summary">{text}</p>}
    {detail?.book?.map(([serial,page,statement])=>
      <p className="at-summary" key={serial}><b>《平几晚宴》第{serial}题 · 第{page}页</b> {statement}</p>)}
    {recognition && useText && <p className="at-summary"><b>图片识别</b> {recognition}</p>}
    {detail && detail.media.length>0 && <div className="at-photo">
      {url&&loaded!==url&&<a className="at-missing" target="_blank" rel="noreferrer"
        href={'https://tieba.baidu.com/p/'+tid}>正在加载配图 · 去原帖看图 ↗</a>}
      {url ? <button className="at-view-photo" aria-label="查看大图" disabled={loaded!==url}
        onClick={()=>{showImage(true);lightbox.current?.showModal();}}>
        {displayUrl && <img key={displayUrl} hidden={loaded!==url} alt={title+' · 配图 '+(image+1)} referrerPolicy="no-referrer" src={displayUrl}
          onLoad={({currentTarget:img})=>{
            if(isPlaceholder(url,img.naturalWidth,img.naturalHeight))setFailed(prev=>new Set(prev).add(url));
            else setLoaded(url);
          }} onError={()=>setFailed(prev=>new Set(prev).add(url))}/>}
      </button> : <div className="at-missing"><a target="_blank" rel="noreferrer"
        href={'https://tieba.baidu.com/p/'+tid}>图片暂不可用，去原帖看图 ↗</a>
        {media&&<button onClick={()=>setFailed(prev=>{
          const next=new Set(prev);
          sources.forEach(src=>next.delete(src));
          return next;
        })}>重试</button>}</div>}
      <dialog className="at-gallery" ref={lightbox} onClose={()=>showImage(false)}
        onPointerDown={e=>{
          if(backdropPress.current || !e.isPrimary){backdropPress.current=null;return;}
          const rect=e.currentTarget.getBoundingClientRect();
          if(e.target===e.currentTarget && (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom))
            backdropPress.current={x:e.clientX,y:e.clientY,pointerId:e.pointerId};
        }}
        onPointerMove={e=>{
          const press=backdropPress.current;
          if(press && (press.pointerId!==e.pointerId || Math.hypot(e.clientX-press.x,e.clientY-press.y)>8))backdropPress.current=null;
        }}
        onPointerCancel={()=>{backdropPress.current=null;}}
        onClick={e=>{
          const press=backdropPress.current;
          backdropPress.current=null;
          const rect=e.currentTarget.getBoundingClientRect();
          if(press && e.target===e.currentTarget && Math.hypot(e.clientX-press.x,e.clientY-press.y)<=8 &&
            (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom))e.currentTarget.close();
        }}
        onKeyDown={e=>{if(e.key==='ArrowLeft')changePhoto(-1);if(e.key==='ArrowRight')changePhoto(1);}}>
        {zoomed&&<>
          <div className="at-row"><b>{title}</b>
            {detail.media.length>1&&<><button onClick={()=>changePhoto(-1)}>上一张</button>
              {image+1} / {detail.media.length}<button onClick={()=>changePhoto(1)}>下一张</button></>}
            <button onClick={()=>lightbox.current?.close()}>关闭大图</button>
          </div>
          {url&&displayUrl&&loaded===url?<a href={displayUrl} target="_blank" rel="noreferrer">
            <img alt={title} referrerPolicy="no-referrer" src={displayUrl}/></a>:
            <p>{url?'正在加载…':'图片暂不可用'}</p>}
          {recognition&&<p className="at-summary">图片识别　{recognition}</p>}
        </>}
      </dialog>
      {detail.media.length>1 && <div className="at-row">{detail.media.map((_,i)=>
        <button key={i} aria-pressed={image===i} onClick={()=>setImage(i)}>图 {i+1}</button>)}</div>}
    </div>}
    {recognition && !useText && <details><summary>图片识别文字</summary><p className="at-summary">{recognition}</p></details>}
    {keys.length>0 && <div className="at-tags">
      {keys.slice(0,expanded?undefined:6).map(k=><span key={k}>{model.terms[k]}</span>)}
      {!expanded && keys.length>6 && <button onClick={()=>setExpanded(true)}>+{keys.length-6}</button>}
    </div>}
  </>;
}

function Search({model,onSelect,onGroup}:{model:Model;onSelect:(n:number)=>void;onGroup:(g:number)=>void}) {
  const [topics,setTopics]=useState(false);
  const [query,setQuery]=useState('');
  const [open,setOpen]=useState(false);
  const [limit,setLimit]=useState(40);
  const result=useMemo(()=>query.trim()?model.search(query):[],[model,query]);
  const groups=model.groups.map((g,i)=>({g,i})).filter(({g})=>g.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>b.g.members.length-a.g.members.length);
  const hits=topics?[...model.topics.values()].filter(t=>!query.trim()||result.includes(t.id)||t.name.toLowerCase().includes(query.trim().toLowerCase())).map(t=>t.id):result;
  const select=(n:number)=>{setOpen(false);setTopics(false);onSelect(n);};
  return <div className="at-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
    <input aria-label="找题" value={query} placeholder="题号、标题、术语或帖子 ID" onFocus={()=>setOpen(true)}
      onClick={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true);setLimit(40);}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing) return;
        if(e.key==='Escape')setOpen(false);
        if(e.key==='Enter'&&hits.length===1)select(hits[0]);
      }}/>
    {query && <button aria-label="清空搜索" onClick={()=>{setQuery('');setOpen(true);}}>×</button>}
    {open && <div className="at-results">
      {model.hasLayers&&<div className="at-row"><button aria-pressed={!topics} onClick={()=>setTopics(false)}>全部</button>
        <button aria-pressed={topics} onClick={()=>setTopics(true)}>专题帖 · {model.topics.size}</button></div>}
      {!topics&&!query.trim() && <div className="at-row">{['Hagge','3903','垂心 中点','X(74)'].map(q=>
        <button key={q} onClick={()=>setQuery(q)}>{q}</button>)}</div>}
      {!topics&&groups.slice(0,query?4:limit).map(({g,i})=><button key={i} onClick={()=>{setOpen(false);onGroup(i);}}>
        {g.name}<small>{g.card?'人工簇':'题簇'} · {g.members.length} 帖</small></button>)}
      {(topics||query.trim()) && <small>{hits.length} 个帖子</small>}
      {hits.slice(0,limit).map(n=><button key={n} onClick={()=>select(n)}>
        {model.topics.get(n)?.name??model.catalog[n][2]}<small>tid {model.catalog[n][0]}</small></button>)}
      {(query||topics?hits:groups).length>limit && <button onClick={()=>setLimit(limit+80)}>显示更多</button>}
    </div>}
  </div>;
}

function Explorer({model:m}:{model:Model}) {
  const [params,setParams]=useSearchParams();
  const navigate=useNavigate(), location=useLocation();
  const [wide,setWide]=useState(false);
  const [sheet,setSheet]=useState(false);
  const [dark,setDark]=useState(()=>{try{return localStorage.getItem('atlas.theme')==='dark';}catch{return false;}});
  const [retry,setRetry]=useState(0);
  const [pin,setPin]=useState<number>();
  const [words,setWords]=useState<string[]>([]);
  const [copied,setCopied]=useState(false);
  const panel=useRef<HTMLElement>(null);
  const scroll=useRef({y:0,height:0});
  const [pairOpen,setPairOpen]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const slot=useRef<HTMLDivElement>(null);
  const [host]=useState(()=>document.createElement('div'));
  const toneKey=params.get('tone')??'base';
  const tone:Tone=Object.prototype.hasOwnProperty.call(tones,toneKey)?toneKey as Tone:'base';
  const marked=params.get('labels')!=='off', hubs=params.get('topics')!=='off';
  const threshold=Number(params.get('cut')??150);
  const fallback=m.groups.find(g=>g.name==='费尔巴哈')?.members[0]??m.groups[0].members[0];
  const requested=params.get('tid'), anchor=requested?m.index.get(requested):undefined;
  const center=anchor??fallback;
  const card=m.manual.find(i=>m.groups[i].card===params.get('card')&&m.groups[i].members.includes(center));
  const group=card??m.membership.get(center);
  const g=m.groups[group??0],stats=m.layers.groups[group??0];
  const kind:Kind=anchor===undefined?'world':params.get('view')==='near'||group===undefined?'near':
    params.get('view')==='group'?'group':'world';
  const world=kind==='world',near=kind==='near';
  const globe=!near&&params.get('surface')==='sphere',references=world&&params.get('links')==='refs';
  const mode=params.get('mode')==='geo'?'geo':params.get('mode')==='mix'||!m.manual.length?'mix':'guided';
  const size=Number(params.get('n')),count=[8,12,18,24].includes(size)?size:12;
  const tid=(n:number)=>m.catalog[n][0];
  const centerData=useResource(()=>m.detail(tid(center)),tid(center)+'/'+retry);
  const detail=centerData.value;
  const local=useMemo(()=>detail?neighbors(detail,mode,count,marked):null,[detail,mode,count,marked]);
  const focus=m.index.get(params.get('focus')??'');
  const selected=focus!==undefined&&(!world||hubs&&m.topics.has(focus))?focus:center;
  const topic=world&&g.card&&focus===undefined?undefined:m.topics.get(selected);
  const other=pin??m.index.get(params.get('other')??'')??center;
  const compared=other!==selected&&(!world||pin!==undefined);
  const current=useResource(()=>m.detail(tid(selected)),tid(selected)+'/'+retry);
  const related=new Map(detail?.related);
  const activeGroup=m.membership.get(selected);
  const scene=world?'world':near?'post'+center:'cluster'+group;
  const shared=compared?m.catalog[selected][3].filter(k=>m.catalog[other][3].includes(k)):[];
  const manual=!world&&!near?g.manual:undefined;
  const cutoff=Math.min(1000,Math.max(420,Number(params.get('guess'))||420));
  const expanded=params.get('weak')==='on';
  const requestedBranch=Number(params.get('branch')??-1);
  const view=useMemo(()=>manual?manualGraph(g,manual,cutoff):undefined,[manual,g,cutoff]);
  const projections=useMemo(()=>projectedLinks(m),[m]);
  const {ids,edges}=useMemo(()=>{
    if(view)return view;
    if(near)return {ids:[center,...(local?.ids??[])],edges:local?.edges??[]};
    if(world){
      const ids=m.groups.map((_,i)=>i);
      const edges:Edge[]=references?m.layers.refs.map(([a,b,pairs])=>[a,b,pairs.length]):[...m.ties,...projections];
      if(hubs)for(const t of m.layers.topics){
        if(!t.links.length)continue;
        const i=ids.push(-1-t.id)-1;
        for(const [j,strength] of t.links)edges.push([i,j,strength]);
      }
      return {ids,edges};
    }
    const ids=[...g.members],edges=[...g.lines];
    for(const [id,v,links] of stats.more){
      if(v<threshold&&id!==focus)continue;
      const i=ids.push(id)-1;
      for(const target of links) {
        const j=g.members.indexOf(target);
        if(j>=0)edges.push([i,j,0]);
      }
    }
    if(hubs)for(const [id,v] of stats.topics.slice(0,8))if(v>=threshold||id===focus){
      const i=ids.push(id)-1;
      for(const [member,strength] of m.topics.get(id)?.items??[]){
        const j=g.members.indexOf(member);
        if(j>=0)edges.push([i,j,strength]);
      }
    }
    return {ids,edges};
  },[m,world,near,center,g,local,hubs,references,stats,threshold,focus,view,projections]);
  const counts=manual?.branches.map(b=>b.members.filter(n=>ids.includes(n)).length);
  const branch=counts?.[requestedBranch]?requestedBranch:-1;
  const visiblePosts=view?ids.filter((id,i)=>id>=0&&(branch<0||view.branches[i]===branch)):g.members;
  const matches=words.length&&!near?new Set(visiblePosts.filter(n=>words.every(k=>m.catalog[n][3].some(i=>m.terms[i]===k)))):undefined;
  const error=centerData.error||current.error;
  const list=matches?[...matches]:world?g.members.slice(0,8):near?ids.slice(1):visiblePosts;

  // Keep the same mounted tree, but escape GeometryLayout's transformed ancestor when expanded.
  useLayoutEffect(()=>{
    const dock=slot.current!;
    if(wide)dock.style.minHeight=scroll.current.height+'px';
    const focus=document.activeElement;
    (wide?document.body:dock).appendChild(host);
    if(!wide){
      dock.style.minHeight='';
      if(scroll.current.height)window.scrollTo({top:scroll.current.y,behavior:'instant'});
      scroll.current.height=0;
    }
    if(focus instanceof HTMLElement&&host.contains(focus))focus.focus({preventScroll:true});
  },[host,wide]);
  useLayoutEffect(()=>()=>host.remove(),[host]);
  useEffect(()=>{
    if(!wide)return;
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!host.querySelector('dialog[open]'))setWide(false);};
    window.addEventListener('keydown',close);
    return ()=>window.removeEventListener('keydown',close);
  },[wide]);
  useEffect(()=>{try{localStorage.setItem('atlas.theme',dark?'dark':'light');}catch{/* session only */}},[dark]);
  useEffect(()=>{setWords([]);setSheet(false);},[scene]);
  useEffect(()=>{if(panel.current)panel.current.scrollTop=0;},[selected,scene,other]);
  const to=(view:Kind,n:number,target?:number)=>{
    const context=target===undefined?g:m.groups[target];
    const p=new URLSearchParams(params);
    p.delete('branch');
    if(context.card&&context.members.includes(n))p.set('card',context.card);
    else p.delete('card');
    p.set('view',view);p.set('tid',tid(n));p.delete('focus');p.delete('other');
    setParams(p,{state:{atlas:true}});
  };
  const preview=(n:number,b=center)=>{
    if(world&&!m.topics.has(n)){to('group',n);return;}
    const p=new URLSearchParams(params);
    if(manual&&branch>=0&&!manual.branches[branch].members.includes(n))p.delete('branch');
    p.set('focus',tid(n));p.set('other',tid(b));
    setParams(p,{replace:true,state:location.state});
    if(window.matchMedia('(max-width:820px)').matches)setSheet(true);
  };
  const jump=(selector:string)=>{
    const node=panel.current?.querySelector<HTMLElement>(selector);
    if(!node)return;
    setSheet(true);
    requestAnimationFrame(()=>panel.current?.scrollTo({top:node.offsetTop-40,behavior:'smooth'}));
  };
  const layer=(key:string,value:string)=>{
    const p=new URLSearchParams(params);
    p.set(key,value);
    if(key==='guess'&&manual){
      const hidden=(n:number)=>manual.candidates.some(([id,v])=>id===n&&v<Number(value));
      if(hidden(selected)||hidden(other)){p.delete('focus');p.delete('other');}
      if(pin!==undefined&&hidden(pin))setPin(undefined);
      if(manual.branches[branch]?.members.every(hidden))p.delete('branch');
    }
    if(['mode','n','labels'].includes(key)||(key==='topics'&&value==='off'&&topic)){p.delete('focus');p.delete('other');}
    setParams(p,{replace:true,state:location.state});
  };
  const choose=(id:number)=>{
    if((!world&&ids.includes(id))||(world&&hubs&&m.topics.get(id)?.links.length)){preview(id);return;}
    to(m.membership.has(id)?'group':'near',id);
  };
  const openGroup=(i:number)=>to('group',m.groups[i].members[0],i);
  const share=async()=>{
    try{
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);window.setTimeout(()=>setCopied(false),1500);
    }catch{window.prompt('复制链接',window.location.href);}
  };
  return <div className="at-slot" ref={slot}>{createPortal(
    <section className={'at-root'+(wide?' at-wide':'')+(dark?' at-dark':'')+(sheet?' at-sheet-open':'')} lang="zh-CN">
    <header className="at-head">
      <div className="at-brand"><svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="15" stroke="#239896" strokeWidth="1.5"/>
        <path d="M4 24L14 3.5 32 24ZM4 24L27 6M14 3.5L18 33" stroke="#166697" strokeWidth="1.7"/>
        <circle cx="14" cy="3.5" r="3" fill="#147e92"/><circle cx="32" cy="24" r="3" fill="#147e92"/>
      </svg><h1>纯几何吧题图</h1></div>
      <Search model={m} onSelect={choose} onGroup={openGroup}/>
      <div className="at-row">
        <button aria-pressed={!near} onClick={()=>to('world',group===undefined?fallback:g.members[0])}>全局</button>
        <button aria-pressed={near} onClick={()=>to('near',selected)}>单题近邻</button>
      </div>
      <div className="at-row">
        <button aria-label="深色主题" title="切换明暗" aria-pressed={dark} onClick={()=>setDark(!dark)}>{dark?'☀':'☾'}</button>
        <button onClick={share}>{copied?'已复制':'分享'}</button>
        <button onClick={()=>{
          if(!wide)scroll.current={y:window.scrollY,height:slot.current?.offsetHeight??0};
          setWide(!wide);
        }}>{wide?'退出放大':'放大视图'}</button>
      </div>
    </header>
    {requested&&anchor===undefined&&<p role="alert">本版尚未收录这个帖子，已显示全局图。</p>}
    <div className="at-shell">
      <div className="at-left">
        <div className="at-tools">
          {location.state?.atlas&&<button onClick={()=>navigate(-1)}>← 返回</button>}
          {world?<strong>{m.groups.length} 个题簇 · {m.membership.size.toLocaleString()} 篇核心帖</strong>:
            <button onClick={()=>to('world',group===undefined?fallback:g.members[0])}>全局图</button>}
          {!world && group!==undefined && <button onClick={()=>to('group',center)}>{g.name} · {g.members.length} 帖</button>}
          {!!m.manual.length&&<select className="at-manual" aria-label="展开人工簇" value={!world&&!near?(card??''):''}
            onChange={e=>openGroup(Number(e.target.value))}>
            <option disabled value="">人工簇 · {m.manual.length}</option>
            {m.manual.map(i=><option key={i} value={i}>{m.groups[i].name} · {m.groups[i].members.length} 帖</option>)}
          </select>}
          {near&&<>
            <strong>中心 {m.short(center)}</strong>
            <select aria-label="近邻排序" value={mode} onChange={e=>layer('mode',e.target.value)}>
              {m.manual.length>0&&<option value="guided">标注增强</option>}<option value="mix">综合近邻</option><option value="geo">构型优先</option>
            </select>
            <select aria-label="邻点数" value={count} onChange={e=>layer('n',e.target.value)}>
              {[8,12,18,24].map(n=><option key={n} value={n}>{n} 邻点</option>)}
            </select>
            <label><input type="checkbox" checked={marked} onChange={e=>layer('labels',e.target.checked?'on':'off')}/> 叠加关联帖</label>
          </>}
        </div>
        {m.hasLayers&&<div className="at-controls">
          <select aria-label="地图着色" value={tone} onChange={e=>layer('tone',e.target.value)}>
            {Object.entries(tones).map(([k,label])=><option key={k} value={k}>{k==='base'&&!world?(near?'相似度':manual?'子组着色':'节点类型'):label}</option>)}
          </select>
          {world&&<select aria-label="全局连线" value={references?'refs':'similar'} onChange={e=>layer('links',e.target.value)}>
            <option value="similar">相似连线</option><option value="refs">回帖引用</option>
          </select>}
          {manual&&view&&<>
            {!!manual.candidates.length&&<label className="at-cut">推测 ≥ {(cutoff/1000).toFixed(2)} · {view.candidates.length} 帖
              <input aria-label="推测下限" type="range" min="420" max="1000" step="10" value={cutoff}
                onChange={e=>layer('guess',e.target.value)}/>
            </label>}
            {!!manual.branches.length&&<select className="at-branch" aria-label="突出候选子组" value={branch}
              onChange={e=>layer('branch',e.target.value)}>
              <option value="-1">全部子组 · {manual.branches.length}</option>
              {manual.branches.map((b,i)=><option key={i} value={i} disabled={!counts?.[i]}>{i+1} · {b.name} ({counts?.[i]})</option>)}
            </select>}
            {view.kinds.includes('weak')&&<button aria-pressed={expanded} onClick={()=>layer('weak',expanded?'off':'on')}>全部近邻线</button>}
          </>}
          {!world&&!near&&!g.card&&<label className="at-cut">延伸 ≥ {(threshold/1000).toFixed(2)}
            <input type="range" min="50" max="700" step="25" value={threshold}
              onChange={e=>layer('cut',e.target.value)} /></label>}
          {!near&&(world||!g.card)&&<button aria-pressed={hubs} onClick={()=>layer('topics',hubs?'off':'on')}>◇ 专题帖</button>}
          {!near&&<div className="at-toggle">
            <button aria-pressed={!globe} onClick={()=>layer('surface','plane')}>平面</button>
            <button aria-pressed={globe} onClick={()=>layer('surface','sphere')}>球面</button>
          </div>}
          {near&&<span className="at-note">选中邻题后可固定对照</span>}
        </div>}
        <MapView manual={view} branch={branch} expanded={expanded} projections={references?0:projections.length} model={m} scene={scene} kind={kind} ids={ids} edges={edges}
          tone={tone} references={references} globe={globe} matches={world?undefined:matches}
          group={group??0} active={world&&topic&&focus!==undefined?-1-selected:selected} secondary={compared?other:undefined} marks={near&&marked?local?.labels:undefined} scores={near?local?.scores:undefined}
          onPost={n=>preview(n)} onPair={(a,b)=>{setPin(undefined);preview(b,a);}}
          onGroup={i=>i===group?openGroup(i):to('world',m.groups[i].members[0],i)}/>
        {manual&&view&&tone==='base'?<div className="at-branch-key">
          {manual.branches.map((b,i)=><button key={i} disabled={!counts?.[i]} title={b.name} aria-label={`子组 ${i+1} ${b.name}`} aria-pressed={branch===i}
            onClick={()=>layer('branch',String(branch===i?-1:i))}><i style={{background:branchColor(i)}}/>{i+1}</button>)}
          {branch>=0?<span>{manual.branches[branch].name} · {counts?.[branch]} 帖</span>:
          <span>{g.members.length} 核心及入口 · {view.candidates.length} 推测{manual.boundary.length?' · '+manual.boundary.length+' 边界例':''}</span>}
        </div>:near&&tone==='base'?<div className="at-sim-scale">相似度　低 <i/> 高　·　灰色为未评分</div>:<Legend tone={tone}/>}
        <div className="at-foot">{globe?'拖动旋转，选择定位可将当前节点转到正面。':world?
          (references?'箭头指向被提及的题簇。选中题簇显示较弱的引用。':'紫环为人工簇，紫线表示共同成员，青色虚线表示推测归属。')+(hubs?' 菱形为专题帖。':''):
          near&&ids.length===1?(detail?'当前没有邻题，可换一种排序或搜索其他帖子。':'正在加载邻题…'):
          near?'中心连线越粗越相似，青色点线连接邻题，橙色虚线表示关联。点击连线对照两题。':manual?'紫环为核心及入口，青色虚环为推测。构型线表示归属，蓝线跨子组。'+(manual.rated.length?'金线为高分题对。':'')+(manual.boundary.length?'橙色虚环为边界例。':''):g.card?'人工簇按标注归属收录。连线表示近邻或构型联系，未连线的题目也可点选查看。':tone!=='base'?'虚圈为延伸帖，菱形为专题帖。点连线对照。':'蓝色为代表帖，紫色为跨簇帖，虚圈为延伸帖，菱形为专题帖。点连线对照。'}</div>
      </div>
      <aside className="at-side" ref={panel} aria-label="帖子详情">
        <button className="at-handle" aria-expanded={sheet} onClick={()=>setSheet(!sheet)}>{sheet?'收起详情 ↓':'展开详情 ↑'}</button>
        <nav aria-label="详情定位" className="at-jump">
          <button onClick={()=>panel.current?.scrollTo({top:0,behavior:'smooth'})}>题面</button>
          {m.hasLayers&&<button onClick={()=>jump('.at-metrics')}>指标</button>}
          {!near&&(!topic||!!g.card)&&<button onClick={()=>jump('.at-cluster')}>题簇</button>}
          {!!list.length&&(!world||!topic||!!g.card)&&<button onClick={()=>jump('.at-list')}>{near?'邻题':'成员'}</button>}
          {compared&&<button onClick={()=>{setPairOpen(true);dialog.current?.showModal();}}>对照</button>}
        </nav>
        <div className="at-kicker">{topic?'◇ 专题帖 · '+topic.name:world?g.name+' · 代表帖':compared?'选中帖 · 对照 '+m.short(other):near?'中心帖':'簇内帖子'}</div>
        {manual&&ids.includes(selected)&&<p className="at-note">{role(g,selected)}
          {branchOf(manual,selected)>=0?' · 子组 '+(branchOf(manual,selected)+1)+' · '+manual.branches[branchOf(manual,selected)].name:' · 未分组'}</p>}
        <Document key={selected} model={m} n={selected} detail={current.value}/>
        {error && <p role="alert">{error} <button onClick={()=>setRetry(i=>i+1)}>重试</button></p>}
        <div className="at-row at-actions">
          {world&&!topic&&<button className="at-primary" onClick={()=>openGroup(group??0)}>展开题簇 · {g.members.length}</button>}
          {(!near||selected!==center)&&<button className={world?'':'at-primary'} onClick={()=>to('near',selected)}>以此题为中心</button>}
          <button aria-pressed={pin!==undefined} onClick={()=>setPin(pin===undefined?selected:undefined)}>{pin===undefined?'固定对照':'取消固定 '+m.short(pin)}</button>
          {compared&&<button className="at-primary" onClick={()=>{setPairOpen(true);dialog.current?.showModal();}}>并排对照</button>}
          {near&&selected!==center&&<button onClick={()=>preview(center)}>回到中心</button>}
          {near&&activeGroup!==undefined&&<button onClick={()=>to('group',selected,activeGroup)}>定位到{m.groups[activeGroup].name}簇</button>}
        </div>
        {compared&&<div className="at-compare">
          <h3>{m.short(selected)} ↔ {m.short(other)}</h3>
          <p>{[...(current.value?.related.find(([n])=>n===other)?.[1]??[]),...shared.map(k=>m.terms[k])].join(' · ')||'相似线索'}</p>
          <details><summary>对照题 · {m.catalog[other][2]}</summary>
            <Compare model={m} n={other}/></details>
          <button onClick={()=>{setPin(selected);choose(other);}}>交换两端</button>
        </div>}
        <div className="at-row">{m.manual.filter(i=>m.groups[i].members.includes(selected)).map(i=>{
          const cluster=m.groups[i],grade=cluster.grades?.[cluster.members.indexOf(selected)];
          return <button key={i} aria-pressed={group===i&&!near} onClick={()=>openGroup(i)}>
            人工簇 · {cluster.name} · {grade==='3'||grade==='4'?grade+' 分':grade}
          </button>;
        })}</div>
        <PostStats m={m} n={selected} group={openGroup} select={choose}/>
        {!near&&(!topic||!!g.card)&&<ClusterStats m={m} index={group??0} tone={tone} select={choose} group={openGroup}
          refs={references} mask={words} toggle={term=>setWords(prev=>!term?[]:prev.includes(term)?prev.filter(t=>t!==term):[...prev,term])}/>}
        {current.value?.related.length ? <details className="at-linked" open={!list.length}>
          <summary>标注与回帖关联 · {current.value.related.length}</summary>
          {current.value.related.map(([n,labels])=><button key={n} onClick={()=>to('near',n)}>
            {m.catalog[n][2]}<small>{labels.join('、')}</small></button>)}
        </details>:null}
        {matches&&<h3>术语交集 · {matches.size} 帖</h3>}
        {!!list.length&&(!world||!topic||!!g.card)&&<><h3>{world?'题簇成员':near?'邻题列表':matches?'命中成员':manual&&branch>=0?manual.branches[branch].name:manual?'核心及外沿':'全部成员'}</h3>
          <div className="at-list">{list.map(n=><button key={n} aria-pressed={n===selected} onClick={()=>choose(n)}>
            <span>{m.catalog[n][2]}</span>
            <small>{near && marked && related.has(n)?related.get(n)?.join('、'):near?((local?.scores.get(n)??0)/1000).toFixed(2):manual?role(g,n):g.card?g.grades?.[g.members.indexOf(n)]?.replace(/^([34])$/,'$1 分'):m.short(n)}</small>
          </button>)}</div></>}
      </aside>
    </div>
    {compared&&<dialog className="at-dialog" ref={dialog} onClose={()=>setPairOpen(false)}>
      <div className="at-row"><strong>两题对照　{m.short(other)} ↔ {m.short(selected)}</strong>
        <button onClick={()=>dialog.current?.close()}>关闭</button></div>
      <div className="at-columns">{pairOpen&&[other,selected].map((id,i)=><article key={i}><Compare model={m} n={id}/></article>)}</div>
      <p>{shared.length?'共同术语　'+shared.map(k=>m.terms[k]).join(' · '):'暂无共同术语'}</p>
    </dialog>}
    <details className="at-about"><summary>如何读图与数据说明 · {m.catalog.length.toLocaleString()} 帖</summary>
      <p>菱形标记专题帖，未定位的专题仍可通过搜索框中的专题帖筛选找到。回帖引用按帖子对去重。术语层次描述题面用词，不等同于题目难度。</p>
      <p>每个节点以帖子为单位。全局点群大小表示题簇规模，图中距离只用于排布。未入簇的帖子仍可通过题号或标题查找。</p>
      <p>标注增强依据人工构型评级和题对判断调整综合排序。簇内评分表示构型归属，和两题的相似度含义不同。综合近邻结合文字、术语与构型。构型优先更看重术语、标号与结构。分数用于排序，不代表概率。标注和回帖关联可单独叠加，同图不一定同题。</p>
      <p>标题、作者与摘要来自纯几何吧帖子，图片直接从贴吧加载。识别文字可能有误，请以原帖为准。《平几晚宴》题面经作者授权使用，公式转录可能有误。感谢 39532346djc 提供的几何整理资料和各位发帖者。</p>
    </details>
  </section>,host)}</div>;
}

function Compare({model,n}:{model:Model;n:number}) {
  const tid=model.catalog[n][0];
  const detail=useResource(()=>model.detail(tid),tid);
  return <Document key={tid} model={model} n={n} detail={detail.value}/>;
}

export default function Atlas() {
  const [retry,setRetry]=useState(0);
  const {value,error}=useResource(loadAtlas,String(retry));
  if(error)return <p role="alert">{error} <button onClick={()=>setRetry(i=>i+1)}>重试加载</button></p>;
  return value?<Explorer model={value}/>:<p role="status">正在载入纯几何吧题图…</p>;
}
