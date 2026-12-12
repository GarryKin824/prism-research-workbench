import { validReadingRecord, readingSourceMatches, pdfOriginalAtCapture, checkReadingSources } from './reading-evidence.mjs';
import { validClaimNotes, kindLabel, evidenceLine } from './study-review-aids.mjs';
import { byteLength } from './study-materials.mjs';

export const STUDY_STORE = 'study-judgments-v1';
export const STUDY_SCHEMA = 'prism-study-judgments/v1';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_VERSIONS = 400;
export const RELATIONS = Object.freeze({support:'支持', challenge:'反证', condition:'有条件支持', pending:'待补证'});
export const MEASURES = Object.freeze({
  outcome:'指标与定义', value:'原报数值', uncertainty:'区间或统计量', unit:'单位', comparison:'比较方向与基准',
  population:'样本或研究对象', window:'时期', design:'设计与估计方法', location:'表、列或图注',
  study:'研究标识',sample:'样本标识',
});
const strict = (obj, keys) => !!obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(k=>Object.hasOwn(obj,k));
const bounded = (s,max) => typeof s === 'string' && s.length <= max;
const id = s => bounded(s,300) && !!s.trim();
const sha = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const integer = Number.isSafeInteger;
const fail = message => {throw Error(message);};
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const draftKeys = ['id','base','paperId','title','anchor','question','judgment','reason','relation','evidence','measure','confirmed'];
const sameTarget = (a,b) => a.paperId === b.paperId && a.title === b.title && same(a.anchor,b.anchor);

export function studyKey(namespace,projectId) {
  if (!id(namespace) || !id(projectId)) fail('STUDY_SCOPE');
  return namespace+':'+STUDY_STORE+':'+JSON.stringify(projectId);
}

export function resultSentences(text) {
  // Preserve UTF-16 offsets in the exact reply. Do not normalize its markdown.
  const parts=[];
  for (const match of text.matchAll(/[^\n。！？!?]+[。！？!?]*|[。！？!?]+/gu)) {
    const value=match[0].trim();
    if (!value) continue;
    const start=match.index+match[0].indexOf(value);
    parts.push({start,end:start+value.length,quote:value});
  }
  return parts.flatMap(part=>{
    const sentences=[];
    let cursor=0;
    for(const m of part.quote.matchAll(/\.\s+(?=[A-Z][a-z])/gu)){
      if(/(?:\b(?:[Dd]r|[Pp]rof|[Ff]ig|[Tt]ab|[Nn]o|[Aa]l)|\b[A-Z])$/u.test(part.quote.slice(0,m.index)))continue;
      const start=part.start+cursor,end=part.start+m.index+1;
      sentences.push({start,end,quote:text.slice(start,end)});
      cursor=m.index+m[0].length;
    }
    return [...sentences,{start:part.start+cursor,end:part.end,quote:part.quote.slice(cursor)}];
  });
}

export function resultAnchor(record, part) {
  const {start,end} = part;
  if (!integer(start)||!integer(end)||start<0||end<=start||end>record.text.length
      || record.text.slice(start,end)!==part.quote || !part.quote.trim()) fail('STUDY_REPLY_CHANGED');
  return {id:record.id,sha256:record.sha256,requestId:record.execution?.input.requestId??null,
    start,end,quote:part.quote};
}

export function newStudyDraft({paper,anchor=null,question='',id=globalThis.crypto.randomUUID()}) {
  return {id,base:0,paperId:paper.id,title:paper.title,anchor,question,judgment:'',reason:'',
    relation:'pending',evidence:[],measure:Object.fromEntries(Object.keys(MEASURES).map(key=>[key,''])),confirmed:false};
}

export function readStudyDraft(raw) {
  const x=JSON.parse(raw), a=x?.anchor;
  if(strict(x?.measure,Object.keys(MEASURES).filter(k=>!['study','sample'].includes(k)))) {
    x.measure.study='';x.measure.sample='';
  }
  const annotated=Object.hasOwn(x??{},'annotations');
  if (!strict(x,annotated?[...draftKeys,'annotations']:draftKeys) || !id(x.id) || !integer(x.base) || x.base<0 || x.base>=MAX_VERSIONS
      || !id(x.paperId) || !bounded(x.title,2000) || !x.title.trim()
      || !bounded(x.question,2500) || !bounded(x.judgment,6000) || !bounded(x.reason,2500)
      || typeof x.relation!=='string' || !Object.hasOwn(RELATIONS,x.relation) || typeof x.confirmed!=='boolean'
      || !strict(x.measure,Object.keys(MEASURES)) || !Object.values(x.measure).every(value=>bounded(value,500))
      || !Array.isArray(x.evidence) || x.evidence.length>12 || x.evidence.some(r=>!validReadingRecord(r))
      || new Set(x.evidence.map(r=>r.id)).size!==x.evidence.length
      || annotated&&!validClaimNotes(x.annotations,x.evidence)
      || a!==null && (!strict(a,['id','sha256','requestId','start','end','quote']) || !id(a.id) || !sha(a.sha256)
        || a.requestId!==null&&!id(a.requestId) || !integer(a.start) || !integer(a.end) || a.start<0 || a.end<=a.start
        || a.end>32000 || !bounded(a.quote,32000) || !a.quote.trim() || a.quote.length!==a.end-a.start))
    fail('STUDY_DRAFT_INVALID');
  return x;
}

export function checkStudyBinding(draft, result, scope) {
  if (!draft.anchor) return;
  const target=result?.binding?.target;
  if (!result || target?.projectId!==scope.projectId || target?.namespace!==scope.namespace
      || target?.paperId!==draft.paperId || !same(resultAnchor(result,draft.anchor),draft.anchor))
    fail('STUDY_REPLY_CHANGED');
}
function requireContent(draft) {
  if (!draft.judgment.trim() || !draft.question.trim()) fail('STUDY_EMPTY');
  if (draft.confirmed && (!draft.evidence.length || draft.relation==='pending'
      || draft.anchor && draft.judgment.trim()!==draft.anchor.quote.trim() && !draft.reason.trim())) fail('STUDY_INCOMPLETE');
}
export function readStudyBook(raw, scope, results) {
  const {namespace,projectId}=scope;
  studyKey(namespace,projectId);
  if (raw===null) return {schema:STUDY_SCHEMA,namespace,projectId,versions:[]};
  if (typeof raw!=='string'||byteLength(raw)>MAX_BYTES) fail('STUDY_TOO_LARGE');
  const book=JSON.parse(raw);
  if (!strict(book,['schema','namespace','projectId','versions']) || book.schema!==STUDY_SCHEMA
      || book.namespace!==namespace || book.projectId!==projectId || !Array.isArray(book.versions)
      || book.versions.length>MAX_VERSIONS) fail('STUDY_INVALID');
  const latest=new Map();
  for (const row of book.versions) {
    if (!strict(row,['revision','savedAt','draft']) || !bounded(row.savedAt,24)
        || !Number.isFinite(Date.parse(row.savedAt)) || new Date(row.savedAt).toISOString()!==row.savedAt) fail('STUDY_INVALID');
    const draft=readStudyDraft(JSON.stringify(row.draft)), old=latest.get(draft.id);
    if (draft.base!==(old?.revision??0) || row.revision!==draft.base+1 || old&&!sameTarget(draft,old.draft)) fail('STUDY_CONFLICT');
    requireContent(draft);
    if (results && draft.anchor) checkStudyBinding(draft,results.find(r=>r.id===draft.anchor.id),scope);
    latest.set(draft.id,row);
  }
  return book;
}

export function studySourceMatches(record,paper) {
  const expected=record.source.pdfOriginal;
  return readingSourceMatches(record,paper?.document) && (!expected || pdfOriginalAtCapture(paper)?.sha256===expected.sha256);
}

export function studyNotebook({storage,namespace,projectId}) {
  const scope={namespace,projectId},key=studyKey(namespace,projectId);
  const read=async()=>readStudyBook(await storage.read(key),scope);
  async function save(input,{result,verify,now=new Date().toISOString()}) {
    const draft=readStudyDraft(JSON.stringify(input));
    requireContent(draft);
    checkStudyBinding(draft,result,scope);
    const check=()=>{
      const paper=verify();
      if (paper?.id!==draft.paperId || draft.evidence.some(record=>!studySourceMatches(record,paper))) fail('STUDY_SOURCE_CHANGED');
    };
    check();
    const expected=await storage.read(key), book=readStudyBook(expected,scope);
    const prior=book.versions.findLast(row=>row.draft.id===draft.id);
    if (prior&&same(draft,prior.draft)) return book;
    if ((prior?.revision??0)!==draft.base || prior&&!sameTarget(draft,prior.draft)) fail('STUDY_CONFLICT');
    if (book.versions.length>=MAX_VERSIONS) fail('STUDY_TOO_LARGE');
    book.versions.push({revision:draft.base+1,savedAt:now,draft});
    const next=JSON.stringify(book);
    if (byteLength(next)>MAX_BYTES) fail('STUDY_TOO_LARGE');
    check();
    try {
      if (!await storage.compareAndWrite(key,expected,next,check)) fail('STUDY_CONFLICT');
    } catch (error) {
      if (error.outcome!=='unknown') throw error;
      const after=await storage.read(key).catch(()=>null);
      if (after!==next) fail('STUDY_SAVE_UNKNOWN');
    }
    return book;
  }
  return {key,read,save};
}

export const currentJudgments = book => [...new Map(book.versions.map(row=>[row.draft.id,row])).values()];
export function selectJudgments(book,{papers,term='',confirmedOnly=false,relation=''}={}) {
  const selected=papers ? new Set(papers) : null, keyword=term.trim().toLowerCase();
  return currentJudgments(book).filter(({draft:d})=>(!selected||selected.has(d.paperId))
    && (!confirmedOnly||d.confirmed) && (!relation||d.relation===relation)
    && (!keyword || [d.title,d.question,d.judgment,d.reason,kindLabel(d),...(d.annotations?.notes??[]).map(evidenceLine),...Object.values(d.measure)].join('\n').toLowerCase().includes(keyword)));
}

export function compareJudgments(rows) {
  const keys=['outcome','unit','comparison','population','window','design'];
  const differences=[],missing=[];
  if (rows.length<2) return {kind:'single',differences,missing};
  for (const field of keys) {
    const entries=rows.map(row=>row.draft.measure[field].trim());
    if (entries.includes('')) missing.push(MEASURES[field]);
    if (new Set(entries.filter(Boolean)).size>1) differences.push(MEASURES[field]);
  }
  const values=new Set(rows.map(row=>row.draft.measure.value.trim()).filter(Boolean));
  const intervals=new Set(rows.map(row=>row.draft.measure.uncertainty.trim()).filter(Boolean));
  const repeated=key=>{
    const keys=rows.map(r=>r.draft.measure[key]?.trim()).filter(Boolean);
    return new Set(keys).size<keys.length;
  };
  return {sameStudy:repeated('study'),sameSample:repeated('sample'),kind:differences.length?'different':missing.length?'missing':values.size>1||intervals.size>1?'disputed':'aligned',
    missing,differences,valuesDiffer:values.size>1,intervalsDiffer:intervals.size>1};
}

export async function inspectJudgmentSources(rows, options) {
  const grouped=new Map();
  const papers=options.currentPapers();
  for (const {draft} of rows) {
    if (!papers.some(p=>p.id===draft.paperId)) fail('STUDY_SOURCE_CHANGED');
    if (!grouped.has(draft.paperId)) grouped.set(draft.paperId,{paperId:draft.paperId,readable:true,excerpts:[]});
    grouped.get(draft.paperId).excerpts.push(...draft.evidence.map(record=>({record,draftId:draft.id})));
  }
  const checked=await checkReadingSources({papers:[...grouped.values()]},options);
  if (!options.isCurrent()) fail('STUDY_SOURCE_CHANGED');
  const map=new Map();
  for (const group of checked.papers) for (const item of group.excerpts) {
    const list=map.get(item.draftId)??[];
    const paper=papers.find(p=>p.id===group.paperId);
    const invalidOriginal=item.record.source.pdfOriginal&&!studySourceMatches(item.record,paper);
    list.push(invalidOriginal && item.sourceCheck.status!=='pending'
      ?{status:'pending',reason:'originalChanged',original:item.record.source.pdfOriginal}:item.sourceCheck);
    map.set(item.draftId,list);
  }
  return rows.map(row=>{
    const checks=map.get(row.draft.id)??[];
    return {...row,checks,ready:row.draft.confirmed && checks.length>0 && checks.length===row.draft.evidence.length
      && checks.every(check=>check.status==='verified'||check.status==='text-only')};
  });
}
