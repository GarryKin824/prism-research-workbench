// Local comparison annotations only. No model execution or authenticity certification.
import {sha256} from './custom-core.mjs';
export const FIELDS=Object.freeze(['researchQuestion','data','sample','method','findings','limitations','availability']);
const clone=x=>JSON.parse(JSON.stringify(x)),fail=c=>{throw Error(c)},keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===k.split(',').sort().join('|'),hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s),str=(s,n,empty=false)=>typeof s==='string'&&s.length<=n&&(empty||s.trim().length>0)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s),id=s=>str(s,100)&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/.test(s),date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const freeze=x=>{if(x&&typeof x==='object'){Object.freeze(x);Object.values(x).forEach(freeze)}return x};
function tree(x,d=0){if(d>30)fail('TOO_DEEP');if(x&&typeof x==='object')for(const [k,v]of Object.entries(x)){if(['__proto__','constructor','prototype'].includes(k))fail('UNSAFE_KEY');tree(v,d+1)}}
function sourceCheck(s){if(!keys(s,'namespace,paperId,title,documentSha256,snapshotSha256')||!str(s.namespace,300)||!id(s.paperId)||!str(s.title,1000)||!(s.documentSha256===null||hash(s.documentSha256))||!hash(s.snapshotSha256))fail('INVALID_SOURCE')}
function valueCheck(v){if(!keys(v,'status,text,evidence')||!['unknown','manual','ai_unverified'].includes(v.status)||!str(v.text,12000,true)||!Array.isArray(v.evidence)||v.evidence.length>20)fail('INVALID_VALUE');for(const e of v.evidence)if(!keys(e,'sourceLabel,locator,quote')||!str(e.sourceLabel,500)||!str(e.locator,1000)||!str(e.quote,8000))fail('INVALID_EVIDENCE');if(v.status==='unknown'&&(v.text!==''||v.evidence.length))fail('UNKNOWN_MUST_BE_EMPTY');if(v.status!=='unknown'&&!v.text.trim())fail('ANNOTATION_TEXT_REQUIRED')}
function fieldsCheck(f){if(!keys(f,FIELDS.join(',')))fail('INVALID_FIELDS');FIELDS.forEach(k=>valueCheck(f[k]))}
const body=o=>{const {sha256:_,...rest}=o;return rest},head=s=>s.revisions.at(-1)?.sha256??null;
async function sign(o,c){return {...o,sha256:await sha256(JSON.stringify(o),c)}}
async function packed(s,c){return JSON.stringify({schema:'prism-comparison-backup/v1',table:s,sha256:await sha256(JSON.stringify(s),c)},null,2)}
function bytes(s){return new TextEncoder().encode(s).length}async function budget(s,c){if(bytes(await packed(s,c))>4000000)fail('COMPARISON_TOO_LARGE')}
export function emptyFields(){return Object.fromEntries(FIELDS.map(k=>[k,{status:'unknown',text:'',evidence:[]}]))}
export async function createComparison({namespace},c=globalThis.crypto){if(!str(namespace,300))fail('INVALID_NAMESPACE');return {schema:'prism-comparison/v1',authority:'none',namespace,id:c.randomUUID(),createdAt:new Date().toISOString(),readOnly:false,revisions:[]}}
export async function validateComparison(input,c=globalThis.crypto){const s=clone(input);tree(s);if(!keys(s,'schema,authority,namespace,id,createdAt,readOnly,revisions')||s.schema!=='prism-comparison/v1'||s.authority!=='none'||!str(s.namespace,300)||!id(s.id)||!date(s.createdAt)||typeof s.readOnly!=='boolean'||!Array.isArray(s.revisions)||s.revisions.length>500)fail('INVALID_COMPARISON');let prev=null;const ids=new Set();for(let i=0;i<s.revisions.length;i++){const r=s.revisions[i];if(!keys(r,'seq,id,time,previousSha256,source,fields,sha256')||r.seq!==i+1||!id(r.id)||ids.has(r.id)||!date(r.time)||r.previousSha256!==prev||!hash(r.sha256))fail('INVALID_REVISION');ids.add(r.id);sourceCheck(r.source);if(r.source.namespace!==s.namespace)fail('NAMESPACE_MISMATCH');fieldsCheck(r.fields);if(await sha256(JSON.stringify(body(r)),c)!==r.sha256)fail('REVISION_HASH_MISMATCH');prev=r.sha256}await budget(s,c);return true}
export async function prepareRevision(input,{source,fields},c=globalThis.crypto){const s=clone(input),src=clone(source),fs=clone(fields);await validateComparison(s,c);sourceCheck(src);fieldsCheck(fs);if(s.readOnly)fail('READ_ONLY_COMPARISON');if(src.namespace!==s.namespace)fail('NAMESPACE_MISMATCH');if(s.revisions.length>=500)fail('REVISION_LIMIT');return freeze(await sign({schema:'prism-comparison-preview/v1',id:c.randomUUID(),tableId:s.id,head:head(s),source:src,fields:fs,preparedAt:new Date().toISOString()},c))}
export async function confirmRevision(input,preview,{source},c=globalThis.crypto){const s=clone(input),p=clone(preview),src=clone(source);await validateComparison(s,c);if(s.readOnly)fail('READ_ONLY_COMPARISON');tree(p);if(!keys(p,'schema,id,tableId,head,source,fields,preparedAt,sha256')||p.schema!=='prism-comparison-preview/v1'||!id(p.id)||!id(p.tableId)||!date(p.preparedAt)||!hash(p.sha256)||!(p.head===null||hash(p.head)))fail('INVALID_PREVIEW');if(await sha256(JSON.stringify(body(p)),c)!==p.sha256)fail('PREVIEW_HASH_MISMATCH');sourceCheck(src);sourceCheck(p.source);fieldsCheck(p.fields);if(p.tableId!==s.id||p.head!==head(s))fail('HEAD_CHANGED');if(src.namespace!==s.namespace||p.source.namespace!==s.namespace)fail('NAMESPACE_MISMATCH');if(JSON.stringify(src)!==JSON.stringify(p.source))fail('SOURCE_CHANGED');if(s.revisions.length>=500)fail('REVISION_LIMIT');s.revisions.push(await sign({seq:s.revisions.length+1,id:p.id,time:new Date().toISOString(),previousSha256:head(s),source:src,fields:p.fields},c));await validateComparison(s,c);return s}
export async function prepareEdit(input,{source,field,value},c=globalThis.crypto){if(!FIELDS.includes(field))fail('INVALID_FIELD');const s=clone(input),src=clone(source),v=clone(value);valueCheck(v);const previous=s.revisions.filter(r=>r.source.paperId===src.paperId).at(-1); // Retain other fields only when their full source binding is identical.
const fields=previous&&JSON.stringify(previous.source)===JSON.stringify(src)?clone(previous.fields):emptyFields();fields[field]=v;return prepareRevision(s,{source:src,fields},c)}
export const confirmEdit=confirmRevision;
export function viewRows(input,sources=[]){const s=clone(input),current=new Map();for(const src of sources){sourceCheck(src);if(src.namespace!==s.namespace)fail('NAMESPACE_MISMATCH');if(current.has(src.paperId))fail('DUPLICATE_SOURCE');current.set(src.paperId,src)}const latest=new Map();for(const r of s.revisions)latest.set(r.source.paperId,r);const ids=[...new Set([...current.keys(),...latest.keys()])];return ids.map(paperId=>{const r=latest.get(paperId),src=current.get(paperId);return {paperId,source:clone(r?.source??src),currentSource:src?clone(src):null,fields:clone(r?.fields??emptyFields()),revisionId:r?.id??null,revisionSha256:r?.sha256??null,stale:!!r&&(!src||JSON.stringify(src)!==JSON.stringify(r.source)),missing:!src,revision:r?clone(r):null,sourceObserved:!!src,readOnly:s.readOnly,authority:'none'}})}
export const comparisonView=(s,{sources=[]}={})=>viewRows(s,sources);
export async function exportComparison(input,c=globalThis.crypto){const s=clone(input);await validateComparison(s,c);return packed(s,c)}
async function parse(raw,c){if(typeof raw!=='string'||bytes(raw)>4000000)fail('COMPARISON_TOO_LARGE');const env=JSON.parse(raw);tree(env);if(!keys(env,'schema,table,sha256')||env.schema!=='prism-comparison-backup/v1'||!hash(env.sha256))fail('INVALID_BACKUP');if(await sha256(JSON.stringify(env.table),c)!==env.sha256)fail('BACKUP_HASH_MISMATCH');await validateComparison(env.table,c);return env.table}
export async function loadComparison(raw,{namespace},c=globalThis.crypto){const s=await parse(raw,c);if(s.namespace!==namespace)fail('NAMESPACE_MISMATCH');return s}
export async function importComparison(raw,c=globalThis.crypto){const s=await parse(raw,c);s.readOnly=true;return s}
function csvCell(value){let s=String(value??'');if(/^[\s\uFEFF]*[=+\-@]/u.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
export async function exportCSV(input,{sources=[]}={},c=globalThis.crypto){const s=clone(input),ss=clone(sources);await validateComparison(s,c);const headers=['namespace','paperId','title','documentSha256','snapshotSha256','revisionSha256','stale','sourceObserved','authority',...FIELDS.flatMap(k=>[k+'.status',k+'.text',k+'.evidence'])],rows=viewRows(s,ss).map(r=>[r.source.namespace,r.paperId,r.source.title,r.source.documentSha256,r.source.snapshotSha256,r.revisionSha256,r.stale,r.sourceObserved,'none',...FIELDS.flatMap(k=>[r.fields[k].status,r.fields[k].text,JSON.stringify(r.fields[k].evidence)])]);return '\uFEFF'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n'}

// A reader-facing CSV contains precisely the displayed papers and columns,
// in the displayed order. Only the original full export carries ledger IDs.
export function visibleComparisonCsv(snapshot,selection,columns) {
  if(!Array.isArray(selection)||!selection.length||new Set(selection.map(r=>r.paperId)).size!==selection.length
     ||!Array.isArray(columns)||!columns.length||!columns.every(k=>FIELDS.includes(k))
     ||new Set(columns).size!==columns.length)fail('COMPARISON_SELECTION');
  const labels={researchQuestion:'研究问题',data:'数据',sample:'样本',method:'方法',findings:'发现',limitations:'限制',availability:'可用性'};
  const statuses={manual:'研究者填写',ai_unverified:'AI 待验证',unknown:'未知'};
  const exact=new Map(snapshot.map(r=>[r.paperId,r]));
  const header=['论文','来源状态',...columns.flatMap(k=>[labels[k],labels[k]+' · 录入方式',labels[k]+' · 原文依据'])];
  const lines=selection.map(before=>{
    const row=exact.get(before.paperId);
    if(!row||JSON.stringify(row)!==JSON.stringify(before))fail('COMPARISON_PREVIEW_EXPIRED');
    return [row.source.title,row.missing?'论文缺失':row.stale?'来源已变化':'来源记录一致',
      ...columns.flatMap(k=>{
        const field=row.fields[k];
        return [field.text,statuses[field.status],field.evidence.map(e=>[e.sourceLabel,e.locator,e.quote].join(' · ')).join('\n')];
      })];
  });
  const local=s=>s.replace(/(?:file:\/\/|[A-Za-z]:[\\/]|\\\\[^\\\r\n]+\\|\/(?:Users|home|mnt|private|var|tmp)\/)[^\r\n]*/giu,'〔已隐藏本机路径〕');
  return '\uFEFF'+[header,...lines].map(line=>line.map(s=>csvCell(local(s))).join(',')).join('\r\n')+'\r\n';
}
