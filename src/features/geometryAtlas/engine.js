// The same scorer runs in Node (audit) and the offline browser experiment.
"use strict";
const Search = (() => {
  const imageGate=.90;
  function extractor(rules) {
    const patterns = Object.entries(rules.terms).map(([name, rx]) => [name, new RegExp(rx, "gi")]);
    const boilerplate = new RegExp(rules.remove + "|" + rules.contest, "gi");
    function clean(input) {
      return input.normalize("NFKC").replace(/./gu, c => rules.tr[c] || c)
        .replace(/https?:\/\/\S+|@\S+|(?:题号|见第?|第|参考|吧内)\s*\d+号?题?/gi, " ")
        .replace(/\((?:by\s*[^)]*|[a-z][a-z0-9_]{4,}[\u3400-\u9fff]?\d+)\)/gi," ")
        .replace(/(?:[KX]_?\d{2,5}|X\(\d{1,5}\))|\d{2,}/gi, m=>/^\d/.test(m)?" ":m)
        .replace(/(?:非|不)等边/g,"各边不等").replace(/(?:非|不)等腰/g,"两腰不等")
        .replace(/(?:不用|不许用|不能用|不要用)(?:四点共圆|相似|反演|三角法|复数法?)/g," ")
        .replace(boilerplate, " ")
        .replace(/如图|求证|证明|已知|一道|求一个|怎么|几何|解法|有没有|求出处|谢谢|难题|大家|指点|原创建?|看看|做法|简单|问题|求救|小结论|求祝|求题源|重发|三角法|大佬|求纯|求解|常规|求问|请教|题目|不会|老师|数学|高考题|请问|思路|方法|帮忙|来自|能否|求助/g, " ")
        .replace(/\s+/g,"").replace(/Δ/g,"△").replace(/\/\/|‖/g,"∥").replace(/⟂/g,"⊥");
    }
    // A relation is local to one segment. Anonymous shapes retain point sharing.
    function relations(s, add) {
      const edges = [];
      function edge(op, points, pos) {
        edges.push({op, points:new Set(points),pos});
        add(op);
      }
      for (const m of s.matchAll(/([A-Z]{2})(∥|平行于?|⊥|垂直于?|=)([A-Z]{2})/g)) {
        const op = m[2].replace(/平行于?/,"∥").replace(/垂直于?/,"⊥");
        const seg = a => [...a].sort().join("");
        add([seg(m[1]),seg(m[3])].sort().join(op));
        edge(op + new Set(m[1]+m[3]).size, m[1]+m[3],m.index);
      }
      for (const m of s.matchAll(/∠([A-Z]{3})=∠?([A-Z]{3})/g)) {
        const angle = a => [a,[...a].reverse().join("")].sort()[0];
        add("∠"+[angle(m[1]),angle(m[2])].sort().join("=∠"));
        edge("等角"+(m[1][1]===m[2][1]?"同顶":"异顶"),m[1]+m[2],m.index);
      }
      for (const m of s.matchAll(/([A-Z])(?:为|是)(?:线段)?([A-Z]{2})的?中点|([A-Z]{2})的?中点(?:为|是)?([A-Z])/g))
        edge("中点",m[1]?m[1]+m[2]:m[3]+m[4],m.index);
      for (const m of s.matchAll(/([A-Z]{2})[与和、,]?交(?:直线)?([A-Z]{2})于(?:点)?([A-Z])|([A-Z]{2})[与和]([A-Z]{2})(?:相?交于|交点为)(?:点)?([A-Z])/g))
        edge("交点",m[1]?m[1]+m[2]+m[3]:m[4]+m[5]+m[6],m.index);
      edges.sort((a,b)=>a.pos-b.pos);
      edges.forEach((a,i) => {
        for (const b of edges.slice(i+1,i+4)) {
          const n = [...a.points].filter(x => b.points.has(x)).length;
          if (n) add([a.op,b.op].sort().join("·")+"共享"+n);
        }
      });
    }
    function chunks(s) {
      return s.toLowerCase().match(/[\u3400-\u9fff0-9a-z∠⊥∥△=⊙]{2,}/g)||[];
    }
    function features(parts) {
      const keys = [new Set(),new Set(),new Set()];
      for (const part of parts) {
        if (!part) continue;
        const s = clean(part);
        for (const chunk of chunks(s)) {
          for (let i=1;i<chunk.length;i++) keys[0].add(chunk.slice(i-1,i+1));
        }
        const marks = [];
        for (const [name,rx] of patterns) {
          for (const m of s.matchAll(rx)) marks.push([m.index,name]);
        }
        for (const m of s.matchAll(/(?<![a-zA-Z])(?:K_?(\d{3})|X(?:\((\d{1,5})\)|_?(\d{2,5})))(?!\d)/gi))
          marks.push([m.index,m[1]?"K"+m[1]:"X"+(m[2]||m[3])]);
        marks.sort((a,b)=>a[0]-b[0]);
        marks.forEach(([pos,name],i)=>{
          keys[1].add(name);
          for (const [p,t] of marks.slice(i+1,i+4))
            if (p>pos && p-pos<=36 && t!==name) keys[2].add([name,t].sort().join("·"));
        });
        relations(s, k=>keys[2].add(k));
      }
      return keys;
    }
    features.chunks=parts=>parts.flatMap(p=>p?chunks(clean(p)):[]);
    return features;
  }

  function fields(post,book=true) {
    return [post.title.replace(/^\s*[\[【(（#]?\s*[\d０-９]+[)）】\]]?/,""), post.summary,
      ...(post.ocr||[]), ...(book ? post.book||[] : [])];
  }

  function* build({posts,rules},audit=false) {
    const features = extractor(rules), n = posts.length;
    const maps = [new Map(),new Map(),new Map()];
    const norm = maps.map(()=>new Float64Array(n));
    const chunks=[];
    for(const [i,post] of posts.entries()){
      const parts=fields(post);
      if(audit) chunks.push(features.chunks(parts));
      features(parts).forEach((keys,j)=>{
        for (const k of keys) {
          const map=maps[j];
          if (!map.has(k)) map.set(k,{ids:[]});
          map.get(k).ids.push(i);
        }
      });
      if(i%160===0) yield i;
    }
    maps.forEach((map,j)=>{
      for (const entry of map.values()) {
        entry.w = Math.log((n+1)/(entry.ids.length+1))**(j===0?1.35:1.85);
        for (const i of entry.ids) norm[j][i]+=entry.w;
      }
    });
    function query(parts,withPhrase=false) {
      const keys = features(parts), scores = maps.map(()=>new Float64Array(n));
      keys.forEach((set,j)=>{
        let total=0;
        for (const k of set) {
          const entry=maps[j].get(k);
          if (!entry) continue;
          total+=entry.w;
          for (const i of entry.ids) scores[j][i]+=entry.w;
        }
        const floor=[40,12,22][j];
        for (let i=0;i<n;i++) if (scores[j][i])
          scores[j][i]/= Math.sqrt(Math.max(floor,total)*Math.max(floor,norm[j][i]));
      });
      const [chars,terms,local] = scores, mix=new Float64Array(n), base=new Float64Array(n);
      for (let i=0;i<n;i++) {
        const c=chars[i],t=terms[i],l=local[i];
        base[i]=Math.max(.82*c,.48*c+.37*t);
        mix[i]=Math.max(base[i],.34*c+.35*t+.31*l);
      }
      function explain(i) {
        const other=features(fields(posts[i]));
        return keys.map((set,j)=>[...set].filter(k=>other[j].has(k))
          .sort((a,b)=>maps[j].get(b).w-maps[j].get(a).w).slice(0,5));
      }
      // Keep high literal matches accessible when structure is sparse or OCR is noisy.
      const blend = mix.map((s,i)=>.72*s+.28*chars[i]);
      if(!withPhrase || !audit) return {chars,terms,local,base,mix,blend,explain,keys};
      // Longer runs help distinguish "另一条内公切线" from a generic tangent.
      const probe=features.chunks(parts);
      const grams=new Set();
      for(const s of probe) for(let p=3;p<s.length;p++) grams.add(s.slice(p-3,p+1));
      const phrase=new Float64Array(n);
      if(grams.size) for(let i=0;i<n;i++) if(chars[i]>.025) {
        const common=new Set();
        let count=0;
        for(const s of chunks[i]) for(let p=3;p<s.length;p++) {
          const g=s.slice(p-3,p+1);
          if(grams.has(g)) common.add(g);
          count++;
        }
        phrase[i]=common.size/Math.sqrt((grams.size+4)*(count+4));
      }
      const text=blend.map((s,i)=>s+.45*phrase[i]);
      return {chars,terms,local,base,mix,blend,phrase,text,explain,keys};
    }
    return query;
  }
  function textIndex(data) {
    const steps=build(data,true);
    let step;
    do {step=steps.next();} while(!step.done);
    return step.value;
  }

  // 96x96 luminance to a signed, unit-length 16x16 pattern.
  function fingerprint(gray,w,h,query=false) {
    const v=new Float32Array(256);
    let sum=0;
    for(let y=0;y<96;y++) for(let x=0;x<96;x++){
      const ink=255-gray[y*96+x];
      v[(y/6|0)*16+(x/6|0)]+=ink/36;
      sum+=ink/9216;
    }
    let power=0;
    for(let i=0;i<v.length;i++){
      v[i]-=sum;
      power+=v[i]**2;
    }
    if (power<64) return null;
    const bytes=new Int8Array(256);
    for(let i=0;i<v.length;i++)
      bytes[i]=Math.max(-127,Math.min(127,Math.round(v[i]*200/Math.sqrt(power))));
    return {ratio:Math.log(w/h),bytes,gray:query?gray:null};
  }
  // Only resample the probe. Never multiply the stored image index.
  function variants(q) {
    if(!q?.gray) return [q];
    const out=[q];
    for(const k of [-3,-2,-1,1,2,3]) {
      const factor=1.08**k;
      const image=new Uint8Array(9216);
      const coord=Array.from({length:96},(_,i)=>(i-47.5)*factor+47.5);
      for(let y=0;y<96;y++) for(let x=0;x<96;x++){
        const a=coord[x],b=coord[y],i=Math.floor(a),j=Math.floor(b);
        if(i<0||j<0||i>=95||j>=95) {image[y*96+x]=255;continue;}
        const f=a-i,g=b-j,p=j*96+i,v=q.gray;
        image[y*96+x]=Math.round((1-g)*((1-f)*v[p]+f*v[p+1])+g*((1-f)*v[p+96]+f*v[p+97]));
      }
      const s=fingerprint(image,Math.exp(q.ratio),1);
      if(s) out.push(s);
    }
    return out;
  }
  function residual(f) {
    if (f.detail) return f.detail;
    const row=new Float32Array(16),col=new Float32Array(16);
    f.bytes.forEach((x,i)=>{row[i>>4]+=x/16;col[i%16]+=x/16;});
    const d=Float32Array.from(f.bytes,(x,i)=>x-row[i>>4]-col[i%16]);
    const norm=Math.sqrt(d.reduce((v,x)=>v+x*x,0));
    f.detail=d.map(x=>x/Math.max(norm,5));
    return f.detail;
  }
  function imageQuery(photos,posts,probes,zoom=false) {
    if(zoom) probes=probes.flatMap(variants);
    const visual=new Float64Array(posts.length), raw=visual.slice(), index=new Int32Array(posts.length).fill(-1);
    posts.forEach((p,i)=>{
      for (const j of p.images) {
        const f=photos[j];
        if(!f) continue;
        for(const q of probes) {
          if(!q) continue;
          const u=residual(q),v=residual(f);
          let a=0,b=0,c=0,d=0;
          for(let k=0;k<256;k++){
            const x=f.bytes[k],y=q.bytes[k];
            a+=x*y; b+=x*x; c+=y*y;
            d+=u[k]*v[k];
          }
          const ratio=Math.exp(-.45*Math.abs(f.ratio-q.ratio));
          const pattern=a/Math.sqrt(b*c)*ratio;
          raw[i]=Math.max(raw[i],pattern);
          const s=.45*pattern+.55*d*ratio;
          if(s>visual[i]) {visual[i]=s;index[i]=j;}
        }
      }
    });
    return {visual,raw,index};
  }
  function combine(mix,visual) {
    // Do not let a mediocre template match overrule textual clues.
    return mix.map((t,i)=>visual[i]<imageGate ? t : Math.max(t,visual[i]+.18*t));
  }
  function top(scores,n,exclude=-1,minimum=0) {
    return Array.from(scores.keys()).filter(i=>i!==exclude && scores[i]>minimum)
      .sort((a,b)=>scores[b]-scores[a]||a-b).slice(0,n);
  }
  return {extractor,fields,textIndex,build,fingerprint,imageQuery,combine,top,imageGate};
})();
export default Search;
