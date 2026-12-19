import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { type Detail, type Kind, type Model, loadAtlas, neighbors, readPost, readOcr } from './data.ts';
import { MapView } from './Map.tsx';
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
  const [image,setImage]=useState(0);
  const [failed,setFailed]=useState(new Set<string>());
  const [expanded,setExpanded]=useState(false);
  const url=detail?.media[image];
  const [loaded,setLoaded]=useState('');
  useEffect(()=>{
    if(!url || loaded===url || failed.has(url))return;
    const timer=window.setTimeout(()=>setFailed(prev=>new Set(prev).add(url)),12000);
    return ()=>window.clearTimeout(timer);
  },[url,loaded,failed]);
  const text=post?.text.trim()===post?.title.trim()?'':post?.text.trim();
  const recognition=ocr?.[image]?.trim();
  const useText=!text || text.length<12;
  return <>
    <div className="at-heading">
      <h2>{post?.title || title}</h2>
      <a href={'https://tieba.baidu.com/p/'+tid} target="_blank" rel="noreferrer">贴吧原帖 ↗</a>
    </div>
    <div className="at-meta">{post ? (post.author || '作者未记录')+' · '+post.createTime :
      error ? '原帖资料暂不可用' : '正在读取原帖资料…'}</div>
    {text && <p className="at-summary">{text}</p>}
    {recognition && useText && <p className="at-summary"><b>图片识别</b> {recognition}</p>}
    {detail && detail.media.length>0 && <div className="at-photo">
      {url&&loaded!==url&&!failed.has(url)&&<a className="at-missing" target="_blank" rel="noreferrer"
        href={'https://tieba.baidu.com/p/'+tid}>正在加载配图 · 去原帖看图 ↗</a>}
      {url&&!failed.has(url) ? <a href={url} target="_blank" rel="noreferrer" title="新窗口查看大图">
        <img key={url} hidden={loaded!==url} alt={title+' · 配图 '+(image+1)} referrerPolicy="no-referrer" src={url}
          onLoad={({currentTarget:img})=>{
            // Tieba can return its 238px square logo with HTTP 200.
            if(img.naturalWidth===238 && img.naturalHeight===238)setFailed(prev=>new Set(prev).add(url));
            else setLoaded(url);
          }} onError={()=>setFailed(prev=>new Set(prev).add(url))}/>
      </a> : <a className="at-missing" target="_blank" rel="noreferrer"
        href={'https://tieba.baidu.com/p/'+tid}>图片暂不可用，去原帖看图 ↗</a>}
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
  const [query,setQuery]=useState('');
  const [open,setOpen]=useState(false);
  const [limit,setLimit]=useState(40);
  const result=useMemo(()=>query.trim()?model.search(query):[],[model,query]);
  const groups=model.groups.map((g,i)=>({g,i})).filter(({g})=>g.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>b.g.members.length-a.g.members.length);
  const select=(n:number)=>{setOpen(false);onSelect(n);};
  return <div className="at-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
    <input aria-label="找题" value={query} placeholder="题号、标题、术语或帖子 ID" onFocus={()=>setOpen(true)}
      onClick={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true);setLimit(40);}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing) return;
        if(e.key==='Escape')setOpen(false);
        if(e.key==='Enter'&&result.length===1)select(result[0]);
      }}/>
    {query && <button aria-label="清空搜索" onClick={()=>{setQuery('');setOpen(true);}}>×</button>}
    {open && <div className="at-results">
      {!query.trim() && <div className="at-row">{['Hagge','3903','垂心 中点','X(74)'].map(q=>
        <button key={q} onClick={()=>setQuery(q)}>{q}</button>)}</div>}
      {groups.slice(0,query?4:limit).map(({g,i})=><button key={i} onClick={()=>{setOpen(false);onGroup(i);}}>
        {g.name}<small>题簇 · {g.members.length} 帖</small></button>)}
      {query.trim() && <small>{result.length} 个帖子</small>}
      {result.slice(0,limit).map(n=><button key={n} onClick={()=>select(n)}>
        {model.catalog[n][2]}<small>tid {model.catalog[n][0]}</small></button>)}
      {(query?result:groups).length>limit && <button onClick={()=>setLimit(limit+80)}>显示更多</button>}
    </div>}
  </div>;
}

function Explorer({model:m}:{model:Model}) {
  const [params,setParams]=useSearchParams();
  const navigate=useNavigate(), location=useLocation();
  const [wide,setWide]=useState(false);
  const [marked,setMarked]=useState(true);
  const [retry,setRetry]=useState(0);
  const panel=useRef<HTMLElement>(null);
  const fallback=m.groups.find(g=>g.name==='费尔巴哈')?.members[0]??m.groups[0].members[0];
  const requested=params.get('tid'), anchor=requested?m.index.get(requested):undefined;
  const center=anchor??fallback;
  const group=m.membership.get(center);
  const g=m.groups[group??0];
  const kind:Kind=anchor===undefined?'world':params.get('view')==='near'||group===undefined?'near':
    params.get('view')==='group'?'group':'world';
  const world=kind==='world', near=kind==='near';
  const mode=params.get('mode')==='geo'?'geo':'mix';
  const size=Number(params.get('n'));
  const count=[8,12,18,24].includes(size)?size:12;
  const tid=(n:number)=>m.catalog[n][0];
  const centerData=useResource(()=>m.detail(tid(center)),tid(center)+'/'+retry);
  const detail=centerData.value;
  const local=useMemo(()=>detail?neighbors(detail,mode,count,marked):null,[detail,mode,count,marked]);
  const ids=useMemo(()=>world?m.groups.map((_,i)=>i):near?[center,...(local?.ids??[])]:g.members,
    [m,world,near,center,g,local]);
  const focus=m.index.get(params.get('focus')??'');
  const selected=focus!==undefined && !world ? focus:center;
  const other=m.index.get(params.get('other')??'')??center;
  const compared=other!==selected && !world;
  const current=useResource(()=>m.detail(tid(selected)),tid(selected)+'/'+retry);
  const related=new Map(detail?.related);
  const activeGroup=m.membership.get(selected);
  const scene=world?'world':near?'post'+center:'cluster'+group;
  const shared=compared?m.catalog[selected][3].filter(k=>m.catalog[other][3].includes(k)):[];
  const [copied,setCopied]=useState(false);
  useEffect(()=>{
    if(!wide)return;
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setWide(false);};
    window.addEventListener('keydown',close);
    return ()=>window.removeEventListener('keydown',close);
  },[wide]);
  useEffect(()=>{if(panel.current)panel.current.scrollTop=0;},[selected,scene,other]);
  const to=(view:Kind,n:number)=>{
    const p=new URLSearchParams({view,tid:tid(n)});
    if(view==='near'){p.set('mode',mode);p.set('n',String(count));}
    setParams(p,{state:{atlas:true}});
  };
  const preview=(n:number,b=center)=>{
    if(world){to('group',n);return;}
    const p=new URLSearchParams(params);
    p.set('focus',tid(n));p.set('other',tid(b));
    setParams(p,{replace:true,state:location.state});
    if(window.matchMedia('(max-width:820px)').matches) panel.current?.scrollIntoView({block:'nearest'});
  };
  const adjust=(key:string,value:string)=>{
    const p=new URLSearchParams(params);
    p.set(key,value);p.delete('focus');p.delete('other');
    setParams(p,{replace:true,state:location.state});
  };
  const openGroup=(i:number)=>to('group',m.groups[i].members[0]);
  const error=centerData.error||current.error;
  const list=world?g.members.slice(0,8):near?ids.slice(1):g.members;
  const share=async()=>{
    try{
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);window.setTimeout(()=>setCopied(false),1500);
    }catch{window.prompt('复制链接',window.location.href);}
  };
  const visibleMarks=new Set(marked?related.keys():[]);
  return <section className={'at-root'+(wide?' at-wide':'')} lang="zh-CN">
    <header className="at-head">
      <div className="at-brand"><svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="15" stroke="#239896" strokeWidth="1.5"/>
        <path d="M4 24L14 3.5 32 24ZM4 24L27 6M14 3.5L18 33" stroke="#166697" strokeWidth="1.7"/>
        <circle cx="14" cy="3.5" r="3" fill="#147e92"/><circle cx="32" cy="24" r="3" fill="#147e92"/>
      </svg><h1>纯几何吧题图</h1></div>
      <Search model={m} onSelect={n=>to(m.membership.has(n)?'group':'near',n)} onGroup={openGroup}/>
      <div className="at-row">
        <button aria-pressed={!near} onClick={()=>to('world',g.members[0])}>全局</button>
        <button aria-pressed={near} onClick={()=>to('near',selected)}>单题近邻</button>
      </div>
      <div className="at-row">
        <button onClick={share}>{copied?'已复制':'分享'}</button>
        <button onClick={()=>setWide(!wide)}>{wide?'退出放大':'放大视图'}</button>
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
          {near&&<>
            <strong>中心 {m.short(center)}</strong>
            <select aria-label="近邻排序" value={mode} onChange={e=>adjust('mode',e.target.value)}>
              <option value="mix">综合近邻</option><option value="geo">构型优先</option>
            </select>
            <select aria-label="邻点数" value={count} onChange={e=>adjust('n',e.target.value)}>
              {[8,12,18,24].map(n=><option key={n} value={n}>{n} 邻点</option>)}
            </select>
            <label><input type="checkbox" checked={marked} onChange={e=>{setMarked(e.target.checked);preview(center);}}/> 叠加标注</label>
          </>}
        </div>
        <MapView model={m} scene={scene} kind={kind} ids={ids} edges={world?m.ties:near?local?.edges??[]:g.lines}
          group={group??0} active={selected} secondary={compared?other:undefined} marks={near?visibleMarks:new Set()}
          onPost={n=>preview(n)} onPair={(a,b)=>preview(b,a)}
          onGroup={i=>i===group?openGroup(i):to('world',m.groups[i].members[0])}/>
        <div className="at-foot">{world?'点群表示题簇，选中后可展开。拖动画布平移，点击后滚轮缩放。':
          near&&ids.length===1?(detail?'当前没有邻题，可换一种排序或搜索其他帖子。':'正在加载邻题…'):
          near?'蓝色为中心，虚线为标注联系。点邻题预览，点连线对照两端。':'点帖子读题，点连线对照。蓝色为代表帖，金圈为当前选择。'}</div>
      </div>
      <aside className="at-side" ref={panel} aria-label="帖子详情">
        <div className="at-kicker">{world?g.name+' · 代表帖':compared?'选中帖 · 对照 '+m.short(other):near?'中心帖':'簇内帖子'}</div>
        <Document key={selected} model={m} n={selected} detail={current.value}/>
        {error && <p role="alert">{error} <button onClick={()=>setRetry(i=>i+1)}>重试</button></p>}
        <div className="at-row at-actions">
          {world&&<button className="at-primary" onClick={()=>openGroup(group??0)}>展开题簇 · {g.members.length}</button>}
          {(!near||selected!==center)&&<button className={world?'':'at-primary'} onClick={()=>to('near',selected)}>以此题为中心</button>}
          {near&&selected!==center&&<button onClick={()=>preview(center)}>回到中心</button>}
          {near&&activeGroup!==undefined&&<button onClick={()=>to('group',selected)}>定位到{m.groups[activeGroup].name}簇</button>}
        </div>
        {compared&&<div className="at-compare">
          <h3>{m.short(selected)} ↔ {m.short(other)}</h3>
          <p>{[...(current.value?.related.find(([n])=>n===other)?.[1]??[]),...shared.map(k=>m.terms[k])].join(' · ')||'相似线索'}</p>
          <details><summary>对照题 · {m.catalog[other][2]}</summary>
            <Compare model={m} n={other}/></details>
          <button onClick={()=>preview(other,selected)}>交换两端</button>
        </div>}
        {current.value?.related.length ? <details className="at-linked" open={!list.length}>
          <summary>标注与回帖关联 · {current.value.related.length}</summary>
          {current.value.related.map(([n,labels])=><button key={n} onClick={()=>to('near',n)}>
            {m.catalog[n][2]}<small>{labels.join('、')}</small></button>)}
        </details>:null}
        {!near&&<><h3>{g.name} · 共同线索</h3>
          <p>{g.terms.map(([term,n])=>term+' '+n).join('　')}</p></>}
        {!!list.length&&<><h3>{world?'题簇成员':near?'邻题列表':'全部成员'}</h3>
          <div className="at-list">{list.map(n=><button key={n} aria-pressed={n===selected} onClick={()=>preview(n)}>
            <span>{m.catalog[n][2]}</span>
            <small>{near && marked && related.has(n)?related.get(n)?.join('、'):near?((local?.scores.get(n)??0)/1000).toFixed(2):m.short(n)}</small>
          </button>)}</div></>}
      </aside>
    </div>
    <details className="at-about"><summary>如何读图与数据说明 · {m.catalog.length.toLocaleString()} 帖</summary>
      <p>每个节点以帖子为单位。全局点群大小表示题簇规模，图中距离只用于排布。未入簇的帖子仍可通过题号或标题查找。</p>
      <p>综合近邻结合文字、术语与构型。构型优先更看重术语、标号与结构。分数用于排序，不代表概率。标注和回帖关联可单独叠加，同图不一定同题。</p>
      <p>标题、作者与摘要来自纯几何吧帖子，图片直接从贴吧加载。识别文字可能有误，请以原帖为准。感谢 39532346djc 提供的几何整理资料和各位发帖者。</p>
    </details>
  </section>;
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
