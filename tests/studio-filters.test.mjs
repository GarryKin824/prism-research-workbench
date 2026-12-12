import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visibleComparisonCsv,emptyFields,FIELDS} from '../src/comparison-core.mjs';
import {createComparisonController} from '../src/comparison-controller.mjs';
import {exportVisibleReading} from '../src/reading-evidence.mjs';

const sample=(name,secret)=>({source:{title:name},paperId:name,fields:{...emptyFields(),
  data:{status:'manual',text:secret,evidence:[]},findings:{status:'ai_unverified',text:'=2+2',evidence:[
    {sourceLabel:'Appendix',locator:'Table 2',quote:'Evidence "direct"'}]}}});
test('filtered outputs preserve order and omit hidden papers, private records and hidden columns',()=>{
  const a=sample('A','internal-a'),b=sample('B','internal-b'),c=sample('C','internal-c');
  const s=visibleComparisonCsv([a,b,c],[b,a],['findings']);
  assert(s.indexOf('"B"')<s.indexOf('"A"'));
  assert(!s.includes('internal'));assert(!s.includes('"C"'));
  for(const t of ["'=2+2",'AI 待验证','Appendix','""direct""'])assert(s.includes(t));
  assert.throws(()=>visibleComparisonCsv([a,c],[b],['findings']),/EXPIRED/);
  assert.throws(()=>visibleComparisonCsv([a],[a,a],FIELDS));
  assert.throws(()=>visibleComparisonCsv([a],[a],['other']));
  assert.throws(()=>visibleComparisonCsv([a],[{...a,stale:true}],FIELDS));
});

test('the filtered controller re-reads the authoritative snapshot, and preserves all columns in the archival file',async()=>{
  const papers=['AAA','BBB'].map(name=>({title:name,id:name}));
  const store={getStorageKey:()=>'test',assertCurrentStorage(){},getSnapshot:()=>({papers})};
  const c=createComparisonController({store,storage:{getItem:()=>null}});
  await c.initialize();
  const {rows}=await c.snapshot();
  const csv=await c.exportVisible([rows[1]],['findings']);
  assert(csv.includes('BBB')&&!csv.includes('AAA'));
  assert((await c.exportData('csv')).includes('AAA'));
  papers[1].title='CCC';
  await assert.rejects(()=>c.exportVisible([rows[1]],['findings']),/EXPIRED/);
});

test('judgments-only does not reinsert a hidden quotation or local ID',()=>{
  const data={papers:[{title:'One paper',paperId:'private-id',readable:true,excerpts:[
    {record:{quote:'raw statement',judgment:'short note',source:{filename:'private.pdf'}},sourceCheck:{status:'verified',pages:[8,9]}},
    {record:{quote:'newer page',judgment:'another note'},sourceCheck:{status:'pending',reason:'missing'}},
  ]}]};
  const user=exportVisibleReading(data,{judgmentsOnly:true});
  assert.match(user,/short note/);assert.match(user,/8、9/);assert.match(user,/出处待核对/);
  assert.doesNotMatch(user,/raw statement|private|newer page/);
  assert.match(exportVisibleReading(data),/raw statement/);
  assert.throws(()=>exportVisibleReading({papers:[]}));
  assert.throws(()=>exportVisibleReading({papers:[{...data.papers[0],readable:false}]}));
});

import {prepareArgumentLinks} from '../src/study-argument-seeds.mjs';
import {makeReadingDraft} from '../src/reading-evidence.mjs';

test('a new argument uses only exact project records and never promotes a prior judgment to a conclusion',()=>{
  const doc={text:'copy copy',filename:'copy.txt',sha256:'c'.repeat(64)};
  const now='2026-01-01T00:00:00.000Z';
  const paper={id:'p',title:'Title',document:doc};
  const record={...makeReadingDraft(doc,{start:5,end:9},'r',now),savedAt:now};
  const other={...makeReadingDraft(doc,{start:0,end:4},'other',now),savedAt:now};
  const row={draft:{paperId:'p',confirmed:true,judgment:'My interpretation',evidence:[record,other]}};
  const ledgers=new Map([['p',[record]]]);
  const result=prepareArgumentLinks([row,row],[paper],ledgers);
  assert.equal(result.links.length,1);
  assert.equal(result.links[0].record.source.start,5);
  assert.equal(result.links[0].relation,'other');
  assert.equal(result.links[0].note,'');
  assert.equal(result.skipped.private,2);
  assert.equal(result.skipped.duplicate,1);
  assert.equal(prepareArgumentLinks([row],[{...paper,document:{...doc,sha256:'d'.repeat(64)}}],ledgers).links.length,0);
  assert.equal(prepareArgumentLinks([row],[paper],new Map([['p',[{...other,id:'r'}]]])).links.length,0);
  assert.equal(prepareArgumentLinks([{draft:{...row.draft,confirmed:false}}],[paper],ledgers).links.length,0);
});
