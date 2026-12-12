import {test} from 'node:test';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createWorkspaceRecovery} from '../src/workspace-recovery-client.mjs';
import {recoveryDataPath,inspectRecovery,recoveryBody,recoveryCapacity,recoveryVolume} from '../src/workspace-recovery-core.mjs';
import {createWorkspaceRecoveryHandler} from '../server/workspace-recovery.mjs';

const ns='prism-native-profile-v1:'+randomUUID(),origin='http://127.0.0.1:4096';
const sample=(seed,length=55)=>{
  const raw=Buffer.alloc(length,seed);raw.write('%PDF-');
  const sha256=createHash('sha256').update(raw).digest('hex');
  return {row:{id:sha256,sha256,size:raw.length,name:'report.pdf'},blob:new Blob([raw],{type:'application/pdf'})};
};
const entries=[[ns,'{"papers":[]}']];
const makeStorage=(initial=[])=>{
  const data=new Map(initial);
  return {get length(){return data.size},key:i=>[...data.keys()][i],setItem:(k,v)=>data.set(k,v),
    getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k)};
};

async function env(t){
  const directory=await mkdtemp(join(tmpdir(),'prism-volumes-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  let owner=true,handler;
  const restart=()=>{handler=createWorkspaceRecoveryHandler({directory,namespace:ns,admit:()=>owner})};
  const requests=[];
  restart();
  const fetcher=async(path,init={})=>{
    requests.push([path,init.headers?.['x-prism-recovery-operation']??init.method??'GET']);
    return handler(new Request(origin+path,init));
  };
  function client(storage,set,{onRead}={}){
    const files=set.map(f=>f.row).sort((a,b)=>a.id<b.id?-1:1);
    const materials={
      async occupied(){return Boolean(this.recovered?.length)},
      async capture({split}){
        assert(split);
        return {version:4,originalFiles:files,pdfKey:JSON.stringify(files),annotations:[],
          count:files.length,totalBytes:files.reduce((n,f)=>n+f.size,0)};
      },
      async readOriginal(row){
        onRead?.();
        return set.find(f=>f.row.id===row.id).blob
      },
      async install(s,guard,commit,load){
        const all=[];
        for(const row of s.originalFiles??[]){
          guard();const blob=await load(row);
          assert.equal(createHash('sha256').update(new Uint8Array(await blob.arrayBuffer())).digest('hex'),row.id);
          all.push(row);
        }
        guard();commit();this.recovered=all;
      },
    };
    const api=createWorkspaceRecovery({storage,namespace:ns,fetcher,lock:(_,fn)=>fn(),materials,validateBase:async()=>{}});
    return {...api,recovered:()=>materials.recovered};
  }
  return {directory,fetcher,client,requests,restart,setOwner:v=>{owner=v}};
}

test('v4 manifest validates finite sorted scoped original references, previous formats and budgets',async()=>{
  const {row}=sample(1);
  const make=files=>inspectRecovery(recoveryBody(ns,entries,{version:4,originalFiles:files,annotations:[]}),ns);
  const good=await make([row]);assert.equal(good.summary.originals,1);
  for(const bad of [[row,row],[{...row,id:'0'.repeat(64)}],[{...row,name:'../x.pdf'}],
    [{...row,size:recoveryVolume.maxFile+1}],[{...row,path:row.name}],null])await assert.rejects(make(bad),/INVENTORY/);
  await assert.rejects(make(Array.from({length:9},(_,i)=>{
    const id=i.toString().padStart(64,'0');return {...row,id,sha256:id,size:recoveryVolume.maxFile};
  })),/VOLUME_LIMIT/);
  const cap=recoveryCapacity(entries,{totalBytes:row.size,count:1},true);
  assert.equal(cap.maxTotal,256*1024**2);assert.equal(cap.pdfBytes,row.size);
  assert.equal(recoveryCapacity(entries,null,false).maxTotal,40*1024**2);
  for(const version of [1,2,3]){
    const raw=recoveryBody(ns,entries,version>1?{version,annotations:[],pdfBundle:null}:undefined);
    assert.equal((await inspectRecovery(raw,ns)).summary.version,version);
  }
});

test('save over 40 MiB, reuse identical PDFs after editing, restart and restore with no request replay',async t=>{
  const {directory,client,requests,restart,fetcher,setOwner}=await env(t);
  const files=[sample(1,21*1024**2),sample(2,21*1024**2)],local=makeStorage(entries);
  const sender=client(local,files);
  await sender.inspect();await sender.save({explicit:true});
  const first=sender.getSnapshot().current;
  assert.equal(first?.summary.pdfBytes,42*1024**2);
  assert.equal((await readdir(join(directory,'originals'))).length,2);
  assert.equal(requests.filter(r=>r[1]==='object').length,2);
  const pendingKey=ns+':workbench-model-executions-v1:"p"';
  const pending='{"records":[{"state":"unknown"}]}';
  local.setItem(pendingKey,pending);await sender.protectRequest();
  const second=sender.getSnapshot().current;
  assert.equal(sender.getSnapshot().previous.fingerprint,first.fingerprint);
  assert.notEqual(first.fingerprint,second.fingerprint);
  assert.equal(requests.filter(r=>r[1]==='object').length,2);
  assert((await readFile(join(directory,'current.json'))).length<2048);
  restart();
  const empty=makeStorage(),receiver=client(empty,[]);
  await receiver.inspect();
  const url=recoveryDataPath+'?id='+second.fingerprint+'&object=';
  assert.equal((await fetcher(url+'f'.repeat(64))).status,404);
  setOwner(false);
  assert.equal((await fetcher(url+files[0].row.id)).status,403);
  setOwner(true);
  assert.equal(await receiver.restore(second.fingerprint),true);
  assert.equal(receiver.recovered().length,2);assert.equal(empty.getItem(pendingKey),pending);
  assert.equal(await receiver.restore(first.fingerprint),false);
  assert.equal(empty.getItem(pendingKey),pending);
  assert(!requests.some(([r])=>r.includes('model')));
});

test('changed, damaged or partial files never advance the last usable copy or activate the destination',async t=>{
  const {directory,client,fetcher}=await env(t);
  const local=makeStorage(entries),one=sample(3),two=sample(4);
  const sender=client(local,[one]);await sender.save({explicit:true});
  const first=sender.getSnapshot().current;
  const path=join(directory,'current.json'),original=await readFile(path,'utf8');
  const bad=client(local,[one,{row:two.row,blob:one.blob}]);
  await bad.save({explicit:true});assert.equal(bad.getSnapshot().error,'RECOVERY_PDF_READ');
  assert.equal(await readFile(path,'utf8'),original);
  const changed=client(local,[one,two],{onRead(){local.setItem(ns,'{"papers":[],"updated":true}')}});
  await changed.save({explicit:true});assert.equal(changed.getSnapshot().error,'RECOVERY_CHANGED');
  assert.equal(await readFile(path,'utf8'),original);
  const next=client(local,[one,two]);await next.save({explicit:true});
  const second=next.getSnapshot().current;
  await writeFile(join(directory,'originals',two.row.id+'.pdf'),new Uint8Array(await one.blob.arrayBuffer()));
  const other=makeStorage(),reader=client(other,[]);await reader.inspect();
  assert.equal(reader.getSnapshot().current.unavailable,-1);
  assert.equal(await reader.restore(second.fingerprint),false);
  assert.equal(other.length,0);
  assert.equal(await reader.restore(first.fingerprint),true);
  assert.equal(other.getItem(ns),entries[0][1]);
  await writeFile(path,'{');
  const fallback=client(makeStorage(),[]);await fallback.inspect();
  assert.equal(fallback.getSnapshot().damaged,1);
  assert.equal(await fallback.restore(first.fingerprint),true);
  const headers={'x-prism-recovery-operation':'object','x-prism-recovery-base':'none','x-prism-recovery-object':'../x',
    'x-prism-recovery-manifest':second.fingerprint,'content-type':'application/octet-stream'};
  assert.equal((await fetcher(recoveryDataPath+'/write',{headers,body:one.blob,method:'POST'})).status,400);
});

import {intakeSpace,originalVolumeIndex,volumePlan} from '../src/study-volumes.mjs';
test('volumes list only selected originals, deduplicate same papers, keep lookup failures and flag quota',()=>{
  const inventory=[1,2,3,4].map(i=>{
    const sha256=String(i).repeat(64);return {id:sha256,sha256,size:18*1024**2,name:'work.pdf'};
  });
  const sources=inventory.slice(0,3).map(f=>({hash:f.id,size:f.size,title:'Study'}));
  sources.push(sources[0],{title:'Missing'});
  const plan=volumePlan(inventory,sources);
  assert.equal(plan.total,3);assert.equal(plan.parts.length,2);assert.equal(plan.missing.length,1);
  assert.equal(volumePlan(inventory,sources,true).total,4);
  assert.throws(()=>originalVolumeIndex(plan,{}),/MISSING_VOLUME/);
  const vault={totalBytes:36*1024**2,records:inventory.slice(0,2)};
  assert.equal(intakeSpace({inventory:vault,hash:null,size:18*1024**2,split:false}).condition,'bundle');
  assert.equal(intakeSpace({inventory:vault,hash:inventory[0].id,size:18*1024**2,split:true}).bytes,vault.totalBytes);
  assert.equal(intakeSpace({inventory:{...vault,totalBytes:254*1024**2},hash:null,size:18*1024**2,split:true}).condition,'vault');
});
