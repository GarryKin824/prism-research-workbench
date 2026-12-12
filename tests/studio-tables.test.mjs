import test from 'node:test';
import assert from 'node:assert/strict';
import {tableCandidates,locateLayoutText} from '../src/study-tables.mjs';
import {projectPageLayout,validPageLayout} from '../src/pdf-intake/layout.mjs';
import {validInspection,validFinal,SCHEMA,EXECUTOR} from '../src/pdf-intake/protocol.mjs';

const viewport={width:612,height:792,rotation:0,convertToViewportPoint:(x,y)=>[x,792-y]};
const run=(str,x,y,width=str.length*4)=>({str,transform:[8,0,0,8,x,y],height:8,width,dir:'ltr'});
const regression=[
  run('Table 4. Regression',36,709),...[147,254,360,469].map((x,i)=>run('('+(i+1)+')',x,694)),
  run('PLD',36,669),run('0',148,669),run('.',152,669,2),run('890',154,669),run('***',166,669),
  run('0.962***',361,669),run('(9.859)',148,656),run('(9.783)',361,656),
  run('PLR',36,644),run('1.088***',255,644),run('1.213***',470,644),
  run('Note: t-statistic in parentheses',36,630),
];
test('the holes in a four-column table stay empty and literal notes stay attached',()=>{
  const layout=projectPageLayout({items:regression.toReversed()},viewport);
  assert(validPageLayout(layout));
  const [table]=tableCandidates(layout).tables;
  assert.deepEqual(table.rows.map(r=>r.values),[
    ['PLD','0.890***',null,'0.962***',null],
    [null,'(9.859)',null,'(9.783)',null],
    ['PLR',null,'1.088***',null,'1.213***'],
  ]);
  assert.equal(table.context[0].text,'Note: t-statistic in parentheses');
});
test('unresolved geometry is not interpreted as a column and oversized layouts leave no partial output',()=>{
  const layout=projectPageLayout({items:[...regression,run('Spans two columns',146,682,150)]},viewport);
  assert.equal(tableCandidates(layout).tables[0].rows[0].values,null);
  assert.equal(projectPageLayout({items:regression},{...viewport,rotation:90}),null);
  assert.equal(projectPageLayout({items:Array(3600).fill(regression[0])},viewport),null);
  assert.equal(validPageLayout({...layout,skipped:-1}),false);
  assert.equal(validPageLayout({...layout,items:[{...layout.items[0],x:NaN}]}),false);
  assert.equal(validPageLayout({...layout,items:[{...layout.items[0],html:'x'}]}),false);
});
test('only a unique matching full printed row can become a verbatim offset',()=>{
  const text='Heading\nPLD   0 . 890 ***   0 . 962 *** \nLost Man: 0 0 0 0\nLost Man: 0 0 0 0\n';
  const find=s=>locateLayoutText({text},{start:8,end:text.length},s);
  const selected=find('PLD 0.890*** 0.962***');
  assert.equal(text.slice(selected.start,selected.end),'PLD   0 . 890 ***   0 . 962 ***');
  for(const wrong of ['0.962***','Lost Man: 0 0 0 0','PLD 0.891*** 0.962***','Heading',''])assert.equal(find(wrong),null);
});
test('browsing an authenticated PDF page is separate from claiming an excerpt',()=>{
  const hash='a'.repeat(64);
  const ref={pdfSha256:hash,textSha256:hash,version:2,viewPage:true,page:1};
  assert(validInspection(ref));
  for (const param of [{start:0},{mapOnly:true},{page:0},{viewPage:false},{page:301}])assert(!validInspection({...ref,...param}));
  const c={requestId:crypto.randomUUID(),sha256:hash,byteLength:32};
  const image={number:1,width:612,height:792,blob:new Blob(['png'],{type:'image/png'}),layout:projectPageLayout({items:regression},viewport)};
  const result={text:'[PDF page 1]\nx',pages:1,pagesRead:1,truncated:false,ocrPerformed:false,actualExecutor:EXECUTOR,
    pageSpans:[{page:1,start:13,end:14}],pageImage:image};
  const check=(q,s=ref)=>validFinal({schema:SCHEMA,type:'FINAL',...c,code:'OK',result:{...result,pageImage:q}},c,s);
  assert(check(image));assert(check({...image,layout:null}));
  assert(!check({...image,number:2}));assert(!check({...image,layout:[]}));
  assert(!check(image,{...ref,viewPage:undefined,start:13,end:14}));
});
