import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../src/study-core.mjs';

test('switching group order preserves both signs and the scale reported by the researcher',()=>{
  const turn=(value,type='proportion',left='A',right='B')=>s.differenceDirection({value,type,left,right});
  assert.deepEqual(turn('−0.057'),{forward:'A − B = −0.057（−5.7 个百分点）',reverse:'B − A = +0.057（+5.7 个百分点）'});
  assert.equal(turn('5.70','points').reverse,'B − A = −5.70 个百分点');
  assert.equal(turn('-.00035').reverse,'B − A = +0.00035（+0.035 个百分点）');
  assert.equal(turn('1').forward,'A − B = +1（+100 个百分点）');
  assert.equal(turn('0').reverse,'B − A = 0（0 个百分点）');
  assert.equal(turn('-2.70','gap').forward,'A − B = −2.70');
  for(const input of [['.057','coefficient'],['.22','%'],['-1.001'],['100.000001','points'],
    ['1e-2'],['0.01+0.02'],['-.1','gap','X','X '],['1.56','odds']]){
    assert.ok(turn(...input).reason);
    assert.equal(turn(...input).reverse,undefined);
  }
});

test('selected text triggers specific questions without automatic correction or a verdict',()=>{
  const check=(judgment,quote)=>{
    const draft={judgment,evidence:[{quote}]},old=structuredClone(draft);
    const hints=s.claimChecks(draft); assert.deepEqual(draft,old);
    return hints.map(h=>h.code);
  };
  const text='There was no significant change in summer. No data were collected before treatment in fall or winter.';
  assert.deepEqual(check('所有季节前后无效应。',text),['zero','baseline']);
  assert.deepEqual(check('夏季未检出显著变化。秋冬缺基期，无法做前后比较。',text),[]);
  assert.deepEqual(check('提高 5.7 个百分点','Logit estimates and t-statistics'),['coefficient']);
  assert.deepEqual(check('提高 5.7 个百分点','Logit estimates: average marginal effects'),[]);
  assert.deepEqual(check('样本证明发生了变化。','Our observational design'),['causality']);
  assert.deepEqual(check('没有差异',''),[]);
});

test('link parallel reports to their separate source excerpts and retain both intervals in all public formats',async()=>{
  const paper={id:'p',title:'Stream temperatures'};
  const evidence=['text','table'].map(id=>({id,quote:'do-not-share',source:{sha256:'doc'}}));
  const base={...s.newStudyDraft({paper,question:'夏季变化？',id:'draft'}),judgment:'两处估计略有差异。',relation:'condition',evidence,confirmed:true};
  const first={...s.emptySourceNote('text'),role:'estimate',unit:'°C',value:'2.8',uncertainty:'1.8–3.8'};
  const other={...s.emptySourceNote('table'),role:'conflict',unit:'°C',value:'2.7',uncertainty:'2.0–3.4'};
  const draft=s.annotateClaim(base,'reported',[other,first]);
  const row={draft,ready:true,checks:[{status:'verified',pages:[11]},{status:'verified',pages:[12]}]};
  assert.equal(s.measurementDiverges(draft),true);
  assert.deepEqual(s.claimChecks(draft).map(h=>h.code),['values']);
  assert.ok(s.validClaimNotes(draft.annotations,evidence));
  assert.throws(()=>s.annotateClaim(base,'reported',[first,first]));
  assert.throws(()=>s.annotateClaim(base,'reported',[{...other,id:'stranger'}]));
  assert.throws(()=>s.annotateClaim(base,'other',[other]));
  assert.throws(()=>s.annotateClaim(base,'reported',[{...first,unit:'x'.repeat(301)}]));
  const result=s.shareStudy({rows:[row],papers:[paper]});
  for(const body of [s.studyMarkdown(result),s.studyCsv(result),await s.studyDocx(result).text()]){
    assert.match(body,/论文报告/);
    assert.match(body,/第 11 页 · 作者结果 · 2\.8 °C · 1\.8–3\.8/);
    assert.match(body,/第 12 页 · 不同报告 · 2\.7 °C · 2\.0–3\.4/);
    assert.doesNotMatch(body,/do-not-share|2\.75/);
  }
  assert.equal(base.annotations,undefined);
});
