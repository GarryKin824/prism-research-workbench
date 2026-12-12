import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  selectStudyPages, parsePageList, pageListLabel, describeStudyInput, checkPageSet, pageIndex,
  compareRequirements, pageMentions, resultSentences, resultAnchor, newStudyDraft, readStudyBook, studyNotebook,
  selectJudgments, compareJudgments, inspectJudgmentSources, studyKey,
} from '../src/study-core.mjs';
import { composeWorkbenchReviewText, composeWorkbenchStepText, workbenchEvidenceText } from '../src/workbench-model-execution.mjs';
import { inspectRecovery, recoveryBody, workspaceEditorDraftKey } from '../src/workspace-recovery-core.mjs';
import { makeReadingDraft } from '../src/reading-evidence.mjs';

const scope={namespace:'prism-native-profile-v1:'+crypto.randomUUID(),projectId:'demo'};
const time='2026-01-01T00:00:00.000Z';
const fixture=()=>{
  let text='';
  const pageSpans=[];
  for (const [page,body] of [[1,'methods'],[2,'RESULTS: Table 1. 5% \ufffd'],[4,'Table 2. \ufffd\ufffd'],[5,'Discussion']]) {
    text+=(text?'\n\n':'')+'[PDF page '+page+']\n';
    const start=text.length;
    text+=body;
    pageSpans.push({page,start,end:text.length});
  }
  return {id:'p',title:'Question',document:{filename:'sample.txt',text,sha256:'a'.repeat(64),
    pdfText:{version:2,pages:5,pagesRead:5,truncated:false,pageSpans}}};
};

test('page sets round-trip without adjacent pages or reordered duplicates',()=>{
  const {document}=fixture();
  assert.deepEqual(parsePageList('４—５、２, 5'),[2,4,5]);
  assert.equal(pageListLabel([2,4,5]),'2、4–5');
  for (const bad of ['','0','3-2','1,,2','1.5','1-301','2页','1e2']) assert.throws(()=>parsePageList(bad));
  assert.throws(()=>selectStudyPages(document,'1-4'),e=>e.pages.join()==='3');
  const selected=selectStudyPages(document,'2、4');
  const text=workbenchEvidenceText(document.text,selected.range);
  assert.match(text,/\[PDF page 2\].*\n.*\n\n\[PDF page 4\]/);
  assert.doesNotMatch(text,/methods|Discussion/);
  const forged=structuredClone(selected.range);forged.items[0].end--;
  assert.throws(()=>checkPageSet(forged,document));
  assert.throws(()=>checkPageSet({...selected.range,items:[...selected.range.items].reverse()}));
  assert.throws(()=>workbenchEvidenceText('a😀b',{start:1,end:2}));
  assert.deepEqual(pageIndex(document,'TABLE').map(row=>row.page),[2,4]);
});

test('direct, upstream and unaccounted pages stay distinct in review',()=>{
  const {document}=fixture();
  const {range}=selectStudyPages(document,'2、4');
  const basis={range,upstream:[{id:'x',nodeId:'step',sha256:'1'.repeat(64),text:'SENSITIVE_PRIOR 第 1、2 页'}],revision:null};
  const report=describeStudyInput(document,{includeDocument:true,basis},'PDF第1页、p. 5 的结果（95% CI 1.8–3.8）。');
  assert.deepEqual(report.direct,[2,4]);assert.deepEqual(report.indirect,[1]);assert.deepEqual(report.missing,[5]);
  assert.deepEqual(report.damaged,[{page:2,count:1},{page:4,count:2}]);
  assert.deepEqual(pageMentions('2018年处理后 2.8（95% CI 1.8–3.8），表2，第4列，p = 0.2'),[]);
  assert.deepEqual(pageMentions('第3、4页、PDF第10–11页。'),[3,4,10,11]);
  assert.deepEqual(describeStudyInput(document,{includeDocument:false}).direct,[]);
  assert.match(composeWorkbenchStepText('Work',document.text,true,basis),/SENSITIVE_PRIOR/);
  const blind={...basis,blind:true};
  const input=composeWorkbenchReviewText('Check',document.text,true,blind);
  assert.doesNotMatch(input,/SENSITIVE_PRIOR/);assert.match(input,/Table 2/);
  assert.throws(()=>composeWorkbenchReviewText('Check',document.text,false,blind));
  assert.deepEqual(describeStudyInput(document,{includeDocument:true,basis:blind}).indirect,[]);
});

test('rules compare the actual text, not just the version',()=>{
  const before=Object.freeze({version:2,text:'原文😀保留'});
  const result=compareRequirements(before,{version:2,text:'原文文保留'});
  assert.equal(result.kind,'different-content');assert.equal(result.removed,'😀');
  assert.equal(result.added,'文');assert.equal(before.text,'原文😀保留');
  assert.equal(compareRequirements(before,{...before,version:3}).kind,'renumbered');
  assert.equal(compareRequirements(null,before).kind,'unknown');
});

function sample() {
  const paper=fixture();
  const result={id:'one',text:'第一条。重句。重句。',sha256:'3'.repeat(64),binding:{target:{...scope,paperId:paper.id}}};
  const anchor=resultAnchor(result,resultSentences(result.text)[2]);
  const draft=newStudyDraft({paper,anchor,question:'Q'});
  const {start,end}=paper.document.pdfText.pageSpans[1];
  draft.evidence=[{...makeReadingDraft(paper.document,{start,end},'excerpt',time),savedAt:time}];
  Object.assign(draft,{judgment:'新判断',reason:'缺少基期',relation:'condition',confirmed:true});
  let saved=null;
  const storage={async read(){return saved;},async compareAndWrite(key,expected,next,guard){
    guard();if(expected!==saved)return false;saved=next;return true;
  }};
  return {paper,result,draft,ledger:studyNotebook({...scope,storage}),options:{result,verify:()=>paper,now:time}};
}

test('editing a judgment keeps the exact sentence and prior version, including repeated text',async()=>{
  const {paper,result,draft,ledger,options}=sample();
  assert.equal(draft.anchor.start,result.text.lastIndexOf('重句'));
  await ledger.save(draft,options);
  assert.equal((await ledger.save(draft,options)).versions.length,1);
  await ledger.save({...draft,base:1,judgment:'修改'},options);
  await assert.rejects(ledger.save({...draft,judgment:'覆盖'},options),/CONFLICT/);
  const book=await ledger.read();
  assert.equal(selectJudgments(book)[0].draft.judgment,'修改');
  assert.equal(selectJudgments(book,{papers:[]}).length,0);
  const raw=JSON.stringify(book);
  assert.equal(readStudyBook(raw,scope,[result]).versions[0].draft.judgment,'新判断');
  assert.throws(()=>readStudyBook(raw,scope,[{...result,text:'换版'}]),/REPLY_CHANGED/);
  assert.throws(()=>readStudyBook(raw,{...scope,projectId:'other'}));
  const checks=async()=>inspectJudgmentSources(selectJudgments(book),{isCurrent:()=>true,currentPapers:()=>[paper]});
  assert.equal((await checks())[0].ready,true);
  paper.document.sha256='4'.repeat(64);
  assert.equal((await checks())[0].ready,false);
  await assert.rejects(ledger.save({...draft,base:2},options),/SOURCE_CHANGED/);
  assert.equal((await ledger.read()).versions.length,2);
});

test('no silent pooling of incompatible estimates',()=>{
  const {draft}=sample(), a={draft}, b=structuredClone(a);
  assert.equal(compareJudgments([a,b]).kind,'missing');
  for(const row of [a,b])for(const key of Object.keys(row.draft.measure))row.draft.measure[key]='identical';
  b.draft.measure.value='2.7';a.draft.measure.value='2.8';
  assert.equal(compareJudgments([a,b]).kind,'disputed');
  b.draft.measure.unit='percentage points';
  assert.deepEqual(compareJudgments([a,b]).differences,['单位']);
  assert.equal(compareJudgments([a,b]).kind,'different');
});

test('new recovery preserves judgment history and draft, rejects spliced result',async()=>{
  const {paper,result,draft,ledger,options}=sample();
  const {namespace,projectId}=scope;
  const entries=[[namespace,JSON.stringify({papers:[paper]})],
    [namespace+':instance-manual-results-v1:'+JSON.stringify(projectId),JSON.stringify({records:[result]})],
    [workspaceEditorDraftKey(namespace,'judgment',[projectId,paper.id,'one']),JSON.stringify({base:'1',text:JSON.stringify(draft)})]];
  const extras={version:3,annotations:[[studyKey(namespace,projectId),JSON.stringify(await ledger.save(draft,options))]],pdfBundle:null};
  const loaded=await inspectRecovery(recoveryBody(namespace,entries,extras),namespace);
  assert.equal(loaded.summary.judgments,1);assert.equal(loaded.summary.drafts,1);
  entries[1][1]=JSON.stringify({records:[]});
  await assert.rejects(inspectRecovery(recoveryBody(namespace,entries,extras),namespace),/REPLY_CHANGED/);
});

test('a proposed plan binds the paper, selected text and exact question',async()=>{
  const { composeWorkbenchPlanText, assertWorkbenchExecutionSource }=await import('../src/workbench-model-execution.mjs');
  const {document}=fixture();
  const basis={range:selectStudyPages(document,'1,5').range,upstream:[],revision:null,
    planTitle:'样本',question:'仅讨论比较口径。'};
  const text=composeWorkbenchPlanText(basis,document.text,true);
  assert.match(text,/仅讨论比较口径。/);
  assert.match(text,/methods/);assert.doesNotMatch(text,/Table/);
  const row={mode:'plan',input:{text},basis,includeDocument:true,documentSha256:document.sha256};
  const source={paperTitle:'样本',documentText:document.text,documentSha256:document.sha256,pdfText:document.pdfText};
  assert.doesNotThrow(()=>assertWorkbenchExecutionSource(row,source));
  assert.throws(()=>assertWorkbenchExecutionSource(row,{...source,paperTitle:'另一本'}));
  assert.throws(()=>assertWorkbenchExecutionSource({...row,basis:{...basis,question:'改变了问题'}},source));
  assert.throws(()=>composeWorkbenchPlanText({...basis,question:'x'.repeat(2501)},document.text,true));
  assert.throws(()=>composeWorkbenchPlanText({...basis,question:'   '},document.text,true));
});
