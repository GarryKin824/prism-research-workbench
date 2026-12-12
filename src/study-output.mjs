import {MEASURES,RELATIONS,compareJudgments} from './study-notebook.mjs';
import {kindLabel,sourceNote,evidenceLine} from './study-review-aids.mjs';
import {pageListLabel} from './study-materials.mjs';

const example='70476bc876edbaf72b140abff3ec7578000986ddc352dfb06f18ae05504e6b95';
const sampleCitation=Object.freeze({
  author:'Roon DA, Dunham JB, Groom JD',year:'2021',doi:'10.1371/journal.pone.0246822',
  title:'Shade, light, and stream temperature responses to riparian thinning in second-growth redwood forests of northern California',
  journal:'PLOS ONE 16(2), e0246822',correction:'10.1371/journal.pone.0314295',
});
function citation(paper,draft,revision) {
  const sample=draft.evidence.some(item=>item.source.pdfOriginal?.sha256===example);
  if(revision&&!revision.changed&&revision.paperId===paper.id){
    const sameDoi=revision.doi&&revision.doi.toLowerCase()===(sample?sampleCitation.doi:paper.metadata?.doi?.toLowerCase());
    return {author:revision.authors.join(', '),year:revision.year?String(revision.year):'',title:revision.title,
      doi:revision.doi,journal:sameDoi?(sample?sampleCitation.journal:paper.metadata?.publication??''):'',
      correction:sample&&sameDoi?sampleCitation.correction:''};
  }
  if (sample) return sampleCitation;
  const {authors,year,doi,publication}=paper?.metadata??{};
  return {
    author:Array.isArray(authors)?authors.filter(s=>typeof s==='string').join(', '):'',
    year:year?String(year):'',title:draft.title,
    journal:typeof publication==='string'?publication:'',
    doi:typeof doi==='string'&&/^10\.\d{4,9}\/\S+$/iu.test(doi)?doi:'',
  };
}
const bibliography=c=>[c.author,c.year?'('+c.year+')':'',c.title,c.journal,c.doi?'DOI '+c.doi:'',
  c.correction?'表注更正 DOI '+c.correction:''].filter(Boolean).join(' · ');
const string = value=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/gu,'').trim();
// Selected researcher-authored fields only. Omit request bodies, local paths,
// model replies, unselected papers and private identifiers from shared text.
const toPrint=s=>string(s).replace(/(?:file:\/\/|[A-Za-z]:[\\/]|\\\\[^\\\r\n]+\\|\/(?:Users|home|mnt|private|var|tmp)\/)[^\r\n]*/giu,'〔已隐藏本机路径〕');
const location=(check,evidence)=>check.status==='verified'?'PDF 文件内第 '+pageListLabel(check.pages)+' 页'
  :check.status==='text-only'?'正文字符 '+(evidence.source.start+1)+'–'+evidence.source.end:'出处待核对';
const factText=measure=>Object.entries(MEASURES).filter(([key])=>key!=='location'&&measure[key]?.trim())
  .map(([key,label])=>label+' '+measure[key].trim()).join('　');
export function comparisonText(rows) {
  const c=compareJudgments(rows);
  if(c.kind==='single')return '';
  const lines=[];
  if(c.differences.length)lines.push(c.differences.join('、')+'不同，分别陈述。');
  if(c.missing.length)lines.push('还缺'+c.missing.join('、')+'，可比性待核对。');
  if(c.valuesDiffer||c.intervalsDiffer)lines.push([c.valuesDiffer?'数值':'',c.intervalsDiffer?'区间或统计量':''].filter(Boolean).join('、')+'有差异，保留各自出处。');
  if(!lines.length)lines.push('填写的口径一致，仍需核对样本是否重叠。');
  if(c.sameStudy||c.sameSample)lines.push((c.sameSample?'样本标识':'研究标识')+'重复，请勿当作独立验证。');
  if(new Set(rows.map(r=>r.draft.paperId)).size<rows.length)lines.push('其中有同一论文的多条判断。');
  return lines.join('');
}
export function shareStudy({rows,papers,heading='研究笔记',citations=[],includeReasons=false}) {
  const selected=rows.filter(row=>row.ready && row.draft.confirmed && row.draft.relation!=='pending'
    && row.checks?.length===row.draft.evidence.length && row.checks.length>0
    && row.checks.every(check=>check.status==='text-only'||check.status==='verified'&&check.pages?.length));
  const blocks=[],refs=new Map(),records=[],groups=new Map();
  const add=(style,text)=>{if (string(text))blocks.push({style,text:toPrint(text)})};
  const labels=['判断','与原主张的关系','问题',...Object.values(MEASURES),'作者','年份','篇名','期刊','DOI','更正 DOI','出处','判断性质','逐段标注'];
  add('Title',heading||'研究笔记');
  for (const row of selected) {
    const {draft:d,checks}=row;
    const paper=papers.find(p=>p.id===d.paperId);
    if(!paper)throw Error('STUDY_SOURCE_CHANGED');
    const cite=citation(paper,d,citations.find(note=>note.paperId===paper.id));
    const key=d.paperId+':'+d.evidence[0].source.sha256;
    if(!refs.has(key))refs.set(key,{number:refs.size+1,cite});
    const {number}=refs.get(key);
    const positions=[...new Set(checks.map((c,i)=>location(c,d.evidence[i])))];
    const label=kindLabel(d);
    const reference=[label,'['+number+']'].filter(Boolean).join(' · ');
    const pointer=[reference,positions.join('、'),d.measure.location].filter(Boolean).join(' · ');
    if(!groups.has(d.question))groups.set(d.question,[]);
    const sources=d.evidence.map((e,i)=>{
      const text=evidenceLine(sourceNote(d,e.id));
      return text?location(checks[i],e)+' · '+text:'';
    }).filter(Boolean);
    const marked=sources.length===d.evidence.length;
    groups.get(d.question).push({row,pointer:marked?reference:pointer,sources,marked});
    records.push([d.judgment,RELATIONS[d.relation],d.question,...Object.keys(MEASURES).map(k=>d.measure[k]),
      cite.author,cite.year,cite.title,cite.journal,cite.doi,cite.correction,positions.join('、'),kindLabel(d),sources.join('\n')].map(toPrint));
  }
  for (const [question,group] of groups) {
    add('Heading1',question);
    for(const {row:{draft:d},pointer,sources,marked} of group) {
      add('Conclusion',d.judgment);
      add('Reference',pointer);
      for(const source of sources)add('Normal',source);
      const facts={...d.measure};
      // A per-excerpt figure already has its own location and unit. Keep
      // nonduplicated comparison details, including values for other groups.
      if(marked){
        for(const key of ['value','unit','uncertainty','comparison']){
          if(d.annotations.notes.some(note=>note[key]===facts[key]))facts[key]='';
        }
        if(d.measure.location&&!d.annotations.notes.some(note=>note.location===d.measure.location))
          add('Reference',d.measure.location);
      }
      add('Normal',factText(facts));
      if (includeReasons&&d.reason.trim())add('Reason','判断依据　'+d.reason);
    }
    if(group.length>1)add('Reason',comparisonText(group.map(g=>g.row)));
  }
  if(refs.size){
    add('Heading1','引用文献');
    for(const {number,cite} of refs.values())add('Reference','['+number+'] '+bibliography(cite));
  }
  return {blocks,table:[labels,...records],count:selected.length,papers:new Set(selected.map(r=>r.draft.paperId)).size,
    skipped:rows.length-selected.length,missingMetadata:[...refs.values()].filter(({cite})=>!cite.author||!cite.year||!cite.doi).length};
}
function requireRows(output) {if(!output?.count)throw Error('STUDY_NO_CONFIRMED_ROWS')}
const protectMarkdown=s=>s.replace(/&/gu,'&amp;').replace(/</gu,'&lt;').replace(/>/gu,'&gt;')
  .replace(/[\\\x60*_[\]{}#!|~$]/gu,'\\$&').replace(/(^|\n)\s*([+-]|[0-9]{1,9}[.)])\s/gu,(_m,p,x)=>p+x.slice(0,-1)+'\\'+x.at(-1)+' ')
  .replace(/\n+/gu,'  \n');
export function studyMarkdown(output) {
  requireRows(output);
  return output.blocks.map(b=>{
    const s=protectMarkdown(b.text);
    return b.style==='Title'?'# '+s:b.style==='Heading1'?'## '+s:b.style==='Conclusion'?'**'+s+'**':s;
  }).join('\n\n')+'\n';
}
function csvCell(s) {
  const cell=String(s??'');
  const safe=/^[\s\p{Cf}]*[=+@＝＋＠−－-]/u.test(cell) ? "'"+cell : cell;
  return '"'+safe.replace(/"/gu,'""')+'"';
}
export function studyCsv(output) {
  requireRows(output);
  return '\uFEFF'+output.table.map(csvCellRow=>csvCellRow.map(csvCell).join(',')).join('\r\n')+'\r\n';
}

// Private review copy. Keep current citation checks separate from the captured
// file IDs, and include the exact rule snapshot even when no longer current.
export function auditJudgments(rows,lookup) {
  const data=rows.map(({draft:d,revision,savedAt,checks,ready})=>{
    const result=d.anchor?lookup(d.anchor.id):null;
    if (d.anchor&&(result?.id!==d.anchor.id||result.sha256!==d.anchor.sha256
      ||result.text.slice(d.anchor.start,d.anchor.end)!==d.anchor.quote)) throw Error('STUDY_REPLY_CHANGED');
    const ex=result?.execution;
    return {draft:d,revision,savedAt,checks,ready,origin:result?{
      result:result.id,promptSha256:result.binding.promptSha256,version:result.binding.target.graphVersion,
      source:result.binding.sourceSha256,request:ex?.input.requestId??null,route:ex?.input.execution??null,
      attached:ex?.includeDocument??null,scope:ex?.basis?.range??null,promptVersion:ex?.promptVersion??null,
      sentSha256:ex?.input.promptSha256??null,finish:ex?.reply.finish??null,requirements:ex?.outputRequirements??null,
    }:null};
  });
  return JSON.stringify({schema:'prism-study-audit/v1',readOnly:true,rows:data},null,2);
}
