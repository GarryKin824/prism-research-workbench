// Typesetting for extracted PDF text. Formatting never substitutes, deletes
// or combines characters. All offsets refer to the stored source string.
const majorHeading=/^(?:abstract|author summary|keywords?|introduction|motivation|background|literature review|related work|methods?|methodology|approach|materials (?:and|&) methods|data (?:analyses|analysis|and methods)|statistical analysis|study (?:area|design|systems?)|results?(?: and discussion)?|findings|discussion|limitations?|conclusions?|implications|management implications|supporting (?:information|material)|acknowledg(?:e)?ments?|references|appendix(?: [A-Z])?|摘要|关键词|引言|研究背景|研究设计|文献综述|理论分析|研究假设|实验设计|研究方法|数据与方法|实证结果|回归结果|稳健性检验|异质性分析|结果|讨论|结论(?:与建议)?|参考文献|附录|致谢)\s*[:：]?$/iu;
const numbered=/^(?:(?:\d{1,2}\.){0,3}\d{1,2}[.、]?\s+|[一二三四五六七八九十]{1,3}、|第[一二三四五六七八九十\d]+[章节]\s*)(?=\p{L})[^。！？;；!?]{2,65}$/u;
const article=/^(?:research article|research paper|original (?:research|article)|review article|open access|研究论文|研究报告)$/iu;
const figure=/^(?:tables?|fig(?:ure)?s?|表|图)\.?\s*(?:[SAB]\s*)?\d{1,3}(?:\b|[.：:、])/iu;
const doi=/^https?:\/\/(?:dx\.)?doi\.org\//iu;
const dataLine=v=>v.length<250 && (v.match(/[-+−]?\d+(?:[.]\d+)?/gu)?.length??0)>=4 &&
  (/\s{2,}/.test(v)||/^\s*[-+−]?\d/.test(v)) && !/[.!?。]\s*$/.test(v);
function titleKey(s){return s.replace(/\s+/gu,'').toLocaleLowerCase('en-US')}

export function isSectionLine(value){
  const v=value.trim();
  return v.length>=2&&v.length<=72&&(majorHeading.test(v)||numbered.test(v)&&!/[.！？。]$/u.test(v)&&!dataLine(v));
}
export function pdfReadingSections(doc){
  const sections=[];
  if(!doc?.pdfText?.pageSpans)return sections;
  for(const span of doc.pdfText.pageSpans){
    const source=doc.text.slice(span.start,span.end);
    for (const row of source.matchAll(/[^\r\n]+/gu)) {
      const text=row[0].trim();
      if (isSectionLine(text)&&!/\s{2,}/u.test(text)) {
        const start=span.start+row.index+row[0].indexOf(text);
        sections.push({page:span.page,text,start,end:start+text.length});
        if(sections.length>=240)return sections;
      }
    }
  }
  return sections;
}

export function readingBlocks(text,{firstPage=false,title=''}={}){
  if (text.length>90000) return [{type:'exact',start:0,end:text.length}];
  const lines=[];
  for(const row of text.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/gu)){
    if (!row[0])continue;
    lines.push({v:row[0].trim(),start:row.index,end:row.index+row[0].length});
    if(lines.length>2000)return [{type:'exact',start:0,end:text.length}];
  }
  const matches=firstPage&&title?titleKey(title):'';
  const blocks=[];
  let prior='';
  for(let i=0;i<lines.length;i++){
    const {v,start,end}=lines[i];
    let type='body',stop=end;
    if (!v)type='space';
    else if(article.test(v)) type='label';
    else if(firstPage&&i<=3&&matches.length>=15&&matches.startsWith(titleKey(v))){
      let key='';
      for(let j=i;j<Math.min(lines.length,i+10);j++){
        key+=titleKey(lines[j].v);
        if(key===matches){type='title';stop=lines[j].end;i=j;break}
        if(!matches.startsWith(key))break;
      }
    }
    if(type==='body'){
      if(isSectionLine(v))type='section';
      else if(figure.test(v))type='caption';
      else if(doi.test(v)||/^(?:citation|funding|data availability statement|competing interests|received|editor|copyright|published|accepted)\s*:/iu.test(v))type='note';
      else if(dataLine(v))type='values';
      else if(firstPage&&blocks.some(b=>b.type==='title')&&!blocks.some(b=>b.type==='section')&&i<18)type='authors';
    }
    const previous=blocks.at(-1);
    const endPhrase=/[.!?。！？]["”’)\]]?$/u.test(prior);
    const breakParagraph=endPhrase&&(prior.length<68||/^\s/u.test(text.slice(start,end)));
    if(previous&&((type==='body'&&['body','caption','note'].includes(previous.type)&&!breakParagraph&&previous.end-previous.start<1700)
      ||type==='authors'&&previous.type===type||type==='space'&&previous.type===type)){
      previous.end=stop;
    }else blocks.push({type,start,end:stop});
    prior=v;
  }
  return blocks;
}

// A DOM Range serializes text nodes only. We validate both the prefix and
// the selected portion to distinguish identical sentences without searching.
export function pdfReadingSelection(root,rendered,selection,sourceStart=0){
  if(!root||!selection||selection.isCollapsed||selection.rangeCount!==1||!Number.isSafeInteger(sourceStart)||sourceStart<0)return null;
  const range=selection.getRangeAt(0);
  if(!root.contains(range.startContainer)||!root.contains(range.endContainer))return null;
  const prefix=range.cloneRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(range.startContainer,range.startOffset);
  const before=prefix.toString(),quote=range.toString();
  const begin=before.length,finish=begin+quote.length;
  if(!quote.trim()||root.textContent!==rendered||rendered.slice(0,begin)!==before||rendered.slice(begin,finish)!==quote)return null;
  if(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/u.test(quote))return null;
  return {start:sourceStart+begin,end:sourceStart+finish};
}

// Union overlapping excerpts for display only. Keep each source range and
// identifier independent in the ledger and avoid nesting <mark> elements.
export function readingMarks(selections,start,end){
  const sorted=selections.filter(s=>Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&
      s.start<s.end&&s.start<end&&s.end>start)
    .map(s=>({start:Math.max(start,s.start)-start,end:Math.min(end,s.end)-start}))
    .sort((a,b)=>a.start-b.start||a.end-b.end);
  const spans=[];
  for(const item of sorted){
    const prior=spans.at(-1);
    if(prior&&item.start<prior.end)prior.end=Math.max(item.end,prior.end);
    else spans.push(item);
  }
  return spans;
}
