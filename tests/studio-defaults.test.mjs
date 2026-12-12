import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudyDefaults,parseStudyDefaults,studyDefaultsKey,applyOutputRequirements} from '../src/flow-output-requirements.mjs';
import {recoveryBody,inspectRecovery,recoveryEntries} from '../src/workspace-recovery-core.mjs';

const ns='prism-native-profile-v1:'+crypto.randomUUID();
function setup() {
  const items=new Map([[ns,'{"papers":[]}']]);
  const storage={getItem:key=>items.get(key)??null,setItem:(k,v)=>items.set(k,v),
    key:index=>[...items.keys()][index],get length(){return items.size}};
  return {storage,settings:createStudyDefaults({storage,namespace:ns,withLock:(_,fn)=>fn()})};
}

test('project rules replace personal defaults once for new flows and never rewrite an earlier input',async()=>{
  const {settings}=setup();
  assert.equal(settings.read('P1').preferred,null);
  const before=await settings.save('P1','personal','语言规则',null);
  assert.equal(settings.read('P2').preferred.text,'语言规则');
  const project=await settings.save('P1','project','样本比较与出处',before.raw);
  const first={version:1,text:project.preferred.text};
  assert.equal(settings.read('P2').preferred.text,'语言规则');
  await assert.rejects(settings.save('P1','personal','竞争写入',before.raw),/STALE/);
  const changed=await settings.save('P1','project','只写现场观测',project.raw);
  assert.equal(changed.preferred.version,2);
  assert.equal(first.text,'样本比较与出处');
  const sent=applyOutputRequirements('任务',first);
  assert.match(sent,/样本比较与出处/);assert.doesNotMatch(sent,/语言规则|现场观测/);
  const cleared=await settings.save('P1','project','',changed.raw);
  assert.equal(cleared.preferred.text,'语言规则');
  await assert.rejects(settings.save('P1','personal','重复',cleared.raw,()=>false),/STALE/);
  await assert.rejects(settings.save('P1','project','a'.repeat(24001),cleared.raw),/TOO_LONG/);
  assert.equal(settings.read('P1').raw,cleared.raw);
});

test('defaults travel only in the scoped working copy and validate before install',async()=>{
  const {storage,settings}=setup();
  const current=await settings.save('P1','project','实验比较与计量单位',null);
  const doc=recoveryBody(ns,recoveryEntries(storage,ns),{version:4,annotations:[],originalFiles:[]});
  const result=await inspectRecovery(doc,ns);
  assert.equal(result.entries.find(row=>row[0]===studyDefaultsKey(ns))[1],current.raw);
  const corrupt=JSON.parse(current.raw);
  corrupt.rows.push(corrupt.rows[0]);
  assert.throws(()=>parseStudyDefaults(JSON.stringify(corrupt)));
  storage.setItem(studyDefaultsKey(ns),JSON.stringify(corrupt));
  await assert.rejects(inspectRecovery(recoveryBody(ns,recoveryEntries(storage,ns),
    {version:4,annotations:[],originalFiles:[]}),ns),/INVALID/);
});
