import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deskEntries,findDeskItems,nextDeskItem} from '../src/study-desk.mjs';

const project={id:'project',goal:'共同问题'};
const paper={id:'p1',title:'水温与疏伐'};
const papers=[paper,{id:'p2',title:'预测分布'}];
const instance={id:'flow',projectId:'project',sourcePaperId:'p1',projectRevisionSha256:'r',sourceSha256:'s',
  versions:[JSON.stringify({state:{graphs:[{sha256:'g',nodes:[{id:'n',name:'核对结果'}]}]}})]};
const target={instanceId:'flow',projectId:'project',paperId:'p1',nodeId:'n',graphSha256:'g'};
const request={state:'returned',mode:'step',reply:{finish:'stop'},input:{requestId:'req',target}};
const answer={id:'original',sha256:'hash',text:'给出一个例子',execution:request,binding:{target}};
const draft={paperId:'p1',id:'draft',judgment:'尚待核对'};
const options={project,papers,workflows:[instance]};
const next=o=>nextDeskItem(deskEntries({...options,...o}),paper.id);

test('only display the highest priority follow-up, leave unknown requests on their original id',()=>{
  const drafts=[draft],requests=[request,{...request,state:'unknown',input:{requestId:'unknown',target}}];
  const item=next({requests,drafts});
  assert.equal(item.kind,'uncertain');assert.equal(item.requestId,'unknown');
  assert.equal(item.instanceId,'flow');assert.equal(item.nodeId,'n');
  assert.equal(next({requests:[request],drafts}).kind,'returned');
  assert.equal(next({requests:[request],results:[answer],drafts}).kind,'draft');
  assert.equal(next({requests:[request],results:[answer]}).kind,'answer');
  assert.equal(next({requests:[{...request,input:{...request.input,target:{...target,graphSha256:'old'}}}]}),null);
  assert.equal(next({requests:[request,{...request,state:'refused'}]}),null);
});
test('only current project records are searched, saved judgments use the newest revision',()=>{
  const value={...draft,measure:{outcome:'MWMT'},question:'比较哪段？',relation:'challenge',confirmed:true};
  const desk=deskEntries({...options,book:{versions:[
    {draft:{...value,judgment:'旧版结论'}},{draft:{...value,judgment:'最新结论'}},
    {draft:{...value,id:'other',paperId:'outside',judgment:'不在当前项目'}}]},
    readDraft:kind=>kind==='question'?{base:'["r","s"]',text:'夏季相对对照'}:null});
  assert.equal(findDeskItems(desk,'反证 ＭＷＭＴ','p1')[0].text,'最新结论');
  assert.equal(findDeskItems(desk,'旧版','p1').length,0);
  assert.equal(findDeskItems(desk,'不在当前项目','p1').length,0);
  assert.equal(findDeskItems(desk,'夏季','p1')[0].view,'planning');
  assert.equal(findDeskItems(desk,'共同问题','p1').length,0);
});
test('a changed question or another project cannot redirect a historical receipt',()=>{
  const rows=deskEntries({...options,readDraft:kind=>kind==='question'?{base:'["old","s"]',text:'旧版问题'}:null,
    requests:[{...request,state:'unknown',input:{...request.input,target:{...target,projectId:'other'}}}]});
  assert.equal(rows.length,1);assert.equal(rows[0].text,project.goal);
});
