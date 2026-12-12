import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workbenchLedgerEstimate,createWorkbenchExecutionLedger} from '../src/workbench-model-execution.mjs';
import {studyReviewPurpose,studyResultState} from '../src/study-checks.mjs';
import {readInstanceReviewDecisions,inspectInstanceReviewDecisionsExport} from '../src/instance-review-decisions.mjs';

test('review purpose is explicit for new records, never invented for older records',()=>{
  const test={purpose:'development',decision:'approved',reason:'Checked the fixture'};
  assert.equal(studyResultState({},'current',test).test,true);
  assert.equal(studyReviewPurpose({reason:'【开发验收】已核对'}),'开发验收');
  assert.equal(studyReviewPurpose({reason:'指向开发验收流程'}),'历史记录，未标用途');
  assert.equal(studyReviewPurpose({purpose:'research',reason:'保留意见'}),'研究复核');
  assert.equal(studyReviewPurpose(null),'');
});

test('old decision schemas cannot silently take on the semantics of tagged records', async()=>{
  const ns='p',pid='library';
  const value={schema:'prism-instance-review-decisions/v1',namespace:ns,projectId:pid,
    authority:'human-decision-not-execution',records:[]};
  const read=()=>readInstanceReviewDecisions(JSON.stringify(value),ns,pid);
  assert.deepEqual(await read(),value);
  value.records.push({purpose:'agent'});
  await assert.rejects(read,/INSTANCE_REVIEW_SCHEMA/);
  value.schema='prism-instance-review-decisions/v2';
  await assert.rejects(read,/INSTANCE_REVIEW_PURPOSE/);
  const packet={schema:'prism-instance-review-export/v2',namespace:ns,projectId:pid,instanceId:'i',
    authority:'none',completeness:'selected-instance-history-not-current-approval',records:value.records};
  await assert.rejects(inspectInstanceReviewDecisionsExport(JSON.stringify(packet)),/INSTANCE_REVIEW_PURPOSE/);
});

const namespace='prism-native-profile-v1:fixture',projectId='example';
const pending=(channel='automatic',id='n')=>({input:{requestId:id,execution:{channel},target:{namespace,projectId,nodeId:id}},state:'pending'});
test('budget includes unresolved receipts, escaped characters and native partials',()=>{
  const item=pending(),one=workbenchLedgerEstimate([],item);
  assert.equal(one.fits,true);
  assert(one.reserve>2*16000*6);
  assert(one.reserve>workbenchLedgerEstimate([],pending('host')).reserve);
  assert.equal(workbenchLedgerEstimate([pending('automatic','m')],item).reserve,one.reserve*2);
  const old={...pending('automatic','m'),native:{partial:'中'.repeat(900)}};
  const several=workbenchLedgerEstimate([old],item);
  assert.equal(several.reserve,one.reserve*2-2700);
  assert(!workbenchLedgerEstimate([{state:'returned',text:'x'.repeat(one.limit-one.reserve)}],item).fits);
});
test('capacity preflight inside the write lock never leaves a pending marker',async()=>{
  let writes=0;
  const storage={getItem:()=>null,setItem:()=>{writes++}};
  const ledger=createWorkbenchExecutionLedger({namespace,projectId,storage,withLock:async(_,fn)=>fn()});
  await assert.rejects(ledger.begin({...pending(),data:'x'.repeat(2048*1024)}),/MODEL_LEDGER_RESERVE/);
  assert.equal(writes,0);
});
