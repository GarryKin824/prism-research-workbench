import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {pdfReadingSections,readingBlocks,pdfReadingSelection,readingMarks} from '../src/study-reader.mjs';

test('display blocks and headings reference the untouched UTF-16 source',()=>{
  const text='RESEARCH ARTICLE \nStudy of river-side\nconditions around towns \r\nA. River, B. Coast\nAbstract \nA claim.  \nOne more.\n\n2. 研究设计\n方法与边界\nTable 1. Field comparison\nA   1   2   3   4\n';
  const blocks=readingBlocks(text,{firstPage:true,title:'Study of river-side conditions around towns'});
  assert.equal(blocks.map(b=>text.slice(b.start,b.end)).join(''),text);
  assert.equal(blocks[1].type,'title');
  assert.equal(blocks.at(-1).type,'values');
  const content='XXX'+text;
  const outline=pdfReadingSections({text:content,pdfText:{pageSpans:[{page:5,start:3,end:content.length}]}});
  assert.deepEqual(outline.map(s=>s.text),['Abstract','2. 研究设计']);
  for(const section of outline)assert.equal(content.slice(section.start,section.end),section.text);
  assert.deepEqual(pdfReadingSections(null),[]);
  for (const v of ['\n\n','😺\n\nExample\n',{toString:()=>'*'.repeat(95000)}.toString()]){
    assert.equal(readingBlocks(v).map(b=>v.slice(b.start,b.end)).join(''),v);
  }
});

test('the selected occurrence crosses nested marks and lines without using a search',()=>{
  const w=new JSDOM('<article><h3></h3><p><mark></mark><span></span></p></article><aside>Other text</aside>').window;
  const doc=w.document,article=doc.querySelector('article');
  const [a,b,c]=[...doc.querySelectorAll('h3,mark,span')];
  a.textContent='同一句📚。 \n';
  b.textContent='同一句';
  c.textContent='📚。 \n';
  const text=article.textContent;
  function lookup(start,from,end,to,content=text){
    const selection=w.getSelection(),range=doc.createRange();
    range.setStart(start.firstChild,from);range.setEnd(end.firstChild,to);
    selection.removeAllRanges();selection.addRange(range);
    return pdfReadingSelection(article,content,selection,17);
  }
  assert.deepEqual(lookup(b,0,c,3),{start:25,end:31});
  assert.deepEqual(lookup(a,3,b,2),{start:20,end:27});
  assert.equal(lookup(b,0,c,1),null); // mid-surrogate
  assert.equal(lookup(b,0,c,3,text+'!'),null);
  assert.equal(lookup(b,0,doc.querySelector('aside'),2),null);
  assert.equal(lookup(a,2,a,2),null);
  w.close();
});

test('per-page visual highlights are clipped without changing the saved evidence',()=>{
  const items=[{start:40,end:70},{start:18,end:25},{start:11,end:20},{start:22,end:32},{start:1,end:2}];
  const copy=structuredClone(items);
  assert.deepEqual(readingMarks(items,14,44),[{start:0,end:18},{start:26,end:30}]);
  assert.deepEqual(items,copy);
});
