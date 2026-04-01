import { Client } from '@heroiclabs/nakama-js';
const OP={MOVE:1,STATE_UPDATE:2,GAME_START:3,GAME_END:4};
const c=new Client('defaultkey','127.0.0.1','7350',false); const d=new TextDecoder();
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function p(name){const s=await c.authenticateDevice(`id_${name}_${Date.now()}_${Math.random()}`,true,`${name}_${Math.floor(Math.random()*1e6)}`); const so=c.createSocket(false,false); await so.connect(s,true); const o={s,so,id:s.user_id,events:[]}; so.onmatchdata=(m)=>{let p={};try{p=JSON.parse(d.decode(m.data));}catch{} o.events.push({op:m.op_code,p});}; return o;}
async function wait(fn,t=12000){const e=Date.now()+t; while(Date.now()<e){const v=fn(); if(v) return v; await sleep(100);} return null;}
const a=await p('GA'); const b=await p('GB');
const cr=await c.rpc(a.s,'create_match',{timer:false}); const id=cr.payload.matchId;
await a.so.joinMatch(id); await b.so.joinMatch(id);
const gs=await wait(()=>a.events.find(e=>e.op===OP.GAME_START)||b.events.find(e=>e.op===OP.GAME_START));
if(!gs){console.log('NO_GAME_START'); process.exit(1);} 
let turn=gs.p.currentTurn; let ended=false;
for(const pos of [0,3,1,4,2]){
 const s=turn===a.id?a:b; await s.so.sendMatchState(id,OP.MOVE,JSON.stringify({position:pos}));
 const ev=await wait(()=>{
   const end=a.events.find(e=>e.op===OP.GAME_END)||b.events.find(e=>e.op===OP.GAME_END); if(end) return {k:'end',e:end};
   const st=a.events.find(e=>e.op===OP.STATE_UPDATE)||b.events.find(e=>e.op===OP.STATE_UPDATE); if(st) return {k:'st',e:st};
   return null;
 },8000);
 if(!ev){console.log('NO_EVENT_AFTER_MOVE',pos); break;}
 if(ev.k==='end'){ended=true; console.log('GAME_END_REASON',ev.e.p.reason); break;}
 turn=ev.e.p.currentTurn;
}
console.log(JSON.stringify({ended},null,2));
a.so.disconnect(true);b.so.disconnect(true);
if(!ended) process.exit(1);
