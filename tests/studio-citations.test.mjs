import {test} from 'node:test';
import assert from 'node:assert/strict';
import {suggestStudyCitation,citationNotes,matchingCitations} from '../src/study-citations.mjs';
import {createBibliographyNotesController} from '../src/bibliography-notes-core.mjs';

function firstPage(text) {
  return {text:text+'\nDOI: 10.1016/second-page',pdfText:{pageSpans:[{page:1,start:0,end:text.length}]}};
}

test('the printed citation stops at the references and records explicit fields only',()=>{
  const doc=firstPage('Citation: Tan L, Torres K (2023) Title\nof a study. PLOS ONE 18(1):\ne0123456. https://doi.org/10.1371/journal.\npone.0123456\nReferences\nDOI: 10.1212/not-current');
  const original=structuredClone(doc);
  const {fields,ambiguous,firstPage:raw}=suggestStudyCitation(doc);
  assert.deepEqual(fields,{authors:['Tan L','Torres K'],title:'Title of a study',year:2023,doi:'10.1371/journal.pone.0123456'});
  assert.equal(ambiguous,false);assert.doesNotMatch(raw,/second-page/);
  assert.deepEqual(doc,original);
  assert.equal(suggestStudyCitation(firstPage('Spring 2013\nSmith (1998)\nNo named identifier')),null);
  assert.equal(suggestStudyCitation({text:'No pages'}),null);
  assert.equal(suggestStudyCitation({...doc,text:'Too short'}),null);
});

test('multiple first-page identifiers remain unresolved, duplicate links are one suggestion',()=>{
  const doc=firstPage('Published online: Jan 1, 2012\nDOI: 10.1200/X\nhttps://doi.org/10.1200/y.');
  const guess=suggestStudyCitation(doc);
  assert.deepEqual(guess.fields,{year:2012});assert.equal(guess.ambiguous,true);
  const linked=suggestStudyCitation(firstPage('PLOS ONE 18(1): e1234567. https://doi.org/10.1371/journal.pone.1234567\nFiles (DOI:\n10.1500/A.B/FILES).'));
  assert.deepEqual(linked.candidates.map(({doi,inCitation})=>[doi,inCitation]),[
    ['10.1371/journal.pone.1234567',true],['10.1500/a.b/files',false],
  ]);
  assert.equal(linked.fields.doi,undefined);
  assert.deepEqual(suggestStudyCitation(firstPage('DOI: 10.1200/X\nhttps://doi.org/10.1200/x.')).fields,{doi:'10.1200/x'});
});

test('bibliography revisions keep their scope, stale identifiers and personal notes stay out of reading copies',async()=>{
  const namespace='reading-test',map=new Map();
  const paper={id:'water',title:'First',source:'file',metadata:{authors:[]}};
  const store={getStorageKey:()=>namespace,assertCurrentStorage(){},getSnapshot:()=>({papers:[paper]})};
  const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  const ctl=createBibliographyNotesController({store,storage,withLock:(_,fn)=>fn(),checkScope:async()=>{}});
  const fields={title:'Shared',authors:['Tan L'],year:2022,doi:'10.1200/x',tags:['private-tag'],note:'private-sentinel'};
  await ctl.load({projectId:'',paperId:paper.id});
  await ctl.save(ctl.preview(fields));
  const read=(id,p=paper,allowShared=true)=>citationNotes(storage.getItem(ctl.key),namespace,id,[p],{allowShared});
  assert.deepEqual(read('r',paper,false),[]);
  assert.equal(read('r')[0].shared,true);
  await ctl.load({projectId:'r',paperId:paper.id});
  await ctl.save(ctl.preview({...fields,title:'Local'}));
  await ctl.save(ctl.preview({...fields,title:'Local v2'}));
  const rows=read('r');
  assert.equal(rows[0].version,2);assert.equal(rows[0].title,'Local v2');
  assert.equal(read('elsewhere')[0].title,'Shared');
  assert.doesNotMatch(JSON.stringify(rows),/private-|Local"/);
  assert.deepEqual(matchingCitations(rows,[paper],[]),[]);
  assert.deepEqual(matchingCitations(rows,[paper],['water']),rows);
  const changed=read('r',{...paper,title:'Another paper'});
  assert.equal(changed[0].changed,true);
  assert.deepEqual(matchingCitations(changed,[paper],['water']),[]);
  assert.equal(paper.title,'First');
  assert.throws(()=>citationNotes('invalid',namespace,'r',[paper]));
});
