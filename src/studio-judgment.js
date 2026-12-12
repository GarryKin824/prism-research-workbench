const studyErrors={
  STUDY_REPLY_CHANGED:'原答复与关联版本不符。请从已保存结果重新查看，原记录保留。',
  STUDY_SOURCE_CHANGED:'正文、原件或论文范围已变更。请逐条核对所选依据。',
  STUDY_CONFLICT:'另一处已修改同一条判断。请先保留当前草稿，再打开最新版本对照。',
  STUDY_DRAFT_INVALID:'这份草稿无法安全读取，请保留备份并查看原记录。',
  STUDY_EMPTY:'请填写研究问题和你的判断。',
  STUDY_INCOMPLETE:'请选依据和判断关系。修正原句时也请写明理由。',
  STUDY_TOO_LARGE:'判断记录达到容量上限。请导出项目备份，按问题分项目整理。',
  STUDY_SAVE_UNKNOWN:'尚未确认是否写入。草稿保留，请重新打开判断与写作查看。',
  STUDY_UNVERIFIED:'依据仍待核对。请补齐对应原件，或先保存为待核判断。',
  STUDY_STORAGE:'当前无法保存到本机。请保留此页并导出草稿。',
  STUDY_ATTACHED:'已选择同一处原文。',
};
function studioPending(store,projectId) {
  return studioCore.draftList(store.studyDrafts?.pendingJudgments(projectId)??[],studioCore.readStudyDraft).map(item=>item.draft);
}
function studioCheckOptions(store,currentPapers,mount,operation) {
  const isCurrent=()=>!operation.signal.aborted;
  return {isCurrent,currentPapers,readPdfMap:(paper,reference)=>inspectReadingPdf({store,mount,currentPapers,paper,reference,
    isCurrent,signal:operation.signal,range:null})};
}
const studySourceReasons={textChanged:'正文换版',originalChanged:'原件已变更',unconfirmed:'PDF 出处未确认',
  unbound:'摘录没有当时的原件指纹',missing:'缺少对应原件',noPage:'页码不确定',verificationFailed:'原件或正文未能复核'};
function studioSourceLine(record,paper) {
  if(!paper||!studioCore.studySourceMatches(record,paper))return '原件或正文版本待核对';
  const pages=record.source.pdfOriginal?studioCore.sourcePages(record.source,paper.document?.pdfText):[];
  return pages.length?'PDF 文件内第 '+studioCore.pageListLabel(pages)+' 页 · 保存时的定位':
    '正文字符 '+(record.source.start+1)+'–'+record.source.end;
}
function StudioQuantityReview({draft}) {
  const report=studioCore.checkQuantities(draft.measure,draft.evidence);
  const messages={sign:'检查正负号',unit:'核对单位',statistic:'核对表注中统计量的定义',missing:'选中引文未找到同值',glyph:'引文有未识别字符'};
  return report.hints.length?h('div',{className:'studio-quantity-hints'},h('strong',null,'需对照原页'),
    h('ul',null,report.hints.slice(0,6).map((hint,i)=>h('li',{key:i},hint.value,' · ',messages[hint.type]))),
    report.hints.length>6?h('small',null,'另有 '+(report.hints.length-6)+' 项待核。'):null):
    report.count?h('p',{className:'prism-muted'},'在所选文字找到同值。仍需确认表列、口径和含义。'):null;
}
function StudioExcerptOption({entry,paper,chosen,onChoose,onView,note,onNote,position}) {
  const [candidates,show]=React.useState(false);
  const same=studioCore.studySourceMatches(entry,paper);
  const pages=same&&entry.source.pdfOriginal?studioCore.sourcePages(entry.source,paper.document?.pdfText):[];
  const found=React.useMemo(()=>!same&&candidates?studioCore.quoteCandidates(entry.quote,paper.document):[],[candidates,same,entry,paper.document]);
  return h('section',{className:'studio-attached','data-picked':chosen||undefined},
    h('div',{className:'studio-index-head'},h('strong',null,studioSourceLine(entry,paper)),
      pages.length?studioAction(prismUi.FileSearch,'查看原页',()=>onView(pages[0]),{variant:'ghost'}):null),
    h('blockquote',null,entry.quote),
    h(StudioSourceNotes,{entry,note,onNote,position}),
    entry.judgment?h('p',null,'摘录判断　',entry.judgment):null,
    h('div',{className:'studio-actions'},
      onChoose?studioAction(chosen?prismUi.Minus:prismUi.Plus,chosen?'移出本条':'选作依据',
        ()=>onChoose(entry),{variant:'ghost',disabled:!same&&!chosen}):null,
      !same&&paper.document?studioAction(prismUi.Search,'在当前正文找原句',()=>show(!candidates),{variant:'ghost','aria-expanded':candidates}):null),
    candidates?h(React.Fragment,null,h('small',null,found.length?'找到了相同文字。若确为同一出处，请另选原文，旧记录不改。':'当前正文中没有找到完全相同的原句。'),
      found.map(pos=>h('div',{key:pos.start},h('p',null,pos.before,h('mark',null,entry.quote),pos.after),
        studioAction(prismUi.FileSearch,'去核对字符 '+(pos.start+1),()=>onView(studioCore.sourcePages(pos,paper.document?.pdfText)[0]||1,'text',pos))))):null);
}
function StudioJudgmentEditor({store,paper,projectId,currentPapers,resolve,initial,onSaved,onDismiss}) {
  const namespace=store.getStorageKey(),ids=[projectId,paper.id,initial.id];
  const [draft,setDraft]=React.useState(()=>({...initial,confirmed:false}));
  const savedDraft=React.useRef(store.studyDrafts?.read('judgment',ids)?.text??null);
  const [saveLabel,setLabel]=React.useState(savedDraft.current?'已接续本机草稿':'输入后自动暂存草稿');
  const [unsavedClose,setUnsavedClose]=React.useState(false);
  const [warning,warn]=React.useState(''),[busy,setBusy]=React.useState(false);
  const [excerpts,setExcerpts]=React.useState(null),[original,openOriginal]=React.useState(null);
  const [volatile,setVolatile]=React.useState(false);
  const mount=React.useRef(null),op=React.useRef(null),title=React.useRef(null);
  const [discard,askDiscard]=React.useState(false);
  const isNew=!draft.base;
  const linked=React.useMemo(()=>{
    if(!draft.anchor)return null;
    try{
      const {record}=resolve(draft.anchor.id);
      studioCore.checkStudyBinding(draft,record,{namespace,projectId});
      return {record,data:studioResultData(resolve,record,paper)};
    }catch{return null}
  },[paper,draft.anchor,resolve,namespace,projectId]);
  const record=linked?.record,ex=record?.execution,info=linked?.data;
  const same=!draft.anchor||!!info?.sameDocument;
  const scope=info&&ex&&studioCore.describeStudyInput(info.source.paper.document,ex,draft.anchor.quote);
  const questionId=React.useId();
  const pages=paper.document?.pdfText?.pages;
  React.useEffect(()=>{
    let live=true;
    const read=async(projectId)=>{
      const scope={namespace,projectId,paperId:paper.id};
      return readingEvidenceCore.readReadingLedger(await store.annotationStorage.read(readingEvidenceCore.readingKey(scope)),scope).excerpts;
    };
    Promise.all([read(projectId),read(null)]).then(([project,common])=>{
      if(live)setExcerpts([...project.reverse(),...common.reverse().filter(c=>!project.some(p=>c.id===p.id))]);
    },()=>{if(live){setExcerpts([]);warn('有摘录暂时无法读取。请查看论文阅读页。')}});
    return ()=>{live=false;op.current?.abort()};
  },[store,namespace,projectId,paper.id]);
  React.useEffect(()=>{
    if(!volatile)return;
    const stop=e=>{e.preventDefault();e.returnValue=''};
    window.addEventListener('beforeunload',stop);
    return ()=>window.removeEventListener('beforeunload',stop);
  },[volatile]);
  function cache(value){
    if(!store.studyDrafts)throw Error('STUDY_STORAGE');
    const existing=store.studyDrafts.read('judgment',ids)?.text??null;
    if(existing!==savedDraft.current)throw Error('STUDY_CONFLICT');
    const stored=store.studyDrafts.write('judgment',ids,String(initial.base),value);
    savedDraft.current=value;setVolatile(!stored);
    setLabel(stored?'草稿已暂存到本机':'草稿仅在本页，请先下载。');
  }
  function edit(patch) {
    if(op.current)return;
    setUnsavedClose(false);
    const next={...draft,...patch,confirmed:false};
    if(patch.evidence&&next.annotations)next.annotations={...next.annotations,
      notes:next.annotations.notes.filter(n=>patch.evidence.some(e=>e.id===n.id))};
    setDraft(next);warn('');askDiscard(false);
    try {const text=JSON.stringify(next);studioCore.readStudyDraft(text);if(text.length>200000)throw Error('STUDY_STORAGE');cache(text)}
    catch(e){warn(studyErrors[e.message]??studyErrors.STUDY_STORAGE);setVolatile(true)}
  }
  const annotate=(kind,notes)=>edit({annotations:studioCore.annotateClaim(draft,kind,notes).annotations});
  const setNote=note=>{
    const previous=draft.annotations?.notes??[];
    const notes=previous.some(n=>n.id===note.id)?previous.map(n=>n.id===note.id?note:n):[...previous,note];
    annotate(draft.annotations?.kind??'',notes);
  };
  const attach=row=>{
    if(draft.evidence.length>=12)throw Error('每条判断最多选 12 段依据。');
    if(draft.evidence.some(e=>e.source.sha256===row.source.sha256&&e.source.start===row.source.start
      &&e.source.end===row.source.end))throw Error(studyErrors.STUDY_ATTACHED);
    edit({evidence:[...draft.evidence,row]});
  };
  function addExisting(row){try{attach(row)}catch(e){warn(e.message)}}
  function choose(page=1,mode,position=null){
    if(!paper.document)return;
    if(pages&&(page<1||page>pages)){warn('提及的页号超出当前 PDF，请先核对页序。');return}
    openOriginal({page,mode:mode||(pages?'tables':'text'),position});
  }
  async function save(confirmed){
    if(op.current)return;
    warn('');
    const signal=new AbortController();op.current=signal;setBusy(true);
    try {
      const next={...draft,confirmed};
      const notebook=studioCore.studyNotebook({storage:store.annotationStorage,namespace,projectId});
      const verify=()=>{
        if(signal.signal.aborted)throw Error('STUDY_SOURCE_CHANGED');
        if(draft.anchor)studioCore.checkStudyBinding(draft,resolve(draft.anchor.id).record,{namespace,projectId});
        return currentPapers().find(p=>p.id===paper.id);
      };
      verify();
      if(confirmed){
        if(!same)throw Error('STUDY_SOURCE_CHANGED');
        const [audit]=await studioCore.inspectJudgmentSources([{draft:next}],studioCheckOptions(store,currentPapers,mount.current,signal));
        if(!audit.ready){
          const item=audit.checks.find(c=>c.status==='pending');
          warn(studySourceReasons[item?.reason]||studyErrors.STUDY_UNVERIFIED);return;
        }
      }
      const book=await notebook.save(next,{result:record,verify});
      if(signal.signal.aborted)return;
      const saved=book.versions.findLast(entry=>entry.draft.id===draft.id);
      if(savedDraft.current!==null&&store.studyDrafts?.read('judgment',ids)?.text===savedDraft.current)cache(null);
      onSaved(saved);
    } catch(e) {
      if(!signal.signal.aborted)warn(studyErrors[e.message]??'保存未确认，请重新打开查看。草稿已保留。');
    } finally{
      if(!signal.signal.aborted){op.current=null;setBusy(false)}
    }
  }
  const filtered=excerpts?.filter(e=>!draft.evidence.some(a=>a.id===e.id))??[];
  const needsReason=draft.anchor&&(draft.anchor.quote.trim()!==draft.judgment.trim()||ex?.reply.finish==='max-tokens');
  const filled=!!(draft.question.trim()&&draft.judgment.trim());
  const ready=filled&&same&&!!draft.evidence.length&&draft.relation!=='pending'&&(!needsReason||draft.reason.trim());
  const issue=!filled?'填写问题和判断':!same?'原答复或论文版本待核':!draft.evidence.length?'选择原文依据':draft.relation==='pending'?'选择判断关系':
    needsReason&&!draft.reason.trim()?'说明改写理由':'采纳只写入判断，不代替步骤复核';
  const cached=savedDraft.current!==null;
  const getDraft=()=>downloadReadingData(JSON.stringify(draft,null,2),'PRISM-判断草稿.json');
  const focusPage=scope?.leads.find(p=>p<=pages)??scope?.direct[0]??1;
  return h(StudioDialog,{name:isNew?(draft.anchor?'核对这句话':'记录判断'):'修订判断 · 第 '+draft.base+' 版',onDismiss,
    beforeDismiss:()=>{if(busy)return false;if(!volatile)return true;setUnsavedClose(true);return false},
    className:'studio-check',initial:title,footer:h(React.Fragment,null,
      h('div',{className:'studio-original-status'},warning?h('span',{role:'alert',className:'studio-warning'},warning):
        h('span',{role:'status'},busy?'正在核对来源和保存记录…':saveLabel),
        h('small',null,issue)),
      h('div',{className:'studio-actions'},
        volatile?studioAction(prismUi.Download,'下载草稿',getDraft):null,
        volatile&&unsavedClose?studioAction(null,'已知草稿未保存，仍关闭',onDismiss):null,
        cached?discard?h(React.Fragment,null,
          studioAction(null,'继续编辑',()=>askDiscard(false)),
          studioAction(null,'确认放弃本次草稿',()=>{try{cache(null);onDismiss()}catch{warn(studyErrors.STUDY_CONFLICT)}})):
          studioAction(null,'放弃草稿',()=>askDiscard(true),{disabled:busy,variant:'ghost'}):null,
        studioAction(prismUi.Bookmark,'先留待核',()=>save(false),{disabled:busy||!filled}),
        studioAction(prismUi.Check,'确认采纳',()=>save(true),{disabled:busy||!ready,className:'prism-primary'})))},
    h('div',{className:'studio-check-grid'},
      h('div',{className:'studio-check-left'},
        h('h3',null,paper.title),
        draft.anchor?h('div',{className:'studio-claim'},
          h('small',null,'答复原句',ex?.reply.finish==='max-tokens'?' · 截断片段':''),
          h('blockquote',null,draft.anchor.quote),
          !same?h('p',{className:'studio-warning'},'版本不匹配，旧句保留。当前正文不作为当时的依据。'):null,
          info&&ex?h(StudioSourceSummary,{execution:ex,document:info.source.paper.document,answer:draft.anchor.quote,
            onPage:same&&pages?n=>choose(n):null,omitQuestion:true}):null,
          ex?h(StudioRequirementsDelta,{used:ex.outputRequirements,current:info?.current}):null):null,
        h('div',{className:'studio-index-head'},h('h3',null,'原文依据',draft.evidence.length?' · '+draft.evidence.length:''),
          studioAction(prismUi.FileSearch,pages?'对照原页':'选取原文',()=>choose(focusPage),
            {'aria-haspopup':'dialog',disabled:!paper.document||busy})),
        draft.evidence.map((e,index)=>h(StudioExcerptOption,{key:e.id,entry:e,chosen:true,paper,onView:choose,
          note:studioCore.sourceNote(draft,e.id),onNote:setNote,position:index+1,
          onChoose:()=>edit({evidence:draft.evidence.filter(item=>item.id!==e.id)})})),
        filtered.length?h('details',{open:!draft.evidence.length},h('summary',null,'已有摘录 · '+filtered.length),
          filtered.map(row=>h(StudioExcerptOption,{key:row.id,entry:row,paper,onView:choose,onChoose:addExisting}))):
          !draft.evidence.length?h('small',null,pages?'点页码、表格行号或选择原文，把核对过的文字放在这里。':'从保存的正文中选择依据。'):null),
      h('div',{className:'studio-check-fields'},
        h('label',{htmlFor:questionId},'研究问题'),h('textarea',{id:questionId,maxLength:2500,rows:2,
          placeholder:'这条判断回答什么问题？',value:draft.question,onChange:e=>edit({question:e.target.value})}),
        h('div',{className:'studio-index-head'},h('label',{htmlFor:questionId+'-judgment'},'我的判断'),
          draft.anchor?studioAction(prismUi.Copy,'带入原句',()=>edit({judgment:draft.anchor.quote}),
            {disabled:!!draft.judgment||draft.anchor.quote.length>6000,variant:'ghost'}):null),
        h('textarea',{ref:title,id:questionId+'-judgment',rows:4,maxLength:6000,placeholder:'先写结论，保留比较对象、条件和不确定性。',
          value:draft.judgment,onChange:e=>edit({judgment:e.target.value})}),
        h(StudioClaimPrompts,{draft}),
        h('label',{className:'studio-kind-field'},'判断性质',h('select',{value:draft.annotations?.kind??'',
          onChange:e=>annotate(e.target.value,draft.annotations?.notes??[])},h('option',{value:''},'可选'),
          Object.entries(studioCore.CLAIM_KINDS).map(([k,v])=>h('option',{key:k,value:k},v)))),
        h('fieldset',{className:'studio-relations'},h('legend',null,'依据与主张的关系'),
          Object.entries(studioCore.RELATIONS).map(([value,label])=>h('label',{key:value},
            h('input',{type:'radio',name:questionId+'-relation',value,checked:value===draft.relation,onChange:()=>edit({relation:value})}),label))),
        h('label',{htmlFor:questionId+'-reason'},needsReason?'判断依据与改写理由':'判断依据与限定'),
        h('textarea',{id:questionId+'-reason',rows:3,maxLength:2500,value:draft.reason,placeholder:'哪些事实支持、限制或改变了原判断？',
          onChange:e=>edit({reason:e.target.value})}),
        h('details',{className:'studio-measures'},h('summary',null,'记录数值、表列与比较口径'),
          h('div',null,Object.entries(studioCore.MEASURES).map(([field,label])=>h('label',{key:field},label,
            h('input',{maxLength:500,value:draft.measure[field],onChange:e=>edit({measure:{...draft.measure,[field]:e.target.value}})}))))),
        h(StudioQuantityReview,{draft}),h(StudioDifference,{draft,edit}))),
    h('div',{hidden:true,ref:mount}),
    original?h(StudioOriginal,{store,paper,currentPapers,firstPage:original.page,initialView:original.mode,position:original.position,
      claim:draft.anchor?.quote??draft.question,returnLabel:'返回判断',direct:same&&scope?scope.direct:null,range:ex?.basis?.range,
      onDismiss:()=>openOriginal(null),onCapture:next=>{
        attach({...next,savedAt:new Date().toISOString()});openOriginal(null);
      }}):null);
}

// The difference calculator is a scratch pad until the reader inserts a line.
function StudioDifference({draft,edit}) {
  const [data,change]=React.useState({type:'',left:'',right:'',value:''});
  const result=studioCore.differenceDirection(data);
  const field=(key,title,max=50)=>h('label',null,title,h('input',{value:data[key],maxLength:max,
    onChange:e=>change({...data,[key]:e.target.value})}));
  const append=(line)=>studioAction(prismUi.Plus,'加入判断依据',()=>{
    if(!line)return;
    edit({reason:[draft.reason.trimEnd(),line].filter(Boolean).join('\n')});
  },{variant:'ghost',disabled:!line||draft.reason.includes(line)||draft.reason.length+line.length+1>2500});
  return h('details',{className:'studio-difference'},
    h('summary',null,'核对差值方向与百分点'),
    h('p',{className:'prism-muted'},'只对原文明确报告的差值换向。相对增幅、赔率比和回归系数不能在这里换算。'),
    h('label',null,'原始差值的口径',h('select',{value:data.type,onChange:e=>change({...data,type:e.target.value})},
      h('option',{value:''},'选择口径'),h('option',{value:'gap'},'同单位差值，不换算单位'),
      h('option',{value:'proportion'},'概率之差（小数）'),h('option',{value:'points'},'概率之差（百分点）'))),
    h('div',{className:'studio-difference-form'},field('left','被减组'),field('right','参照组'),field('value','原差值',32)),
    h('small',null,'按原表方向填写。只有加入判断依据的行会随草稿保留。'),
    result.reason?h('p',null,result.reason):h('div',{className:'studio-computed'},
      h('p',null,result.forward,append(result.forward)),
      h('p',null,result.reverse,append(result.reverse)),
      h('small',null,'如需引用区间，换向后也要交换端点并取相反数。')));
}
function StudioSourceNotes({entry,note,onNote,position}) {
  const current=note||studioCore.emptySourceNote(entry.id);
  const line=studioCore.evidenceLine(note);
  if(!onNote)return line?h('p',{className:'studio-source-facts'},line):null;
  return h('details',{className:'studio-source-note'},
    h('summary',null,line||'标注这段来源'),
    h('fieldset',null,h('legend',null,'引文 '+position+' 的标注'),
      h('label',null,'证据作用',h('select',{value:current.role,onChange:e=>onNote({...current,role:e.target.value})},
        h('option',{value:''},'选择作用'),Object.entries(studioCore.SOURCE_ROLES).map(([key,label])=>h('option',{value:key,key},label)))),
      Object.entries(studioCore.NOTE_FIELDS).map(([key,label])=>h('label',{key},label,
        h('input',{maxLength:300,value:current[key],onChange:e=>onNote({...current,[key]:e.target.value})})))),
    note?h(StudioQuantityReview,{draft:{measure:note,evidence:[entry]}}):null);
}
function StudioClaimPrompts({draft}) {
  const hints=studioCore.claimChecks(draft);
  if(!hints.length)return null;
  return h('aside',{className:'studio-quantity-hints','aria-label':'判断核对提示'},
    hints.map(item=>h('p',{key:item.code},h('strong',null,item.label,'　'),item.action)));
}

function StudioExcerptAction({store,projectId,paper,currentPapers,record,question='',disabled=false}) {
  const [current,set]=React.useState(null),[notice,report]=React.useState(null);
  const [waiting,wait]=React.useState(false),running=React.useRef(null);
  const scope={namespace:store.getStorageKey(),projectId,paperId:paper.id};
  React.useEffect(()=>()=>{running.current=null},[paper.id,projectId]);
  if(!projectId||!studioCore.studySourceMatches(record,paper))return null;
  const begin=async event=>{
    if(disabled||running.current)return;
    event.currentTarget.focus({preventScroll:true});
    const op={};running.current=op;report(null);wait(true);
    try{
      await readingEvidenceCore.verifyComparisonSource({scope,storage:store.annotationStorage,record,currentPapers});
      const active=currentPapers().find(p=>p.id===paper.id);
      if(!active||!studioCore.studySourceMatches(record,active))throw Error('STUDY_SOURCE_CHANGED');
      if(op!==running.current)return;
      const initial=studioCore.newStudyDraft({paper:active,question:question.length<=2500?question:''});
      set({...initial,evidence:[record],judgment:record.judgment});
    }catch{if(op===running.current)report({error:'这条摘录或正文已有变化，请重新读取。'})}
    finally{if(op===running.current){running.current=null;wait(false)}}
  };
  return h(React.Fragment,null,
    studioAction(prismUi.PencilLine,waiting?'正在核对…':'从摘录写判断',begin,{disabled:disabled||waiting,variant:'ghost','aria-haspopup':'dialog'}),
    notice?h('p',{className:'prism-muted',role:notice.error?'alert':'status'},notice.error||notice.text):null,
    current?h(StudioJudgmentEditor,{key:current.id,store,projectId,paper,currentPapers,initial:current,
      onSaved:r=>{set(null);report({text:(r.draft.confirmed?'判断已采纳':'已保存待核判断')+'，可在「判断与写作」继续编辑。'})},
      onDismiss:()=>{set(null);if(studioPending(store,projectId).some(d=>d.id===current.id))report({text:'草稿可在「判断与写作」接续。'})}}):null);
}

// Excerpts captured during a result check are private to that judgment until
// the reader opts in. Reuse an existing selection instead of overwriting it.
function StudioKeepEvidence({store,projectId,entry,draft,currentPapers,paper}) {
  const [busy,wait]=React.useState(false),[notice,report]=React.useState(null);
  const active=React.useRef(null),mount=React.useRef(null);
  React.useEffect(()=>()=>active.current?.abort(),[]);
  const save=async()=>{
    if(active.current)return;
    const op=new AbortController();active.current=op;wait(true);report(null);
    const assertCurrent=()=>{
      const p=currentPapers().find(r=>r.id===paper.id);
      if(op.signal.aborted||!p||!studioCore.studySourceMatches(entry,p))throw Error('STUDY_SOURCE_CHANGED');
      return p.document;
    };
    try{
      assertCurrent();
      const scope={namespace:store.getStorageKey(),projectId,paperId:paper.id};
      const client=readingEvidenceCore.createReadingEvidence({scope,storage:store.annotationStorage,currentDocument:assertCurrent});
      const same=r=>r.quote===entry.quote&&r.source.start===entry.source.start&&r.source.end===entry.source.end
        &&r.source.sha256===entry.source.sha256&&r.source.pdfOriginal?.sha256===entry.source.pdfOriginal?.sha256;
      const existing=(await client.read()).excerpts.find(same);
      assertCurrent();
      if(existing){report({text:'项目已有这处摘录，保留原有判断。'});return}
      const [checked]=await studioCore.inspectJudgmentSources([{draft:{...draft,evidence:[entry]}}],
        studioCheckOptions(store,currentPapers,mount.current,op));
      if(!checked.ready)throw Error('STUDY_UNVERIFIED');
      assertCurrent();
      const {savedAt,...fields}=entry;
      const written=await client.save({...fields,judgment:entry.judgment||draft.judgment});
      if(!written.excerpts.some(same))throw Error('STUDY_SAVE_UNKNOWN');
      report({text:'已保存到项目摘录，可在摘录对照和研究论证中选用。'});
    }catch(e){
      if(!op.signal.aborted)report({error:studyErrors[e.message]||'请先查看项目摘录。未确认写入，原判断保留。'});
    }finally{if(!op.signal.aborted){wait(false);active.current=null}}
  };
  return h('div',{className:'studio-keep-source'},
    h('div',{ref:mount,hidden:true}),
    notice?h('small',{role:notice.error?'alert':'status'},notice.text||notice.error):
      h(React.Fragment,null,studioAction(prismUi.Bookmark,busy?'正在核对…':'存为项目摘录',save,{disabled:busy,variant:'ghost'}),
        h('small',null,'带上这段原文与',entry.judgment?'摘录原有判断':'本版判断','，方便对照和论证。')));
}
