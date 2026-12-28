/*! Copyright (c) 2026 iinukami and contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const src=readFileSync([new URL("qq-main.js",import.meta.url),new URL("files/plugins/qq/main.js",import.meta.url)].find(p=>existsSync(p)),"utf8");
function section(start,end){const i=src.indexOf(start),j=src.indexOf(end,i+start.length);assert(i>=0&&j>i);return src.slice(i,j)}
const mod=section('var QQError = class','var segmentationDefaults')+section('// src/messages.ts','function splitText(')+section('// QQ restart recovery.','var QQRuntime = class')+'export {PrivateGap,gapCandidates,digest};';
const {PrivateGap,gapCandidates,digest}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
const cfg={accountId:'10001',allowedUsers:['10002'],connectionMode:'managed',permission:'full'};
const row=(n=1,t=101)=>({message_id:n,time:t,message_type:'private',post_type:'message',sub_type:'friend',sender:{user_id:10002},user_id:10002,self_id:10001,message:[{type:'text',data:{text:'same'}}]});
const filter=rows=>gapCandidates(rows,'10002',cfg,100,110).map(x=>x.key);
for(const [name,change] of Object.entries({group:{message_type:'group'},out:{post_type:'message_sent'},self:{user_id:10001},sender:{sender:{user_id:10009}},account:{self_id:10011},friend:{sub_type:'group'},old:{time:99},future:{time:111},missing:{time:null},invalid:{message_id:0},recall:{recalled:true},bad:{message:null},hidden:{group_id:99999}}))
 test('reject '+name,()=>assert.deepEqual(filter([{...row(),...change}]),[]));
test("same content distinct IDs, sorted and unique",()=>assert.deepEqual(filter([row(2,103),row(1),row(1),row(-2,108)]),['1','2','-2']));
function fixture(){
 const files=new Map(), sent=[], ctl=new AbortController();
 let page=[], hits=0;
 const r={state:{state:'online'},config:structuredClone(cfg),signal:ctl.signal,inflight:new Set(),
  ctx:{sessions:{current:async()=>'s'},config:{read:async f=>files.get(f)??{},save:async(f,v)=>files.set(f,v)},logger:{info(){}}},
  channel:{context:async()=>({id:'s'})},bot:{request:async a=>{hits++;assert.equal(a,'get_friend_msg_history');return {messages:page}}},
  accept:m=>{sent.push(m.message_id);const key='direct:10002/'+m.message_id;r.inflight.add(key);files.set('inbox-'+digest(['10001','direct:10002',String(m.message_id)])+'.json',{version:1})}};
 const g=new PrivateGap(r);
 return {r,g,sent,files,ctl,get hits(){return hits},add(n){page.push(row(n,Math.floor(Date.now()/1000)))},async run(){g.next=0;g.ready('s');await g.busy;r.inflight.clear()}};
}
test('bootstrap then reconnect with late history and another restart',async()=>{
 const f=fixture();await f.run();assert.equal(f.hits,0);f.g.reset();await f.run();f.add(12);await f.run();await f.run();f.g.reset();await f.run();assert.deepEqual(f.sent,[12]);
});
for(const mode of ['expired','different session','new allowlist','offline','stopped','aborted','inflight','failure','new account','old epoch'])test('guard '+mode,async()=>{
 const f=fixture();await f.run();const v=[...f.files.values()][0];f.g.reset();f.add(14);
 if(mode==='expired')v.at-=610000;
 if(mode==='different session')f.r.ctx.sessions.current=async()=>'other';
 if(mode==='new allowlist')f.r.config.allowedUsers.push('10003');
 if(mode==='offline')f.r.state.state='disconnected';
 if(mode==='stopped')f.r.stopped=true;
 if(mode==='aborted')f.ctl.abort();
 if(mode==='inflight')f.r.inflight.add('direct:10002/14');
 if(mode==='failure')f.r.bot.request=async()=>{throw Error('no history')};
 if(mode==='new account')f.r.config.accountId='99999';
 if(mode==='old epoch')f.r.bot.request=async()=>{f.g.reset();return {messages:[row(14,Math.floor(Date.now()/1000))]}};
 await f.run();assert.deepEqual(f.sent,[]);
});
