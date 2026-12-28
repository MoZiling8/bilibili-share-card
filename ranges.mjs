import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {BiliClient,previewIndex}=await import(pathToFileURL(resolve('plugins/surf/sub/bilibili/src/client.ts')).href);
import {test} from 'node:test';
import assert from 'node:assert/strict';
const head=Buffer.alloc(120);
for(const [p,name,n] of [[0,'ftyp',8],[8,'moov',8],[16,'sidx',104]]){head.writeUInt32BE(n,p);head.write(name,p+4)}
head.writeUInt32BE(1000,32);head.writeUInt16BE(6,46);
for(let i=48;i<120;i+=12){head.writeUInt32BE(500,i);head.writeUInt32BE(5000,i+4)}
test('6 independent windows and explicit clip',()=>{
 assert.equal(previewIndex(head,16,3120,30).chosen.length,6);
 assert.equal(previewIndex(head,16,3120,30,[7,13]).chosen.length,2);
});
for(const [title,pos,val] of [['overflow',48,9999],['hierarchical',48,0x80000002],['zero clock',32,0],['bad box',16,8],['bad duration',52,0]])test(title,()=>{
 const b=Buffer.from(head);b.writeUInt32BE(val,pos);assert.throws(()=>previewIndex(b,16,3120,30));
});
for(const mode of ['full','offset','truncated','multipart','encoding','aborted'])test('reject '+mode,async()=>{
 let calls=0;
 const c=new BiliClient({transport:{request:async(url,o)=>{
 calls++;
 if(calls===1)return {status:200,headers:{},body:Buffer.from(JSON.stringify({code:0,data:{dash:{duration:30,video:[{id:32,codecid:7,base_url:"https://media.example.com/abc",segment_base:{initialization:'0-15',index_range:'16-119'}}]}}})),url};
 assert.equal(o.headers.Range,'bytes=0-119');assert.equal(o.maxBytes,120);
 return {url,status:mode==='full'?200:206,headers:{'content-range':mode==='offset'?'bytes 1-120/3120':'bytes 0-119/3120','content-type':mode==='multipart'?'multipart/mixed':'video/mp4','content-encoding':mode==='encoding'?'gzip':'identity'},body:mode==='truncated'?head.subarray(0,114):head};
 }}});
 await assert.rejects(c.sampleTrack('BV1234567890',123,100000000,10000,{signal:mode==='aborted'?AbortSignal.abort():new AbortController().signal},30));
 assert.equal(calls,mode==='aborted'?0:2);
});
