import { Client } from '@heroiclabs/nakama-js';
const c = new Client('defaultkey','127.0.0.1','7350',false);
const sleep = (ms)=>new Promise(r=>setTimeout(r,ms));

async function mk(name){
  const s = await c.authenticateDevice(`id_${name}_${Date.now()}_${Math.random()}`, true, `${name}_${Math.floor(Math.random()*1e6)}`);
  const so = c.createSocket(false,false);
  await so.connect(s,true);
  const out = {s,so,matched:[]};
  so.onmatchmakermatched = (m)=>out.matched.push(m);
  return out;
}

const a = await mk('A');
const b = await mk('B');
const t1 = await a.so.addMatchmaker('*',2,2,{timer:'true'},{});
const t2 = await b.so.addMatchmaker('*',2,2,{timer:'false'},{});
await sleep(7000);
console.log(JSON.stringify({aMatched:a.matched.length,bMatched:b.matched.length},null,2));
await a.so.removeMatchmaker(t1.ticket).catch(()=>{});
await b.so.removeMatchmaker(t2.ticket).catch(()=>{});
a.so.disconnect(true); b.so.disconnect(true);
