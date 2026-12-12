// Local reading aids, never automatic study conclusions. These look only at
// verbatim text, never infer a sign or a unit conversion from a table shape.
const tidy = s=>String(s??'').normalize('NFKC').replace(/[−﹣]/gu,'-').replace(/[˚º°]\s*/gu,'°').replace(/ ̊/gu,'°');
const values = /(?<![\d.])([+−-]?\d+(?:,\d{3})*(?:\.\d+)?)(?:\s*(个百分点|百分点|基点|bp[s]?|%|°[CF]|[千百十亿万]?元|kg|km|mm|cm|小时|天|周|月|年))?/giu;
const compactDecimals=s=>tidy(s).replace(/(?<=\d)\s*\.\s*(?=\d)/gu,'.').replace(/(?<=\d)[–—-](?=\d)/gu,' 至 ');
function quantityTokens(text) {
  return [...compactDecimals(text).matchAll(values)].map(([raw,value,unit=''])=>({
    raw,value:value.replace(/,/gu,''),unit:unit.toLowerCase().replace(/^个百分点$/u,'百分点').replace(/^bps$/u,'bp'),
  }));
}
export function checkQuantities(measure,evidence) {
  const reference=evidence.map(r=>r.quote).join('\n');
  const facts=quantityTokens(reference);
  const wanted=quantityTokens([measure.value,measure.uncertainty].join('\n'));
  const unit=String(measure.unit??'').trim();
  const hints=[];
  for (const {raw,value,unit} of wanted) {
    const same=facts.filter(f=>f.value.replace(/^\+/u,'')===value.replace(/^\+/u,''));
    if(!same.length) {
      const opposite=facts.some(f=>f.value.replace(/^[-+]/u,'')===value.replace(/^[-+]/u,''));
      hints.push({type:opposite?'sign':'missing',value:raw});
    } else if (unit && !same.some(f=>f.unit===unit)) hints.push({type:'unit',value:raw});
  }
  if (unit && !tidy(reference).toLowerCase().includes(tidy(unit).toLowerCase())) hints.push({type:'unit',value:unit});
  if (reference.includes('\ufffd')) hints.push({type:'glyph',value:'�'});
  if (/(?:标准误|std\.?\s*err)/iu.test(measure.uncertainty) && /(?:t[\s-]?statistic|t\s*值|置信区间|confidence intervals?)/iu.test(reference))
    hints.push({type:'statistic',value:'括号'});
  return {count:wanted.length,hints:[...new Map(hints.map(v=>[v.type+v.value,v])).values()]};
}
export function quoteCandidates(quote,document,limit=8) {
  if (!quote?.trim() || !document?.text || quote.length>6000) return [];
  const options=[];
  let start=0;
  while (options.length<limit && (start=document.text.indexOf(quote,start))>=0) {
    const end=start+quote.length;
    options.push({start,end,before:document.text.slice(Math.max(0,start-60),start),after:document.text.slice(end,end+60)});
    start++;
  }
  return options;
}
export function studyReviewPurpose(review) {
  if (!review) return '';
  if (review.purpose==='development' || !review.purpose && /^(?:【开发验收(?:·[^】]+)?】|开发验收(?:复核)?[：:]|【测试复核】)/u.test((review.reason??'').trimStart())) return '开发验收';
  return review.purpose==='research'?'研究复核':'历史记录，未标用途';
}
export function studyResultState(result,status,review) {
  const execution=result?.execution;
  const partial=execution?.reply?.finish==='max-tokens';
  const purpose=studyReviewPurpose(review),test=purpose==='开发验收';
  const disposition=review && ({approved:'通过',returned:'退回',revoked:'已撤销'})[review.decision];
  const reviewLabel=disposition?'人工复核'+disposition+(purpose==='研究复核'?'':'（'+purpose+'）'):'待核对';
  const label=({current:'当前步骤版本',historical:'历史步骤版本',stale:'来源或计划已换版',
    unavailable:'原版本待核对',unknown:'保存状态不明'})[status]??'状态待核对';
  const platform=execution?.input.execution?.platform;
  const provider=execution?({dsh:'DeepSeek',codex:'Codex',zcode:'ZCode'})[platform]??(platform?'外部执行端':'DeepSeek'):'手动保存';
  return {partial,reviewLabel,label,test:!!test,provider,role:execution?.basis?.revision?'返修':'步骤答复',
    canCheck:!!result && ['current','historical','stale'].includes(status)};
}
export function draftList(items,readDraft) {
  return items.map(item=>{
    const data=readDraft(item.text);
    if(data.id!==item.id || data.paperId!==item.paperId || String(data.base)!==item.base)throw Error('STUDY_DRAFT_INVALID');
    return {draft:data,volatile:item.volatile};
  });
}
