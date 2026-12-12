// View a validated portable archive in isolation, never load its contents into
// the running project. An optional original is held only by this open viewer.
function studioArchiveIndex(view) {
  const entries=view.instanceResearch?.entries??[];
  const instances=view.project?.researchInstances?.record?.instances??[];
  const data=[],judgments=[];
  for(const entry of entries) {
    const results=entry.results?.records??[];
    const add=(execution,record)=>{
      const target=record?.binding.target??execution?.input.target;
      if(!target||target.projectId!==entry.projectId)return;
      const instance=instances.find(row=>row.id===target.instanceId&&row.sourcePaperId===target.paperId&&row.projectId===entry.projectId);
      const review=entry.reviews?.records?.findLast(r=>record&&r.upstream.some(u=>u.id===record.id));
      const meta=studioCore.studyResultState(record,'historical',review);
      data.push({execution,record,instance,review,meta});
    };
    const seen=new Set();
    for(const ex of entry.executions?.records??[]) {
      const result=results.find(r=>r.execution?.input.requestId===ex.input.requestId);
      if(result)seen.add(result.id);
      add(ex,result);
    }
    for(const record of results)if(!seen.has(record.id))add(record.execution,record);
    if(entry.judgments)judgments.push(...entry.judgments.versions);
  }
  return {data,judgments};
}
function studioArchiveState(row) {
  const ex=row.execution;
  if(!ex)return '手动保存';
  if(ex.state==='returned')return ex.reply?.finish==='max-tokens'?'部分答复 · 截断':row.record?'已保存答复':'有回执 · 未登记为结果';
  if(ex.state==='failed')return ex.code==='TRANSPORT'?'通信失败 · 外端结果未确认':'失败记录';
  return ({refused:'发送前拒绝',rejected:'发送前拒绝',cancelled:'取消记录',pending:'当时等待回复',unknown:'结果不明'})[ex.state]??'状态待核';
}
function StudioArchiveReview({store,view}) {
  const {data,judgments}=React.useMemo(()=>studioArchiveIndex(view),[view]);
  const [index,select]=React.useState(Math.max(0,data.length-1));
  const [page,open]=React.useState(null),[file,setFile]=React.useState(null),[message,warn]=React.useState('');
  const [busy,setBusy]=React.useState(false);
  const generation=React.useRef(0);
  React.useEffect(()=>()=>{generation.current++},[]);
  const row=data[index],ex=row?.execution,record=row?.record;
  const paper=React.useMemo(()=>{
    try{
      if(!row?.instance)return null;
      const {sourcePaperRaw,outputRequirements:requirements}=row.instance;
      return record?.execution?workbenchModelCore.workbenchResultInputSource({record,sourcePaperRaw,requirements}).paper:JSON.parse(sourcePaperRaw);
    }catch{return null}
  },[row]);
  const reference=React.useMemo(()=>{try{return paper?.document?.pdfText&&readingEvidenceCore.pdfSourceReference(paper)}catch{return null}},[paper]);
  const paired=file?.sha===reference?.pdfSha256&&!!file;
  if(!data.length&&!judgments.length)return null;
  const change=index=>{
    generation.current++;setBusy(false);warn('');open(null);select(index);
  };
  const answer=record?.text??ex?.reply?.answer;
  const scope=paper&&ex?studioCore.describeStudyInput(paper.document,ex,answer):null;
  async function match(e) {
    const candidate=e.target.files?.[0];e.target.value='';
    if(!candidate)return;
    const token=++generation.current;
    warn('');setFile(null);setBusy(true);
    try {
      if(candidate.size!==reference.byteLength)throw Error('PDF_SOURCE_MISMATCH');
      const bytes=await candidate.arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      if(digest!==reference.pdfSha256)throw Error('PDF_SOURCE_MISMATCH');
      if(token===generation.current)setFile({sha:digest,file:candidate});
    } catch{if(token===generation.current)warn('原件不匹配或文件无法读取。请选用当时的 PDF。')}
    finally{if(token===generation.current)setBusy(false)}
  }
  const go=n=>{
    if(n>paper.document.pdfText.pages){warn('页号超出当时的 PDF 范围。');return}
    warn('');open(n);
  };
  return h('section',{'data-testid':'studio-archive-review',className:'studio-archive-read'},
    h('h3',null,'历史结果与判断'),
    h('p',{className:'prism-muted'},'来自所选文件 · '+data.length+' 条执行或答复 · '+judgments.length+' 版判断。只读查看，保留当时状态。'),
    data.length?h(React.Fragment,null,
      h('label',null,'选择历史记录',h('select',{value:index,onChange:e=>change(Number(e.target.value))},data.map((item,i)=>{
        const execution=item.execution,platform=execution?.input.execution?.platform;
        const name=item.record?item.meta.provider:({dsh:'DeepSeek',codex:'Codex',zcode:'ZCode'})[platform]??'执行端';
        const role=({plan:'计划',review:'复核建议',step:execution?.basis?.revision?'返修':'执行'})[execution?.mode]??'答复';
        return h('option',{key:i,value:i},[i+1,name,role,studioArchiveState(item),(execution?.input.requestId??item.record?.id)?.slice(0,8)].filter(Boolean).join(' · '));
      }))),
      h('div',{className:'studio-index-head'},h('h4',null,paper?.title||'原论文版本待核对'),
        h('span',{className:ex?.state==='returned'&&ex.reply?.finish==='stop'?'studio-tag':'studio-warning'},studioArchiveState(row))),
      row.review?h('p',null,row.meta.reviewLabel,' · ',row.review.reason):null,
      answer?h('div',{className:'studio-answer'},h(ResearchContent,{text:answer,showRawToggle:false})):
       h('p',{className:'studio-warning'},'文件中没有这次的答复。回到原档案按原请求号查回，不要重新发送。'),
      h(StudioRevision,{execution:ex}),
      ex&&scope?h(StudioSourceSummary,{document:paper.document,execution:ex,answer,onPage:paired?go:null}):null,
      reference?h('div',{className:'studio-archive-original'},
        h('label',null,paired?'更换核对用的 PDF':'选择原版 PDF 核对页码',
          h('input',{type:'file',disabled:busy,accept:'.pdf,application/pdf',onChange:match})),
        paired?h('div',{className:'studio-actions'},h('small',null,'原件指纹一致 · 仅本次查看'),
          studioAction(prismUi.BookOpen,'查看档案原页',()=>go(scope?.direct[0]||1))):
          h('small',null,busy?'正在比对原件…':'文件留在本机，不写入当前原件库。请只选可信来源的 PDF。'),
        message?h('p',{role:'alert'},message):null):null,
      record?h(StudioResultReceipt,{record,review:row.review,current:row.instance?.outputRequirements?.at(-1)}):
        ex?h(React.Fragment,null,h(StudioRequirementsDelta,{used:ex.outputRequirements}),
          h('details',null,h('summary',null,'当时的请求与状态'),
            h('p',null,'请求号 ',ex.input.requestId),h('p',null,ex.state,' ',ex.code),
            h('pre',{className:'studio-preserve'},ex.input.text))):null):null,
    judgments.length?h('details',null,h('summary',null,'查看判断版本 · '+judgments.length),
      judgments.map(({draft:d,revision})=>h('article',{key:d.id+':'+revision},h('h4',null,d.question),
        h('small',null,'第 '+revision+' 版 · '+(d.confirmed?'当时已采纳':'当时待核')),h('p',null,[studioCore.kindLabel(d),d.judgment].filter(Boolean).join(' · ')),
        d.reason?h('p',null,d.reason):null,h('details',null,h('summary',null,'当时的原句与依据'),
          d.anchor?h('blockquote',null,d.anchor.quote):null,d.evidence.map(r=>h('p',{key:r.id},[studioCore.evidenceLine(studioCore.sourceNote(d,r.id)),r.quote].filter(Boolean).join('　'))))))):null,
    page&&paired?h(StudioOriginal,{store,paper,currentPapers:()=>[paper],archiveFile:file.file,firstPage:page,
      direct:scope?.direct??null,range:ex?.basis?.range,returnLabel:'返回历史结果',onDismiss:()=>open(null)}):null);
}
