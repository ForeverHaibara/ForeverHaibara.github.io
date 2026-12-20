import { type Model } from './data.ts';
import { type Tone, display, evidenceLabels, hints, ink, keyItems, reading, tones } from './layers.ts';

export function Legend({tone}:{tone:Tone}) {
  if(tone==='base')return null;
  return <div className="at-scale" title={hints[tone]}>
    {keyItems(tone).map(({color,text})=><span key={text}><i style={{background:color}}/>{text}</span>)}
    {!['cite','evidence'].includes(tone)&&<span><i style={{background:'#98a7b5'}}/>缺值</span>}
    <details><summary aria-label="图例说明">?</summary><p>{hints[tone]}</p></details>
  </div>;
}

type Actions = {m:Model;select:(n:number)=>void;group:(g:number)=>void};
export function PostStats({m,n,select,group}:Actions&{n:number}) {
  if(!m.hasLayers)return null;
  const {readings,words,topics,strengths}=m.layers;
  const [level,rare,count,evidence,cites,terms,pair,gaps]=readings[n];
  const topic=m.topics.get(n);
  const strength=strengths[n];
  const home=m.membership.get(n);
  const score=home===undefined||m.groups[home].card?undefined:m.layers.groups[home].core[m.groups[home].members.indexOf(n)];
  return <>
    <div className="at-metrics">
      <span title={hints.level}>术语层次<b>{display('level',level)}</b></span>
      <span title={hints.rare}>组合稀有度<b>{display('rare',rare)}</b></span>
      <span title={hints.cite}>被引用<b>{cites} 帖</b></span>
    </div>
    <div className="at-note">
      {terms.length>0&&<p>{terms.map(i=>words[i]).join(' · ')}　{evidenceLabels[evidence]}</p>}
      {!!pair.length && <p>{pair.map(i=>words[i]).join(' × ')}　同现 {count} 帖{(count??0)<3?' · 样本少':''}</p>}
    </div>
    {!!gaps.length&&<details className="at-linked"><summary>回帖新增术语 · {words[gaps[0][0]]} +{gaps[0][1]}</summary>
      <p className="at-note">{hints.gap}</p>
      <div className="at-tags">{gaps.map(([i,v,weak])=><span key={i} style={{opacity:weak?.7:1}}>{words[i]} +{v}</span>)}</div>
    </details>}
    {(strength.length>0 || topic || score!=null)&&<div className="at-strength">
      <h3>{topic?'专题关联题簇':'关联强度'}</h3>
      {(topic?topic.links:score!=null&&home!==undefined?[[home,score],...strength.filter(([id])=>id!==home)]:strength)
        .slice(0,5).map(([axis,v])=>{
          const cluster=m.groups[axis], hub=topics[axis-m.groups.length];
          if(!cluster&&!hub)return null;
          return <button key={axis} onClick={()=>cluster?group(axis):select(hub.id)}>
            <span>{cluster?m.groupName(axis):'◇ '+hub.name}</span>
            <i><b style={{width:Math.min(100,v/10)+'%'}}/></i>{(v/1000).toFixed(2)}
          </button>;
        })}
      {topic&&!topic.links.length&&<p className="at-note">暂未定位到题簇</p>}
      {topic&&!!topic.items.length&&<details className="at-linked" open>
        <summary>与专题相关的帖子 · {topic.items.length}</summary>
        {topic.items.map(([id,v])=><button key={id} onClick={()=>select(id)}>{m.catalog[id][2]}<small>{(v/1000).toFixed(2)}</small></button>)}
      </details>}
    </div>}
  </>;
}

export function ClusterStats({m,index,tone,select,group,mask,toggle,refs}:Actions&{
  index:number;tone:Tone;mask:string[];toggle:(term:string)=>void;refs:boolean;
}) {
  const g=m.groups[index],stats=m.layers.groups[index];
  const ranked=g.members.map(id=>({id,v:reading(m.layers.readings[id],tone)}))
    .filter((a):a is {id:number;v:number}=>a.v!==null).sort((a,b)=>b.v-a.v);
  const mid=ranked.length?Number(((ranked[Math.floor((ranked.length-1)/2)].v+ranked[Math.floor(ranked.length/2)].v)/2).toFixed(1)):null;
  const citations=m.layers.refs.filter(([a,b])=>a===index||b===index);
  const connections=m.ties.filter(([a,b])=>a===index||b===index).sort((a,b)=>b[2]-a[2]);
  return <section className="at-cluster">
    <h3>{g.name} <small> · {stats.tier} · {g.members.length} 帖 · {g.lines.length} 条{g.manual?'核心及入口间的联系':'簇内边'}</small></h3>
    {tone!=='base'&&<div className="at-report">
      <b>{tones[tone]} · {tone==='evidence'?'多词线索 '+ranked.filter(x=>x.v===3).length+' 帖':
        tone==='gap'?ranked.length+' 帖有线索':'中位数 '+display(tone,mid)}</b>
      <div className="at-row">{ranked.slice(0,4).map(({id,v})=><button key={id} onClick={()=>select(id)}>
        <i style={{background:ink(tone,m.layers.readings[id]).color}}/>{m.short(id)} · {display(tone,v)}
      </button>)}</div>
      <p>{hints[tone]}</p>
    </div>}
    <div className="at-row at-words">{g.terms.map(([term,count])=><button key={term} onClick={()=>toggle(term)}
      aria-pressed={mask.includes(term)}>{term} {count}</button>)}
      {mask.length>0&&<button onClick={()=>toggle('')}>清除交集</button>}
    </div>
    <p className="at-note">点选术语筛选同时命中的成员。{g.card?'人工簇收录专题入口、代表、下位例及 3–4 分成员。':'簇内权重占比 '+stats.share+'%'}</p>
    {!!stats.topics.length&&<details className="at-linked"><summary>相关专题帖 · {stats.topics.length}</summary>
      {stats.topics.map(([id,v])=><button key={id} onClick={()=>select(id)}>◇ {m.topics.get(id)?.name}<small>{(v/1000).toFixed(2)}</small></button>)}
    </details>}
    {refs?<details className="at-linked" open><summary>跨簇回帖引用 · {citations.length} 个方向</summary>
      {citations.map(([a,b,pairs])=><div key={a+'-'+b}>
        <button onClick={()=>group(index===a?b:a)}>{m.groups[a].name} → {m.groups[b].name} · {pairs.length} 对</button>
        <div className="at-row">{pairs.map(([i,j])=><button key={i+'-'+j} onClick={()=>select(i)}>{m.short(i)} → {m.short(j)}</button>)}</div>
      </div>)}
    </details>:!!connections.length&&<details className="at-linked"><summary>相邻题簇 · {connections.length}</summary>
      {connections.map(([a,b,w])=>{const j=a===index?b:a;return <button key={j} onClick={()=>group(j)}>{m.groupName(j)}<small>{w} {g.card||m.groups[j].card?'篇共同成员':'条跨簇边'}</small></button>;})}
    </details>}
  </section>;
}
