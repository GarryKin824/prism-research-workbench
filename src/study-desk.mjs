// This is a short-lived local navigation index. It neither writes research
// records nor decides whether an execution, quote or review is valid.
import {currentJudgments,RELATIONS} from './study-notebook.mjs';

export function deskEntries({papers,project,book,drafts=[],workflows=[],results=[],requests=[],reviews=[],readDraft=()=>null}) {
  const titles=new Map(papers.map(p=>[p.id,p.title]));
  const items=[];
  const add=(kind,paperId,label,text,more={},context='')=>{
    if(!titles.has(paperId))return;
    const title=titles.get(paperId);
    items.push({kind,projectId:project.id,paperId,title,label,text,...more,
      search:[label,title,text,context].join(' ').normalize('NFKC').toLowerCase()});
  };
  const graphs=new Map();
  for(const flow of workflows) {
    const paperId=flow.sourcePaperId;
    if(project.id!==flow.projectId||!titles.has(paperId))continue;
    const graph=JSON.parse(flow.versions.at(-1)).state.graphs.at(-1);
    const flowIds=[project.id,paperId,flow.id];
    graphs.set(flow.id,{paperId,graph});
    const draft=readDraft('question',flowIds);
    const hasQuestion=draft?.base===JSON.stringify([flow.projectRevisionSha256,flow.sourceSha256]);
    const question=hasQuestion?draft.text:project.goal;
    if(question)add('question',paperId,hasQuestion?'本篇问题':'项目目标',question,{instanceId:flow.id,view:'planning'});
    if(readDraft('flow',flowIds))add('plan',paperId,'步骤草稿','继续编辑研究计划',{instanceId:flow.id,view:'planning'});
    for (const node of graph.nodes) {
      const local=readDraft('result',[...flowIds,node.id]);
      if(local?.text){
        try {
          const content=JSON.parse(local.text);
          if(content.text&&content.target?.nodeId===node.id&&content.target.instanceId===flow.id)
            add('response-draft',paperId,'未提交答复',node.name,{view:'execution',instanceId:flow.id,nodeId:node.id},content.text);
        } catch { /* The editor diagnoses an invalid draft when opened. */ }
      }
    }
  }
  const saved=new Set(results.map(r=>r.execution?.input.requestId).filter(Boolean));
  const last=new Set();
  for(const record of [...requests].reverse()){
    const {requestId,target:t}=record.input;
    const entry=graphs.get(t.instanceId);
    if(t.projectId!==project.id||entry?.paperId!==t.paperId)continue;
    const route={instanceId:t.instanceId,nodeId:t.nodeId,mode:record.mode,requestId,
      view:['discussion','plan'].includes(record.mode)?'planning':'execution'};
    const node=entry.graph.nodes.find(n=>n.id===t.nodeId);
    const title=({plan:'研究计划',discussion:'指令讨论'})[record.mode]||node?.name||'先前版本';
    const group=JSON.stringify([t.instanceId,t.nodeId,record.mode]);
    const first=!last.has(group);last.add(group);
    if(['pending','unknown'].includes(record.state))
      add('uncertain',t.paperId,'请求待查回',title,route,requestId);
    else if(first&&record.state==='returned'&&record.mode==='step'&&t.graphSha256===entry.graph.sha256&&!saved.has(requestId))
      add('returned',t.paperId,'答复待保存',title,route,requestId);
  }
  for(const draft of drafts)add('draft',draft.paperId,'判断草稿',draft.judgment||draft.question||draft.anchor?.quote||'尚未写完的判断',
    {id:draft.id,view:'notebook'},draft.question);
  const rows=book?currentJudgments(book):[];
  for(const row of rows){
    const d=row.draft;
    add(d.confirmed?'adopted':'judgment',d.paperId,d.confirmed?'已采纳判断':'判断待核对',d.judgment,
      {id:d.id,revision:row.revision,view:'notebook',at:row.savedAt},
      [d.question,d.reason,RELATIONS[d.relation],...Object.values(d.measure)].join(' '));
  }
  const anchored=new Set(rows.map(r=>r.draft.anchor?.id));
  for(const record of [...results].reverse()){
    const t=record.binding.target;
    if(t.projectId!==project.id||graphs.get(t.instanceId)?.paperId!==t.paperId)continue;
    const review=reviews.findLast(item=>item.upstream.some(r=>r.id===record.id&&r.sha256===record.sha256));
    const revised=results.some(r=>r.execution?.basis?.revision?.original.id===record.id);
    const pending=review?.decision==='returned'&&review.binding.reviewTarget===t.nodeId&&!revised&&
      review.binding.target.graphSha256===graphs.get(t.instanceId).graph.sha256;
    if(pending)add('revision',t.paperId,'待返修',review.reason||'查看退回意见',
      {view:'execution',instanceId:t.instanceId,nodeId:t.nodeId,at:review.createdAt});
    add(anchored.has(record.id)||revised?'record':'answer',t.paperId,
      record.execution?.reply.finish==='max-tokens'?'已保存部分答复':'已保存答复',record.text,
      {id:record.id,view:'saved',at:record.createdAt},[record.execution?.basis?.question,record.execution?.input.requestId].join(' '));
  }
  return items;
}

const priority=['uncertain','response-draft','returned','plan','draft','revision','judgment','answer','adopted'];
export function nextDeskItem(items,paperId) {
  for(const kind of priority){
    const found=items.filter(r=>r.paperId===paperId&&r.kind===kind)
      .sort((a,b)=>(b.at||'').localeCompare(a.at||''));
    if(found.length)return found[0];
  }
  return null;
}
export function findDeskItems(items,text,paperId) {
  const terms=text.normalize('NFKC').toLowerCase().split(/\s+/u).filter(Boolean);
  if(!terms.length||terms.length>24)return [];
  return items.filter(row=>terms.every(t=>row.search.includes(t))).sort((a,b)=>
    Number(b.paperId===paperId)-Number(a.paperId===paperId)||(b.at||'').localeCompare(a.at||''));
}
