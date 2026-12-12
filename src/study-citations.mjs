import {bibliographyOrigin,parseBibliographyNotes} from './bibliography-notes-core.mjs';

const plain=text=>text.replace(/\s+/gu,' ').trim();
const namedDoi=/(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi\s*[:：]\s*)(10\.\d{4,9}\/[a-z0-9_.:()/-]+)/giu;

// Treat the first printed page as a suggestion, not an authority. In particular,
// don't scavenge a year from an arbitrary reference list or guess an author
// by joining nearby capitalized tokens.
export function suggestStudyCitation(document) {
  const page=document?.pdfText?.pageSpans?.find(p=>p.page===1);
  if(!page||!Number.isSafeInteger(page.start)||page.start<0||!Number.isSafeInteger(page.end)
      ||page.end<=page.start||page.end>document.text.length)return null;
  const raw=document.text.slice(page.start,Math.min(page.end,page.start+18000));
  const body=raw.split(/(?:^|\n)\s*(?:References|Bibliography|参考文献)\s*(?:\n|$)/iu)[0];
  const clean=body.replace(/(10\.1371\/journal\.)\s*\n\s*(?=[a-z]{3,12}\.\d{7}\b)/giu,'$1');
  const matches=new Map();
  for(const found of clean.matchAll(namedDoi)) {
    let doi=found[1].replace(/[.:]+$/u,'');
    while(doi.endsWith(')')&&doi.split(')').length>doi.split('(').length)doi=doi.slice(0,-1);
    doi=doi.toLowerCase();
    if(doi.length>300||!/[a-z\d]$/iu.test(doi.replace(/\)+$/u,'')))continue;
    const quote=plain(clean.slice(Math.max(0,found.index-86),found.index));
    const inCitation=/\bPLOS\s+(?:ONE|[a-z ]+?)\s+\d+\s*\(.{0,24}\):\s*e\d+\.\s*$/iu.test(quote);
    if(!matches.has(doi)||inCitation)matches.set(doi,{doi,quote,inCitation});
  }
  const identifiers=Array.from(matches.keys());
  const fields={};
  const block=plain(clean).match(/\bCitation\s*:\s*([^()\n]{2,530}?)\s*\(((?:19|20)\d{2})\)\s+(.{5,500}?)\.\s+PLOS\s+(?:ONE|[a-z ]+?)\s+\d+\s*\(/iu);
  if(block) {
    fields.title=plain(block[3]);
    fields.year=Number(block[2]);
    const names=block[1].split(',').map(plain);
    if(names.length<=20&&names.every(n=>n.length>=2&&n.length<130&&!/[@\d]|et al\./iu.test(n)))fields.authors=names;
  } else {
    const printed=plain(clean).match(/(?:^|\s)(?:Published(?: online)?|出版日期|发表日期)\s*[:：]\s*(?:(?:\d{1,2}\s+)?[a-z]{3,10}(?:\s+\d{1,2})?,?\s+)?((?:19|20)\d{2})\b/iu);
    if(printed)fields.year=Number(printed[1]);
  }
  if(identifiers.length===1)fields.doi=identifiers[0];
  if(!Object.keys(fields).length&&!identifiers.length)return null;
  return {fields,ambiguous:identifiers.length>1,candidates:[...matches.values()].slice(0,8),firstPage:raw};
}

export function citationNotes(raw,namespace,projectId,papers,{allowShared=false}={}) {
  const notes=parseBibliographyNotes(raw,namespace).records;
  const rows=[];
  for(const paper of papers) {
    const match=scope=>notes.find(r=>r.projectId===scope&&r.paperId===paper.id);
    const record=match(projectId)??(allowShared&&projectId?match(''):null);
    if(!record)continue;
    const {version,origin,fields}=record.revisions.at(-1);
    const shared=!record.projectId;
    if(origin!==bibliographyOrigin(paper)){
      rows.push({paperId:paper.id,version,shared,changed:true});continue;
    }
    // Only the four citation fields may be used in a reading manuscript.
    // Tags and personal corrections must not reach the shared document.
    const {title,authors,year,doi}=fields;
    rows.push({paperId:paper.id,version,shared,changed:false,title,authors,year,doi});
  }
  return rows;
}

export function matchingCitations(verified,papers,ids) {
  const selected=new Set(ids);
  const byId=new Map(papers.map(p=>[p.id,p]));
  return verified.filter(row=>selected.has(row.paperId)&&byId.has(row.paperId)&&!row.changed);
}
