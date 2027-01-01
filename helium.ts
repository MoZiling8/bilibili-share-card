/*! SPDX-License-Identifier: AGPL-3.0-only */
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile,unlink,stat,writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { freemem } from "node:os";
import type { BiliClientContract } from "./types.ts";

const root=join(process.env.LOCALAPPDATA??"", "WhaleLife-Helium");
let busy=false, cooldown=0;
function pipe(exe:string,args:string[],data:Buffer,signal:AbortSignal,limit:number){
  return new Promise<Buffer>((resolve,reject)=>{
    signal.throwIfAborted();
    const child=spawn(exe,args,{windowsHide:true,signal,stdio:["pipe","pipe","ignore"]});
    const chunks:Buffer[]=[];
    let size=0;
    child.on("error",err=>{if(!child.pid)reject(err)});
    child.stdin.on("error",()=>child.kill());
    child.stdout.on("data",(b:Buffer)=>{
      size+=b.length;
      if(size>limit)child.kill();else chunks.push(b);
    });
    child.on("close",code=>!signal.aborted&&code===0&&size<=limit?resolve(Buffer.concat(chunks)):reject(Error("video pipeline")));
    child.stdin.end(data);
  });
}
export async function deepVideo(client:BiliClientContract,bvid:string,part:number,ticket:unknown,
    maxBytes:number,signal:AbortSignal,active:()=>boolean){
  if(!process.env.LOCALAPPDATA||typeof ticket!=="string"||!/^[a-f0-9-]{36}$/.test(ticket)||
      !/^BV[A-Za-z0-9]{10}$/.test(bvid)||!Number.isSafeInteger(part)||part<1||part>100)return {status:"denied"};
  const path=join(root,ticket+".once");
  try{
    const grant=JSON.parse(await readFile(path,"utf8"));
    await unlink(path);
    const config=JSON.parse(await readFile(join(root,"settings.json"),"utf8"));
    if((grant.automatic&&config.autoVideo!==true)||grant.bvid!==bvid||grant.part!==part||grant.owner!==config.owner||config.enabled!==true||
       !(grant.until>=Date.now()&&grant.until<=Date.now()+30000)||!active())return {status:"denied"};
    const retryFile=join(root,"retry-until");
    const saved=Number(await readFile(retryFile,"utf8").catch(()=>""));
    if(Number.isSafeInteger(saved)&&saved<=Date.now()+900000)cooldown=Math.max(cooldown,saved);
    if(Date.now()<cooldown)return {status:"cooldown"};
    if(busy||freemem()<512*1024*1024)return {status:"busy"};
    busy=true;
    try{
      const start=performance.now();
      const options={signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),timeoutMs:25000};
      // Re-resolve anonymously. Never forward a login cookie, a user URL or QQ content.
      const video=await client.video("https://www.bilibili.com/video/"+bvid,options);
      const page=video.parts.find(p=>p.page===part);
      if(video.bvid!==bvid||!page||!(page.duration>0&&page.duration<=600)||!active())return {status:"unsupported"};
      const media=await client.media(bvid,page.cid,Math.min(maxBytes,64*1024*1024),options);
      if(media.preview||!active()||media.mime!=="video/mp4")return {status:"unsupported"};
      const fetchMs=Math.round(performance.now()-start);
      const temp=join(root,randomUUID()+".mp4");
      let clip:Buffer;
      try{
        await pipe(config.ffmpeg,["-n", "-xerror","-loglevel","error","-threads","2","-protocol_whitelist","pipe","-f","mov","-i","pipe:0",
        "-map","0:v:0","-map","0:a:0?","-map_metadata","-1","-map_chapters","-1","-t",String(page.duration+1),
        "-vf","fps=3,scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2","-pix_fmt","yuv420p",
        "-c:v","libx264","-threads","2","-preset","veryfast","-crf","29","-g","24","-c:a","aac","-ac","1","-ar","24000",
        "-b:a","40k","-movflags","+faststart","-fs","11534336","-f","mp4",temp],media.bytes,AbortSignal.any([signal,AbortSignal.timeout(20000)]),1024);
        if((await stat(temp)).size>10*1024*1024)return {status:"size"};
        clip=await readFile(temp);
      }finally{await unlink(temp).catch(()=>{})}
      if(!active()||JSON.parse(await readFile(join(root,"settings.json"),"utf8")).enabled!==true)return {status:"disabled"};
      const encodeMs=Math.round(performance.now()-start)-fetchMs;
      const focus=["emotion","motive","story","motion"].includes(grant.focus)?grant.focus:"general";
      const output=await pipe(config.python,["-I","-B",fileURLToPath(new URL("./helium.py",import.meta.url)),focus],clip,AbortSignal.any([signal,AbortSignal.timeout(110000)]),16384);
      const result=JSON.parse(output.toString());
      if(result.status==="http429"){
        cooldown=Date.now()+900000;
        await writeFile(retryFile,String(cooldown)).catch(()=>{});
      }
      else if(result.status!=="ok")cooldown=Date.now()+60000;
      return {...result,fetchMs,encodeMs,untrusted:true};
    }finally{busy=false}
  }catch{return {status:signal.aborted?"cancelled":"unavailable"}}
}
