import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../src/study-core.mjs';
import {createWorkspaceEditorDrafts} from '../src/workspace-recovery-client.mjs';
const paper={id:'p',title:'一篇论文',metadata:{authors:['甲','乙'],year:2021,doi:'10.1111/one',publication:'Journal'}};
const other={id:'q',title:'不要导出这一篇'};
const row=(paper,id,value,ready=true)=>({
  draft:{...s.newStudyDraft({paper,question:'研究问题',id}),judgment:value,confirmed:ready,relation:'condition',
    measure:{outcome:'MWMT',value:'2.7',unit:'°C',uncertainty:'2.0–3.4',location:'表 2',window:'夏季',
      population:'A',comparison:'对照',design:'BACI'},
    reason:'同一流域的对照',evidence:[{quote:'未分享的大段原文',source:{sha256:'h',start:3,end:8}}]},
  ready,checks:[{status:'verified',pages:[12,13]}],
});
const item=row(paper,'d','已选判断 & <measure>');const hidden=row(other,'e','不要导出的草稿',false);
const output=s.shareStudy({rows:[item,hidden],papers:[paper,other]});
test('previews are a shared allowlist of adopted, current evidence for editable and spreadsheet exports',async()=>{
  assert.equal(output.count,1);assert.equal(output.papers,1);assert.equal(output.skipped,1);
  const md=s.studyMarkdown(output);const csv=s.studyCsv(output);
  const docx=s.studyDocx(output);const body=await docx.text();
  for(const data of [md,csv,body]){
    for(const cell of ['已选判断','2.7','12–13','表 2','10.1111/one'])assert(data.includes(cell),cell);
    assert.doesNotMatch(data,/不要导出|未分享/);
  }
  assert.match(body,/&amp; &lt;measure&gt;/);
  assert.equal(body.slice(0,2),'PK');
  assert(md.indexOf('已选判断')<md.indexOf('引用文献'));
  assert.doesNotMatch(md,/<measure>/);
  assert.equal(s.shareStudy({rows:[{...item,checks:[{status:'pending'}]}],papers:[paper]}).count,0);
  assert.throws(()=>s.studyDocx({count:0}),/NO_CONFIRMED/);
});
test('spreadsheet formula prefixes, raw active Markdown and machine file paths are excluded',()=>{
  const row2=row(paper,'x','=1+2\n![hi](https://example.invalid)\nC:\\Test\\private.pdf');
  const printable=s.shareStudy({rows:[row2],papers:[paper]});
  assert.match(s.studyCsv(printable),/"'=1\+2/);
  assert.doesNotMatch(JSON.stringify(printable),/private\.pdf/);
  assert(!s.studyMarkdown(printable).includes('![hi]'));
});
test('measurement hints compare sign, unit, digits and labels against selected quotes only',()=>{
  const check=s.checkQuantities({value:'+5.7% -0.2',uncertainty:'标准误 1.589',unit:'百分点'},
    [{quote:'5 . 7  0.2  t-statistic 1.589 �'}]);
  assert.deepEqual(new Set(check.hints.map(v=>v.type)),new Set(['unit','sign','glyph','statistic']));
  assert.deepEqual(s.checkQuantities({value:'0.890',uncertainty:'9.859'},[{quote:'0 . 890 *** (9 . 859)'}]).hints,[]);
  const b=structuredClone(item);
  b.draft.measure.value='2.8';b.draft.measure.uncertainty='1.8–3.8';
  assert.equal(s.compareJudgments([item,b]).kind,'disputed');
  b.draft.measure.design='情景预测';
  assert.match(s.comparisonText([item,b]),/设计与估计方法不同/);
});
test('draft recovery is scoped to the same project, paper and judgment',()=>{
  const entries=new Map();
  const storage={get length(){return entries.size},key:i=>Array.from(entries.keys())[i],getItem:key=>entries.get(key)??null,
    setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
  const drafts=createWorkspaceEditorDrafts(storage,'local',new Map());
  const d=s.newStudyDraft({paper,id:'id'});
  drafts.write('judgment',['project','p','id'],'0',JSON.stringify(d));
  assert.equal(s.draftList(drafts.pendingJudgments('project'),s.readStudyDraft)[0].draft.id,'id');
  assert.deepEqual(drafts.pendingJudgments('proj'),[]);
  drafts.write('judgment',['project','p','id'],'0',null);
  assert.deepEqual(drafts.pendingJudgments('project'),[]);
});
test('a development return, historical cut-off and a later work result remain distinct',()=>{
  const item={execution:{input:{execution:{platform:'codex'}},reply:{finish:'max-tokens'}}};
  const view=s.studyResultState(item,'historical',{decision:'returned',reason:'【开发验收】数值需补证'});
  assert(view.partial&&view.test&&view.provider==='Codex');
  assert.match(view.reviewLabel,/退回/);
  assert.equal(s.studyResultState(null,'unknown').canCheck,false);
  const parts=s.resultSentences('温度为 2.8°C。The result was 2.7. See Fig. 2.');
  assert.equal(parts.length,3);
  const candidates=s.quoteCandidates('same',{text:'123same abc same'});
  assert.deepEqual(candidates.map(x=>x.start),[3,12]);
});
