function studioResultData(resolve,record,paper) {
  try {
    const saved=resolve(record.id);
    if(saved.record.sha256!==record.sha256)throw Error('STUDY_REPLY_CHANGED');
    const source=record.execution?workbenchModelCore.workbenchResultInputSource(saved):{paper:JSON.parse(saved.sourcePaperRaw)};
    const before=readingEvidenceCore.pdfSourceReference(source.paper);
    const after=readingEvidenceCore.pdfSourceReference(paper);
    const sameDocument=source.paper.id===paper.id&&source.paper.document?.sha256===paper.document?.sha256&&
      source.paper.document?.text===paper.document?.text&&before?.pdfSha256===after?.pdfSha256;
    return {source,sameDocument,question:record.execution?.basis?.question??'',
      current:flowOutputRequirementsCore.currentOutputRequirements({outputRequirements:saved.requirements}),
      name:saved.nodeName||'研究步骤'};
  } catch {return null}
}
function studioDirection(event) {
  if(event.altKey||event.ctrlKey||event.metaKey||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229)return;
  const rows=Array.from(event.currentTarget.querySelectorAll('button:not(:disabled)'));
  const i=rows.indexOf(event.target);
  if(i<0||!rows.length)return;
  const next=({Home:0,End:rows.length-1,ArrowUp:Math.max(0,i-1),ArrowDown:Math.min(i+1,rows.length-1)})[event.key];
  if(next===undefined)return;
  event.preventDefault();rows[next].focus();
}
function StudioSentencePicker({record,onDismiss,onPick,pending}) {
  const [term,setTerm]=React.useState('');
  const sentences=React.useMemo(()=>studioCore.resultSentences(record.text),[record.text]);
  const shown=sentences.filter(s=>s.quote.toLowerCase().includes(term.trim().toLowerCase()));
  const [number,setNumber]=React.useState(60);
  return h(StudioDialog,{name:'选一句核对',onDismiss,className:'studio-sentences'},
    h('input',{value:term,type:'search','data-first':'','aria-label':'查找答复原句',placeholder:'搜索答复中的表述、数字或页码',
      onChange:e=>{setTerm(e.target.value);setNumber(60)}}),
    h('p',{className:'prism-muted',role:'status'},shown.length?'共 '+shown.length+' 条 · 选择后保留原句，另写你的判断。':'答复中找不到匹配的句子。'),
    h('ol',{onKeyDown:studioDirection},shown.slice(0,number).map(part=>{
      const cached=pending?.find(d=>d.anchor?.id===record.id&&d.anchor.start===part.start&&d.anchor.end===part.end);
      return h('li',{key:part.start},h('button',{type:'button',variant:'ghost',onClick:()=>onPick(part,cached)},
        h('span',null,part.quote),cached?h('small',null,'有草稿'):studioIcon(prismUi.ChevronRight,15)));
    })),number<shown.length?studioAction(prismUi.Plus,'显示更多原句',()=>setNumber(number+60)):null);
}
function StudioRevision({execution,onPrevious}) {
  const revision=execution?.basis?.revision;
  if(!revision || !execution.reply)return null;
  const {original,review}=revision;
  const diff=studioCore.compareRequirements({text:original.text},{text:execution.reply.answer});
  return h('details',{className:'studio-revision'},
    h('summary',null,'返修前后对照',diff.kind==='same'?' · 原文相同':''),
    h('p',{className:'studio-preserve'},h('strong',null,'本次修改意见　'),review.text),
    h('div',{className:'studio-diff'},
      h('div',null,h('h4',null,'返修前'),h('p',null,diff.prefix,h('del',null,diff.removed),diff.suffix)),
      h('div',null,h('h4',null,'本次答复'),h('p',null,diff.prefix,h('ins',null,diff.added),diff.suffix))),
    diff.kind!=='same'?h('p',{className:'prism-muted'},'标出首处至末处改动之间的文字，中间可能含相同段落。'):null,
    onPrevious?studioAction(prismUi.ArrowLeft,'查看返修前的答复和出处',onPrevious,{variant:'ghost'}):null);
}
function StudioResultReceipt({record,review,current}) {
  const ex=record.execution;
  return h(React.Fragment,null,
    ex?h(StudioRequirementsDelta,{used:ex.outputRequirements,current}):null,
    h('details',{className:'studio-receipt'},h('summary',null,ex?'执行回执':'保存信息'),
      h('p',null,record.sourceLabel),
      ex?h(React.Fragment,null,h('p',null,executionTargetsCore.executionChoiceLabel(ex.input.execution),' · ',
          ex.input.execution?.channel==='manual'?'外部答复由用户登记':ex.input.execution?.channel==='automatic'?'外部自动执行回执':'宿主回执'),
        h('p',null,'请求号 ',ex.input.requestId,
          ex.reply.externalSessionId?' · 外部会话 '+ex.reply.externalSessionId:'',
          ex.reply.externalTurnId?' · 外部执行 '+ex.reply.externalTurnId:''),
        h('p',null,ex.reply.finish==='max-tokens'?'输出上限截断。':ex.reply.finish==='stop'?'正常结束。':'结束原因待核。'),
        h('p',null,'原步骤 Prompt 指纹 ',ex.originalPromptSha256),
        h('p',null,'实际发送文本指纹 ',ex.input.promptSha256),
        h('p',null,'来源指纹 ',ex.input.sourceSha256),
        ex.reply.usage?h('p',null,ex.reply.usage.totalTokens===undefined?'':'总计 '+ex.reply.usage.totalTokens+' tokens · ',
          '未缓存输入 ',ex.reply.usage.inputTokens??'未回传',' · 缓存命中 ',ex.reply.usage.cacheReadTokens??'未回传',
          ' · 缓存写入 ',ex.reply.usage.cacheWriteTokens??'未回传',' · 输出 ',ex.reply.usage.outputTokens??'未回传',' tokens'):null,
        h('details',null,h('summary',null,'实际请求全文'),h('pre',{className:'studio-preserve'},ex.input.text))):null,
      h('p',null,'答复指纹 ',record.sha256),
      h('details',null,h('summary',null,'保存时的步骤指令'),h('pre',{className:'studio-preserve'},record.prompt)),
      review?h('div',{className:'studio-preserve'},'当时的复核意见　',review.reason):null));
}
function StudioResultDesk({store,deskJump,finishDeskJump,summary,paper,projectId,currentPapers,onInspect,onNotebook}) {
  const key=store.getStorageKey()+':reviewing:'+JSON.stringify([projectId,paper.id]);
  const [id,choose]=React.useState(()=>{try{return localStorage.getItem(key)}catch{return null}});
  const [dialog,setDialog]=React.useState(null);
  const [notice,setNotice]=React.useState(''),[pending,setPending]=React.useState([]);
  const [term,setTerm]=React.useState('');
  const detail=React.useRef(null);
  const {results,sourceForResult:resolve}=summary;
  const list=React.useMemo(()=>results.map(item=>({
    ...item,meta:studioCore.studyResultState(item.record,item.status,item.review),
    title:item.name||'步骤答复',
  })),[results]);
  const visible=list.filter(({record:r,title,meta:m})=>[r.text,title,m.provider,r.execution?.input.requestId]
    .some(t=>t?.toLowerCase().includes(term.trim().toLowerCase())));
  const selected=visible.find(row=>row.record.id===id)??visible[0];
  const record=selected?.record,metadata=selected?.meta,ex=record?.execution;
  const info=React.useMemo(()=>record?studioResultData(resolve,record,paper):null,[record,paper,resolve]);
  const previous=ex?.basis?.revision?.original;
  const match=previous&&list.find(({record:r})=>r.id===previous.id&&r.sha256===previous.sha256&&r.text===previous.text);
  const logged=record&&pending.filter(d=>d.anchor?.id===record.id);
  const follow=record&&list.findLast(({record:r})=>r.binding.target.nodeId===record.binding.target.nodeId
    && r.binding.target.instanceId===record.binding.target.instanceId&&Date.parse(r.createdAt)>Date.parse(record.createdAt));
  const refreshDrafts=()=>{
    try{setPending(studioPending(store,projectId).filter(d=>d.paperId===paper.id))}
    catch{setNotice('部分判断草稿无法读取。原记录已保留。')}
  };
  React.useEffect(refreshDrafts,[store,projectId,paper.id]);
  function select(id,viaLink=false) {
    choose(id);setNotice('');
    if(viaLink)setTerm('');
    try{localStorage.setItem(key,id)}catch{}
    if(viaLink)requestAnimationFrame(()=>detail.current?.focus());
  }
  React.useEffect(()=>{
    if(deskJump?.view!=='saved')return;
    if(deskJump.paperId===paper.id&&deskJump.projectId===projectId&&list.some(r=>r.record.id===deskJump.id))
      select(deskJump.id,true);
    else setNotice('指定的答复不在当前记录里。请核对项目和版本。');
    finishDeskJump(deskJump);
  },[deskJump,list,projectId,paper.id]);
  function original(page){
    if(!info?.sameDocument||!paper.document?.pdfText||page>paper.document.pdfText.pages) {
      setNotice('当前存档无法核对这页。可查看保存时的输入出处。');return;
    }
    setDialog({kind:'original',page});
  }
  function openCheck(part,cached){
    try {
      resolve(record.id);
      const draft=cached??studioCore.newStudyDraft({paper,question:info.question,anchor:studioCore.resultAnchor(record,part)});
      setDialog({kind:'check',draft});
    }catch{setDialog(null);setNotice('答复来源已变动，请重开本篇结果。')}
  }
  function close(){setDialog(null);refreshDrafts()}
  const reviewable=info&&metadata?.canCheck;
  const pdf=info?.sameDocument&&paper.document?.pdfText;
  const scope=ex&&info?studioCore.describeStudyInput(info.source.paper.document,ex,record.text):null;
  return h('div',{className:'studio-result-desk'},
    h('aside',{className:'studio-results-index','aria-label':'答复版本'},
      h('div',{className:'studio-index-head'},h('h3',null,'本篇已保存结果'),h('span',{className:'studio-count'},list.length)),
      list.length>3?h('input',{type:'search',value:term,'aria-label':'筛选答复',placeholder:'查找答复或请求号',onChange:e=>setTerm(e.target.value)}):null,
      h('ol',{onKeyDown:studioDirection},visible.map(({record:r,title,meta:m})=>h('li',{key:r.id},
        h('button',{type:'button',variant:'ghost','aria-current':r.id===record?.id?'true':undefined,onClick:()=>select(r.id)},
          h('span',{className:'studio-index-date'},m.provider,' · ',new Date(r.createdAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})),
          h('strong',null,title),
          h('span',null,m.partial?h('span',{className:'studio-warning'},'输出截断'):m.role==='返修'?'返修 · '+m.label:m.label)))))),
    selected?h('article',{className:'studio-result-detail',ref:detail,tabIndex:-1},
      h('div',{className:'studio-index-head'},h('div',null,h('h3',null,selected.title,' · ',metadata.role),
        h('p',{className:'prism-muted'},metadata.provider,' · ',metadata.label,' · ',metadata.reviewLabel)),
        studioAction(prismUi.ScanSearch,'核对这句话',()=>setDialog({kind:'sentences'}),
          {'aria-haspopup':'dialog',className:'prism-primary',disabled:!reviewable})),
      notice?h('p',{role:'status',className:'studio-mini-notice'},notice,
        studioAction(prismUi.ArrowRight,'判断与写作',onNotebook,{variant:'ghost'})):null,
      logged.length?h('div',{className:'studio-draft-list'},logged.map(d=>studioAction(prismUi.PencilLine,
        '继续草稿 · '+(d.judgment||d.anchor.quote).slice(0,40),()=>openCheck(null,d),{key:d.id,disabled:!reviewable}))):null,
      metadata.partial?h('p',{className:'studio-warning',role:'status'},'部分答复 · '+(ex.reply.route?.maxTokens===512?'512 token 上限截断':'输出达到上限'),
        follow?studioAction(prismUi.ArrowRight,'查看同一步的后续答复',()=>select(follow.record.id,true),{variant:'ghost'}):null):null,
      !info||!info.sameDocument?h('p',{className:'studio-warning'},info?'当前原件或正文与保存时不同，已保留当时的文字。':'此条来源待核对。保留原答复，暂停新增关联。'):null,
      h('div',{className:'studio-answer'},h(ResearchContent,{text:record.text})),
      h(StudioRevision,{execution:ex,onPrevious:match?()=>select(previous.id,true):null}),
      ex&&info?h('div',{className:'studio-result-source'},
        h(StudioSourceSummary,{document:info.source.paper.document,execution:ex,answer:record.text,onPage:pdf?original:null}),
        h('div',{className:'studio-actions'},
          ex.includeDocument?studioAction(prismUi.FileSearch,'核对输入出处',()=>onInspect(record,selected.review),{'aria-haspopup':'dialog'}):null,
          pdf?studioAction(prismUi.BookOpen,'翻阅 PDF',()=>original(scope.direct[0]||1),{'aria-haspopup':'dialog'}):null)):null,
      h(StudioResultReceipt,{record,review:selected.review,current:info?.current})):
      h('p',{role:'status'},'找不到这条答复。试试更短的关键词。'),
    dialog?.kind==='original'?h(StudioOriginal,{store,paper,currentPapers,firstPage:dialog.page,
      direct:scope.direct,range:ex.basis?.range,onDismiss:close,returnLabel:'返回答复'}):null,
    dialog?.kind==='sentences'?h(StudioSentencePicker,{record,onDismiss:close,onPick:openCheck,pending:logged}):null,
    dialog?.kind==='check'?h(StudioJudgmentEditor,{key:dialog.draft.id,store,paper,projectId,currentPapers,
      initial:dialog.draft,resolve,onDismiss:close,onSaved:row=>{
        close();setNotice(row.draft.confirmed?'已采纳到研究笔记。':'已保存为待核判断。');
      }}):null);
}
