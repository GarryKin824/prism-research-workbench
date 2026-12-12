// The reader selects a kind and attaches notes to exact excerpts. A note is
// never used to change the underlying quote, saved answer or original number.
export const CLAIM_KINDS=Object.freeze({
  reported:'论文报告',interpretation:'研究者解释',calculation:'研究者复算',hypothesis:'待检验解释',
});
export const SOURCE_ROLES=Object.freeze({
  estimate:'作者结果',corroboration:'印证',conflict:'不同报告',condition:'适用条件',
  alternative:'竞争解释',method:'方法与表注',
});
export const NOTE_FIELDS=Object.freeze({
  location:'表列或位置',value:'摘录中的值',unit:'数值单位',uncertainty:'区间或括号含义',comparison:'方向与参照',
});
const exact=(item,keys)=>!!item&&typeof item==='object'&&!Array.isArray(item)
  &&Object.keys(item).length===keys.length&&keys.every(k=>Object.hasOwn(item,k));
const has=(names,key)=>typeof key==='string'&&(key===''||Object.hasOwn(names,key));
const bounded=(text,cap)=>typeof text==='string'&&text.length<=cap;
export function emptySourceNote(id) {
  return {id,role:'',...Object.fromEntries(Object.keys(NOTE_FIELDS).map(k=>[k,'']))};
}
export function validClaimNotes(info,evidence) {
  if(!exact(info,['version','kind','notes'])||info.version!==1||!has(CLAIM_KINDS,info.kind)
    ||!Array.isArray(info.notes)||info.notes.length>evidence.length)return false;
  const ids=new Set(evidence.map(r=>r.id));
  return info.notes.every(r=>exact(r,['id','role',...Object.keys(NOTE_FIELDS)])
    &&ids.delete(r.id)&&has(SOURCE_ROLES,r.role)
    &&Object.keys(NOTE_FIELDS).every(k=>bounded(r[k],300)));
}
export function annotateClaim(draft,kind,notes) {
  if(!validClaimNotes({version:1,kind,notes},draft.evidence))throw Error('STUDY_DRAFT_INVALID');
  const filled=notes.filter(note=>Object.entries(note).some(([k,v])=>k!=='id'&&v.trim()));
  return {...draft,annotations:{version:1,kind,notes:filled}};
}
export const sourceNote=(draft,id)=>draft.annotations?.notes.find(n=>n.id===id);
export const kindLabel=draft=>CLAIM_KINDS[draft.annotations?.kind]??'';
export function evidenceLine(note) {
  if(!note)return '';
  const {role,location,value,unit,uncertainty,comparison}=note;
  return [SOURCE_ROLES[role],location,[value,unit].filter(Boolean).join(' '),uncertainty,comparison]
    .map(v=>v?.trim()).filter(Boolean).join(' · ');
}
export function measurementDiverges(draft) {
  const all=draft.annotations?.notes??[];
  return all.some(n=>n.role==='conflict')||['unit','value','uncertainty','comparison'].some(key=>
    new Set(all.map(n=>n[key].trim()).filter(Boolean)).size>1);
}

// Only ordinary decimal *differences* are reversible. A fitted coefficient,
// odds ratio, relative percent or an interval is outside this calculator.
// Shift decimal places as strings to avoid changing reported precision by
// rounding through binary floating point.
function formatAmount(digits,decimal,plus) {
  const left=decimal>0?digits.slice(0,decimal).padEnd(decimal,'0'):'0';
  const right=decimal>0?digits.slice(decimal):'0'.repeat(-decimal)+digits;
  const number=left.replace(/^0+(?=\d)/u,'')+(right?'.'+right:'');
  return (/[1-9]/u.test(number)?(plus?'+':'−'):'')+number;
}
export function differenceDirection({type,value,left,right}) {
  if(!['gap','points','proportion'].includes(type))return {reason:'请选择原文明确报告的差值类型。'};
  const digits=String(value).normalize('NFKC').trim().replace(/^−/u,'-').match(/^([+-]?)(\d{0,15})(?:\.(\d{1,15}))?$/u);
  if(!digits||(!digits[2]&&!digits[3]))return {reason:'请只填一个带符号或无符号的十进制差值。'};
  if(!left?.trim()||!right?.trim()||left.trim()===right.trim())return {reason:'请分别填写被减组和参照组。'};
  const [_,sign,a,b='']=digits, magnitude=a+b, decimal=a.length;
  if(type!=='gap') {
    const limit=type==='points'?100:1;
    if(Number(a)>limit||Number(a)===limit&&/[1-9]/u.test(b))
      return {reason:'超出两个概率可形成的差，请核对单位和原始值。'};
  }
  function label(primary,secondary,forward) {
    const positive=(sign!=='-')===forward;
    const numeric=formatAmount(magnitude,decimal,positive);
    const points=type==='gap'?'':type==='points'?' 个百分点':'（'+formatAmount(magnitude,decimal+2,positive)+' 个百分点）';
    return primary.trim()+' − '+secondary.trim()+' = '+numeric+points;
  }
  return {forward:label(left,right,true),reverse:label(right,left,false)};
}

// These prompts never change a draft or attest statistical or causal validity.
// Use selected evidence, not unselected text elsewhere in the paper.
export function claimChecks(draft) {
  const claim=draft.judgment.trim();
  if(!claim||!draft.evidence.length)return [];
  const support=draft.evidence.map(r=>r.quote).join('\n').normalize('NFKC').replace(/\s+/gu,' ');
  const hints=[];
  const add=(code,label,action)=>hints.push({code,label,action});
  const noEffect=/(?:没有|并无|毫无|无|不存在)(?:任何|产生)?(?:效应|影响|变化|差异)|(?:效应|影响|差异)(?:恰好|等于|为)(?:0(?![.\d])|零)|no (?:impact|effect|difference)\b/iu;
  const uncertain=/(?:未检出|不显著|不能排除|不确定|未观察到|并不等于|不能说|无法认定|不代表|不足以|cannot (?:conclude|rule out)|did not detect)/iu;
  if(noEffect.test(claim)&&!uncertain.test(claim)
    &&/(?:not (?:statistically )?significant|non[\s-]?significant|did not detect|little evidence|no (?:clear|significant|detectable|measurable) (?:evidence|effect|change|difference)|overlap(?:ped)? zero|不显著|未检出|跨(?:过)?零|未发现显著)/iu.test(support))
    add('zero','未检出与零效应','原文提到未检出或不显著。核对估计区间能排除多大变化。');
  if(/(?:前后|差分|各季|所有季|全年|同比|before.and.after|all seasons)/iu.test(claim)
    &&!/(?:缺|不能|不可|无法|仅限|不足|无基|不支持|未观测)/u.test(claim)
    &&/(?:no|missing|without|unavailable|lack\w*|did not|not available|未|缺少|没有|不足).{0,68}(?:before|pre-?(?:treatment|thinning)|baseline|基期|处理前)|(?:before|pre-?(?:treatment|thinning)|baseline|基期|处理前).{0,65}(?:unavailable|missing|not available|not collect|不完|缺|未观测)/iu.test(support))
    add('baseline','基期覆盖','摘录涉及缺少处理前数据。逐组核对时段，缺基期的组不能做前后比较。');
  if(/(?:概率|百分点|percentage points?)/iu.test(claim)
    &&!/(?:不能|无法|并非|边际效应|平均边际|不可|未换算|不代表)/u.test(claim)
    &&/(?:logit|probit|log[- ]odds|odds ratio|逻辑回归|对数几率)/iu.test(support)
    &&!/(?:marginal effect|概率差|边际效应|predicted probabilit)/iu.test(support))
    add('coefficient','模型系数与概率','先查表头与表注。Logit 或 Probit 的原始系数不能直接换算为概率差。');
  if(/(?:证明|导致|必然|引发|causes?|caused by|proves?)/iu.test(claim)
    &&!/(?:不足|不可|不能|无法|尚未|未能|并非|难以|不代表|不意味着|未证明)/u.test(claim)
    &&/(?:cross[- ]sectional|observational|correlation|association|相关性|横截面|观察性)/iu.test(support))
    add('causality','因果依据','摘录涉及相关或观察设计。核对识别条件与替代解释后再决定措辞。');
  if(measurementDiverges(draft))add('values','不同报告','各段标注有差异。保留独立的出处和区间，说明各自适用的条件。');
  return hints;
}
