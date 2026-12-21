import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import type { Post } from './problemSearch.ts';
import type { Detail } from './data.ts';
import Search from './engine.js';

const read=(name:string)=>readFileSync('public/geometry/atlas/'+name,'utf8');
const manifest=JSON.parse(read('manifest.json'));
const data=JSON.parse(read('search.json'));
const posts:Post[]=data.posts;

it('uses the same book entries and allowed image slots as the installed Atlas',()=>{
  const rows=new Map<string,Detail>();
  for(const [name,hash] of Object.entries(manifest.files)){
    const raw=read(name);
    expect(createHash('sha256').update(raw).digest('hex')).toBe(hash);
    if(name.startsWith('part-'))for(const [tid,row] of Object.entries<Detail>(JSON.parse(raw)))rows.set(tid,row);
  }
  expect(posts.length).toBe(manifest.posts);
  expect(new Set(posts.map(p=>p.tid)).size).toBe(rows.size);
  let count=0;
  for(const p of posts){
    const d=rows.get(p.tid)!;
    expect(p.book.map((s,i)=>[...p.refs[i],s])).toEqual(d.book);
    expect(p.images).toEqual(d.media.map(m=>m?count++:null));
  }
  expect(JSON.parse(read('patterns.json'))).toHaveLength(count);
  expect(count).toBe(manifest.photos);
});

it('retrieves the post linked to the first authorized statement',()=>{
  const post=posts.find(p=>p.tid==='3524407911')!;
  expect(post.refs[0]).toEqual([1,3]);
  const steps=Search.build(data);
  let step=steps.next();
  while(!step.done)step=steps.next();
  const scores=step.value([post.book[0]]).blend;
  expect(posts[Search.top(scores,1)[0]].tid).toBe(post.tid);
});
