import {argumentLinkKey,ARGUMENT_FIELDS,ARGUMENT_MAX_LINKS} from './research-argument.mjs';
import {currentJudgments,studySourceMatches,studyNotebook} from './study-notebook.mjs';
import {createReadingEvidence} from './reading-evidence.mjs';

// An argument references real, saved project excerpts. Never substitute a
// similarly worded passage or insert private judgment-only captures by ID.
export function prepareArgumentLinks(items,papers,ledgers) {
  const lifted=new Map(),seen=new Set();
  const title=new Map(papers.map(p=>[p.id,p]));
  const skipped={unavailable:0,private:0,duplicate:0,overLimit:0};
  for(const {draft} of items){
    const p=title.get(draft.paperId),saved=ledgers.get(draft.paperId);
    if(!draft.confirmed||!p||!Array.isArray(saved)){skipped.unavailable+=draft.evidence.length;continue}
    for(const e of draft.evidence) {
      if(!studySourceMatches(e,p)){skipped.unavailable++;continue}
      const record=saved.find(r=>r.id===e.id&&r.createdAt===e.createdAt&&r.quote===e.quote
        &&r.source.sha256===e.source.sha256&&r.source.start===e.source.start&&r.source.end===e.source.end
        &&r.source.pdfOriginal?.sha256===e.source.pdfOriginal?.sha256&&studySourceMatches(r,p));
      if(!record){skipped.private++;continue}
      const link={paperId:p.id,title:p.title,record,relation:'other',note:''};
      const id=argumentLinkKey(link);
      if(seen.has(id)){skipped.duplicate++;continue}
      seen.add(id);
      if(lifted.size>=ARGUMENT_MAX_LINKS){skipped.overLimit++;continue}
      lifted.set(id,link);
    }
  }
  return {links:[...lifted.values()],skipped};
}

export async function studyArgumentGroups({namespace,projectId,storage,currentPapers,isCurrent}) {
  const book=await studyNotebook({namespace,projectId,storage}).read();
  if(!isCurrent())return [];
  const rows=currentJudgments(book).filter(r=>r.draft.confirmed);
  const groups=new Map(),saved=new Map();
  const ids=new Set(currentPapers().map(p=>p.id));
  for(const row of rows) {
    const {question,paperId}=row.draft;
    if(!ids.has(paperId))continue;
    if(!groups.has(question))groups.set(question,[]);
    groups.get(question).push(row);
    if(!saved.has(paperId)){
      const source=createReadingEvidence({scope:{namespace,projectId,paperId},storage});
      const ledger=await source.read().catch(()=>null);
      if(!isCurrent())return [];
      saved.set(paperId,ledger?.excerpts);
    }
  }
  const papers=currentPapers();
  return [...groups].map(([question,items])=>({
    question,items,tooLong:question.length>ARGUMENT_FIELDS.question,...prepareArgumentLinks(items,papers,saved),
  })).sort((a,b)=>b.items.at(-1).savedAt.localeCompare(a.items.at(-1).savedAt));
}
