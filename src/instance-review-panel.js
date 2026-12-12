function InstanceReviewPanel({store,projectId,instanceId,workflowVersion}){
 const storage=globalThis.localStorage,withLock=typeof globalThis.navigator?.locks?.request==='function'?(k,f)=>globalThis.navigator.locks.request(k,{mode:'exclusive'},f):undefined;
 const [reload,setReload]=React.useState(0),[data,setData]=React.useState(null),[runId,setRunId]=React.useState(''),[status,setStatus]=React.useState('unverified'),[note,setNote]=React.useState(''),[excerpt,setExcerpt]=React.useState(''),[preview,setPreview]=React.useState(null),[ack,setAck]=React.useState(false),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const controller=React.useMemo(()=>createInstanceReviewController({store,storage,withLock}),[store,projectId,instanceId,workflowVersion,reload]),life=React.useRef(null);if(life.current?.controller!==controller)life.current={controller,live:false};const token=life.current,current=()=>life.current===token&&token.live;
 React.useEffect(()=>{token.live=true;setData(null);setRunId('');setNote('');setExcerpt('');setPreview(null);setAck(false);setBusy(false);setError('');controller.initialize().then(s=>{if(current())setData(s)}).catch(e=>{if(current())setError(e.message)});return()=>{token.live=false}},[controller]);
 const invalidate=()=>{setPreview(null);setAck(false)};
 async function action(fn){if(busy||!current())return;setBusy(true);setError('');try{await fn();const s=await controller.snapshot();if(current())setData(s)}catch(e){if(current()){setError(e.message+(e.message.includes('UNKNOWN')?'；请刷新核对，不重复提交。':''));invalidate()}}finally{if(current())setBusy(false)}}
 const candidates=(data?.candidates??[]).filter(r=>r.instanceId===instanceId&&r.projectId===projectId),selected=candidates.find(r=>r.runId===runId),records=(data?.records??[]).filter(r=>r.binding.instanceId===instanceId&&r.binding.projectId===projectId),disabled=busy||!data||!withLock;
 return h('section',{'data-testid':'instance-review','aria-busy':busy,style:{...box,marginTop:16}},h('h3',null,'当前实例人工审核与证据笔记'),h('p',null,'只记录人工意见，不自动审核通过，不发出返工指令，不改变运行或权限。引用的是合成运行产物，不是论文原文或独立科学证据。旧共享审核历史不迁移。'),h('p',null,'项目：',projectId,'；实例：',instanceId),error?h('p',{role:'alert'},error):null,h('button',{disabled:busy,onClick:()=>setReload(x=>x+1)},'刷新实例审核证据'),h('label',null,'固定运行版本 ',h('select',{'aria-label':'实例审核运行',disabled,value:runId,onChange:e=>{setRunId(e.target.value);setExcerpt('');invalidate()}},h('option',{value:''},'明确选择完成运行'),candidates.map(r=>h('option',{key:r.runId,value:r.runId},r.runId+' / 图v'+r.graphVersion)))),selected?h('div',null,h('p',null,'固定产物SHA256：',selected.artifactSha256),h('pre',{style:{whiteSpace:'pre-wrap',maxHeight:200,overflow:'auto'}},selected.artifactText)):null,h('label',null,'记录类型 ',h('select',{'aria-label':'实例审核笔记类型',value:status,disabled,onChange:e=>{setStatus(e.target.value);invalidate()}},h('option',{value:'unverified'},'待核查'),h('option',{value:'needs_changes'},'人工建议修改（不自动返工）'),h('option',{value:'comment'},'人工意见（不代表通过）'))),h('textarea',{'aria-label':'实例人工审核备注',value:note,disabled,onChange:e=>{setNote(e.target.value);invalidate()},placeholder:'写明疑问、限制或建议',style:field}),h('textarea',{'aria-label':'实例固定产物摘录',value:excerpt,disabled,onChange:e=>{setExcerpt(e.target.value);invalidate()},placeholder:'留空保存完整合成产物；或填写上方产物的原文片段',style:field}),h('button',{disabled:disabled||!selected||!note.trim(),onClick:()=>action(async()=>{const p=await controller.prepare({instanceId,workflowSha256:selected.workflowSha256,runId,status,note,excerpt:excerpt||selected.artifactText});if(current()){setPreview(p);setAck(false)}})},'预览实例审核记录'),preview?h('div',null,h('pre',{style:{whiteSpace:'pre-wrap',maxHeight:350,overflow:'auto'}},JSON.stringify(preview,null,2)),h('label',null,h('input',{'aria-label':'确认实例审核绑定',type:'checkbox',checked:ack,disabled:busy,onChange:e=>setAck(e.target.checked)}),'已核对实例、运行和摘录；不是执行授权'),h('button',{disabled:disabled||!ack,onClick:()=>action(async()=>{await controller.confirm(preview,current);if(current()){invalidate();setNote('');setExcerpt('')}})},'确认保存实例审核笔记')):null,h('h4',null,'本实例固定证据历史'),records.length?records.map(r=>h('details',{key:r.id??r.sha256},h('summary',null,r.status,' · ',r.binding.runId,' · ',r.inspection?.current?'当前引用':'历史引用/存在漂移'),h('pre',{style:{whiteSpace:'pre-wrap'}},JSON.stringify(r,null,2)))):h('p',null,'尚无人工审核记录。'));
}

// Independent explicit human decisions; never promotes a synthetic run or calls a model.
function InstanceReviewDecisionPanel({store,target,guided=false,verifyNavigation,disabled,paper,drafts,onDrafts,onNextNavigate,canNextNavigate,onReviewCommitted,nodeNames={}}){
 const key=JSON.stringify([target.namespace,target.projectId,target.paperId,target.instanceId,target.nodeId]),draft=drafts[key]||{target:null,selectedRecordIds:[],decision:'returned',reason:'',previousDecisionId:''},signature=JSON.stringify([target,draft,disabled]);
 const ctl=React.useMemo(()=>instanceReviewDecisionsCore.createInstanceReviewDecisionsController({store,storage:localStorage,projectId:target.projectId,crypto:globalThis.crypto,withLock:typeof navigator?.locks?.request==='function'?(k,f)=>navigator.locks.request(k,{mode:'exclusive'},f):undefined,verifyNavigation}),[store,target.projectId,verifyNavigation]);
 const nextCtl=React.useMemo(()=>typeof createInstanceNextPaperController==='function'?createInstanceNextPaperController({store,storage:localStorage,projectId:target.projectId,crypto:globalThis.crypto,reviewController:ctl}):null,[ctl,store,target.projectId]);
 const [autoNext,setAutoNext]=React.useState(false),[nextReceipt,setNextReceipt]=React.useState(null),[nextStatus,setNextStatus]=React.useState(''),[nextBusy,setNextBusy]=React.useState(false);const nextEpoch=React.useRef(0),nextLive=React.useRef(null);nextLive.current={target,disabled,autoNext,onNextNavigate,canNextNavigate};
 React.useEffect(()=>{nextEpoch.current++;setAutoNext(false);setNextReceipt(null);setNextBusy(false);setNextStatus('')},[key,ctl,JSON.stringify(target)]);
 async function navigateNext(receipt,automatic=false){const id=++nextEpoch.current,t=JSON.stringify(target),valid=()=>alive.current&&id===nextEpoch.current&&!nextLive.current.disabled&&JSON.stringify(nextLive.current.target)===t&&(!automatic||nextLive.current.autoNext)&&nextLive.current.canNextNavigate?.(receipt)===true;setNextBusy(true);try{if(!nextCtl||!valid())throw Error('存在未保存草稿或当前范围不可导航，请先保全并明确清空草稿');const p=await nextCtl.prepareNext({target,receipt},{isCurrent:valid});if(!valid())throw Error('导航范围或选择已改变');setNextReceipt(null);const moved=await nextCtl.navigate(p,{explicitConfirmation:true,isCurrent:valid,onNavigate:(n,verify)=>{if(!valid())return false;verify();return nextLive.current.onNextNavigate?.(n,verify,receipt)===true}});if(valid())setNextStatus(moved===false?'未切换：目标不可用或已取消。':'已请求切换下一篇；仅导航，不执行。')}catch(e){if(alive.current&&JSON.stringify(nextLive.current.target)===t)setNextStatus('审核决定保存状态不受影响；未切换：'+e.message)}finally{if(id===nextEpoch.current)setNextBusy(false)}}
 const [candidates,setCandidates]=React.useState(null),[history,setHistory]=React.useState([]),[preview,setPreview]=React.useState(null),[ack,setAck]=React.useState(false),[busy,setBusy]=React.useState(false),[status,setStatus]=React.useState(guided?'先核对原答复，再决定是否退回。保存决定不会发送请求。':'人工决定仅适用于明确绑定的结果与版本，不是AI或科学验证。'),[unknown,setUnknown]=React.useState(false),[rescue,setRescue]=React.useState(null),[exportRaw,setExportRaw]=React.useState(''),[exportAck,setExportAck]=React.useState(false);
 const epoch=React.useRef(0),consent=React.useRef(0),operation=React.useRef(0),alive=React.useRef(true),latest=React.useRef(null);latest.current={ctl,signature,target,key};
 const stale=!!draft.target&&JSON.stringify(draft.target)!==JSON.stringify(target);
 const guard=()=>{const id=epoch.current,c=ctl,s=signature;return()=>alive.current&&epoch.current===id&&latest.current.ctl===c&&latest.current.signature===s};
 function cancel(){nextEpoch.current++;setNextBusy(false);epoch.current++;operation.current++;ctl.cancel?.();setPreview(null);setAck(false);setBusy(false);setExportAck(false)}
 React.useEffect(()=>{alive.current=true;return()=>{alive.current=false;epoch.current++;ctl.cancel?.()}},[ctl]);
 React.useEffect(()=>{cancel();setCandidates(null);setHistory([]);setExportRaw('');setUnknown(!!ctl.recovery?.());setRescue(ctl.recovery?.()||null)},[key,ctl]);
 React.useEffect(()=>{cancel()},[signature]);
 function edit(field,value){cancel();setNextReceipt(null);const all={...drafts,[key]:{...draft,target:draft.target||target,[field]:value}};if(Object.keys(all).length>100||new TextEncoder().encode(JSON.stringify(all)).length>2097152){setStatus('审核草稿容量已满，未覆盖。');return}onDrafts(all)}
 function fail(e){if(e.message==='INSTANCE_REVIEW_PARTIAL_RESULT'){setStatus('答复已截断。可以保存退回意见，或核对补充答复后重新审核。');return}if(ctl.recovery?.()||/UNKNOWN|INTENT_BLOCKED|INTENT_PENDING/.test(e.message)){setUnknown(true);setRescue(ctl.recovery?.()||{code:e.message});setStatus('审核记录写入结果未知，请保留草稿只读核查，不重试、不当作已批准。')}else setStatus('未确认：'+e.message)}
 async function read(){if(busy)return;cancel();const valid=guard();setBusy(true);try{const r=await ctl.read({explicitReadConsent:true,instanceId:target.instanceId,isCurrent:valid}),view=[];for(const record of r.records||[]){const checked=await ctl.checkRecord(record,{isCurrent:valid});if(!valid())return;view.push({...record,viewStatus:checked.status,viewDecision:checked.decision||record.decision})}if(valid())setHistory(view);const c=await ctl.readCandidates({target},{explicitReadConsent:true,isCurrent:valid});if(valid()){setCandidates({target,...c});setStatus(guided?'已读取本步答复与复核历史。':'已只读读取；current表示当前绑定，superseded/changed表示失效历史，不自动恢复批准。')}}catch(e){if(valid())fail(e)}finally{if(valid())setBusy(false)}}
 async function prepare(){if(disabled||busy||unknown||stale)return;if(paper&&draft.decision==='returned'&&!draft.reason.trim()){setStatus('请先写明本次需要修改的内容。');return}cancel();const valid=guard();setBusy(true);try{const p=await ctl.prepare({target,selectedRecordIds:draft.selectedRecordIds,decision:draft.decision,reason:draft.reason,...(guided?{purpose:draft.purpose??'research'}:{}),...(draft.decision==='revoked'&&draft.previousDecisionId?{previousDecisionId:draft.previousDecisionId}:{})},{isCurrent:valid});if(valid()){setPreview(p);setStatus('请核对原文、版本、决定和理由后确认。')}}catch(e){if(valid())fail(e)}finally{if(valid())setBusy(false)}}
 async function confirm(){if(disabled||busy||unknown||!ack||!preview)return;const automatic=autoNext,navConsent=nextEpoch.current;const base=guard(),n=consent.current,op=++operation.current,valid=()=>base()&&consent.current===n;setBusy(true);try{const receipt=await (nextCtl?nextCtl.confirmReview(preview,{explicitConfirmation:true,isCurrent:valid}):ctl.confirm(preview,{explicitConfirmation:true,isCurrent:valid}));if(valid()){if(receipt?.committed)onReviewCommitted?.(receipt);setPreview(null);setAck(false);if(guided){setHistory(rows=>[...rows.map(r=>r.binding.target.nodeId===target.nodeId?{...r,viewStatus:'superseded'}:r),{...receipt.record,viewStatus:'current'}]);setStatus('已追加人工决定 · '+studioCore.studyReviewPurpose(receipt.record)+(receipt.record.decision==='returned'?'。请前往返修步骤，检查修改意见后再发送。':'。原答复已保留。'))}else setStatus('已追加人工决定；未运行模型、未自动推进，不代表事实核验。'+(receipt?.record?.decision==='returned'?' 返工目标：'+(nodeNames[receipt.record.binding.reviewTarget]||'工作节点')+' ['+receipt.record.binding.reviewTarget+']。请在上方选择该工作节点，进入“退回后人工返工”区；登记修改后的新结果后，再回本审核节点重新审核。':''));setNextReceipt(receipt?.committed&&receipt.record?.decision==='approved'?receipt:null);if(paper&&receipt?.committed&&receipt.record.decision==='returned')onDrafts({...drafts,[key]:{target:null,selectedRecordIds:[],decision:'returned',reason:'',previousDecisionId:''}});if(receipt?.committed&&receipt.record?.decision==='approved'&&automatic&&nextLive.current.autoNext&&nextEpoch.current===navConsent)await navigateNext(receipt,true)}}catch(e){if(valid()||(alive.current&&latest.current.ctl===ctl&&ctl.recovery?.()))fail(e)}finally{if(alive.current&&latest.current.ctl===ctl&&operation.current===op)setBusy(false)}}
 async function exportHistory(){if(busy)return;cancel();const valid=guard();setBusy(true);try{const raw=await ctl.exportJSON({explicitReadConsent:true,instanceId:target.instanceId,isCurrent:valid});if(valid()){setExportRaw(raw);setExportAck(false)}}catch(e){if(valid())fail(e)}finally{if(valid())setBusy(false)}}
 function download(raw,name){let url;try{url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setStatus('已请求浏览器下载明文；请核对磁盘文件，不保证落盘。')}catch{setStatus('下载失败，原文保留可复制。')}finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000)}}
 const rich=(text,execution)=>h(typeof InstanceReplyContent==='function'?InstanceReplyContent:(typeof ResearchContent==='function'?ResearchContent:({text})=>h('pre',null,text)),{text:text||'',execution});
 function sourceEvidence(record){
  const execution=record.execution,document=paper?.document;
  if(!execution?.includeDocument)return null;
  if(!document||document.sha256!==execution.documentSha256)return h('p',{role:'status'},'本次正文来源待核对。');
  const range=execution.basis?.range;
  try{
   if (range?.kind) workbenchModelCore.checkPageSet(range,document);
   const text=workbenchModelCore.workbenchEvidenceText(document.text,range);
   return h('details',null,h('summary',null,range?'核对本次使用的正文片段':'核对本次使用的正文'),
    h('p',null,document.filename||paper.title,range?.kind?' · PDF 文件内第 '+workbenchModelCore.pageListLabel(range.items.map(item=>item.page))+' 页':range?' · 正文文本位置 '+(range.start+1)+'–'+range.end:''),
    h('pre',{style:{maxHeight:280,whiteSpace:'pre-wrap',overflowWrap:'anywhere',overflow:'auto'}},text));
  }catch{return h('p',{role:'status'},'本次正文片段位置待核对。')}
 }
 const pre=(v,id)=>h('pre',{'data-testid':id,style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:360,overflow:'auto'}},typeof v==='string'?v:JSON.stringify(v,null,2)),visible=candidates&&JSON.stringify(candidates.target)===JSON.stringify(target)?candidates:null;
 if(guided) {
  const choices={returned:'退回修改',approved:'通过',revoked:'撤销决定'};
  const viewName={current:'当前版本',superseded:'已由新决定替代',changed:'原文或步骤有变化','changed-or-unavailable':'来源待核对',
    'reconciled-history':'已核查的历史版本',unknown:'保存状态待核查'};
  const candidatesForReview=visible?.candidates??[];
  const available=candidatesForReview.filter(item=>item.current);
  const selected=available.filter(({record:r})=>draft.selectedRecordIds.includes(r.id));
  const expected=visible?.targetNode?.dependsOn??[];
  const complete=visible&&selected.length===expected.length&&expected.length>0&&selected.length===draft.selectedRecordIds.length;
  const partial=selected.some(({record:r})=>r.execution?.reply.finish==='max-tokens');
  const revoking=draft.decision==='revoked';
  const recent=history.filter(r=>r.binding.target.nodeId===target.nodeId&&r.binding.target.instanceId===target.instanceId).reverse();
  const revoke=recent[0]?.viewStatus==='current'&&recent[0].decision!=='revoked'?recent[0]:null;
  const purpose=draft.purpose??'research';
  const cannot=disabled||busy||unknown||stale;
  const time=r=>new Date(r.createdAt).toLocaleString('zh-CN',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const title=r=>nodeNames[r.binding.target.nodeId]||'步骤答复';
  const rawDetails=(name,v,id)=>h('details',{className:'prism-format-help'},h('summary',null,name),pre(v,id));
  const metadata=r=>h('span',{className:'prism-muted'},time(r),' · 流程第 ',r.binding.target.graphVersion,' 版',
    r.execution?' · '+executionTargetsCore.executionChoiceLabel(r.execution.input.execution):' · 手动保存');
  const readAnswer=r=>h(React.Fragment,null,
   h('div',{className:'studio-answer'},rich(r.text,r.execution)),
   r.execution?h(StudioRequirementsDelta,{used:r.execution.outputRequirements}):null,paper?sourceEvidence(r):null);
  const reset=()=>{
    if(document.defaultView.confirm('清空本节点审核草稿？已保存历史不变。')!==true)return;
    cancel();onDrafts({...drafts,[key]:{target:null,selectedRecordIds:[],decision:'returned',reason:'',previousDecisionId:''}});
  };
  return h('section',{'data-testid':'instance-review-decision',className:'studio-review','aria-busy':busy},
   h('div',{className:'studio-review-title'},h('h4',null,'人工复核'),
    studioAction(visible?prismUi.RefreshCw:prismUi.BookOpen,visible?'刷新原文与记录':'读取待审答复',read,
     {'data-testid':'instance-review-read',disabled:busy,className:visible?'':'prism-primary'})),
   stale?h('p',{className:'studio-warning',role:'status'},'这份草稿绑定旧版本。请先下载保留，再清空当前草稿重新填写。'):null,
   visible?h(React.Fragment,null,
    h('p',{className:'prism-muted'},'已选 ',selected.length,' / ',expected.length,' 个步骤。请核对各步的当前答复与原文。'),
    available.map(({record:r})=>h('article',{key:r.id,className:'studio-review-answer'},
     h('div',{className:'studio-review-title'},
      h('label',null,h('input',{'data-testid':'instance-review-select','data-record-id':r.id,type:'checkbox',
       checked:draft.selectedRecordIds.includes(r.id),disabled:cannot,
       onChange:e=>edit('selectedRecordIds',e.target.checked?[...draft.selectedRecordIds,r.id]:draft.selectedRecordIds.filter(x=>x!==r.id))}),
       title(r)),metadata(r)),
     r.execution?.reply.finish==='max-tokens'?h('p',{className:'studio-warning'},'输出达到上限，只能退回补充。'):null,
     readAnswer(r))),
    expected.filter(id=>!available.some(item=>item.record.binding.target.nodeId===id)).map(id=>h('p',{className:'studio-warning',key:id},
     nodeNames[id]||'上游步骤',' 尚缺少可复核的当前答复。请先保存再刷新。')),
    selected.length<draft.selectedRecordIds.length?h('p',{className:'studio-warning'},'草稿中有旧版答复。',
     studioAction(null,'仅保留当前版本的勾选',()=>edit('selectedRecordIds',selected.map(item=>item.record.id)),{disabled:cannot})):null,
    candidatesForReview.length>available.length?h('details',null,h('summary',null,'查看以往答复 · ',candidatesForReview.length-available.length),
     candidatesForReview.filter(item=>!item.current).map(({record:r})=>h('article',{key:r.id},
      h('h5',null,title(r)),metadata(r),readAnswer(r)))):null,
    h('div',{className:'studio-review-form'},
     h('label',null,'复核决定',h('select',{'data-testid':'instance-review-choice',value:draft.decision,disabled:cannot,onChange:e=>edit('decision',e.target.value)},
      Object.entries(choices).map(([value,label])=>h('option',{key:value,value,disabled:value==='revoked'&&!revoke},label)))),
     h('label',null,'记录用途',h('select',{'data-testid':'instance-review-purpose',value:purpose,disabled:cannot,onChange:e=>edit('purpose',e.target.value)},
      h('option',{value:'research'},'研究复核'),h('option',{value:'development'},'开发验收')))),
    revoking?h('label',null,'待撤销的决定',h('select',{'data-testid':'instance-review-previous',value:draft.previousDecisionId,disabled:cannot,onChange:e=>edit('previousDecisionId',e.target.value)},
     h('option',{value:''},'请选择当前决定'),revoke?h('option',{value:revoke.id},time(revoke)+' · '+choices[revoke.decision]+' · '+studioCore.studyReviewPurpose(revoke)):null)):null,
    h('label',{className:'studio-opinion'},draft.decision==='returned'?'修改意见（必填）':'复核理由',
     h('textarea',{'data-testid':'instance-review-reason',value:draft.reason,maxLength:4000,rows:3,disabled:cannot,
      placeholder:draft.decision==='returned'?'哪条判断需要修改？请指明比较条件、数值或要补看的页码。':'记录你核对过的依据和仍然存在的限制。',onChange:e=>edit('reason',e.target.value)})),
    purpose==='development'?h('p',{className:'studio-warning'},'记录将标注为开发验收。测试流程可以继续，不计作研究者的正式复核。'):null,
    partial&&draft.decision==='approved'?h('p',{role:'status',className:'studio-warning'},'选中答复有截断，请先退回补充。'):null,
    preview?h('section',{className:'studio-decision-confirm','data-testid':'instance-review-preview'},
      h('h4',null,choices[preview.record.decision],' · ',studioCore.studyReviewPurpose(preview.record)),
      h('p',null,paper?.title,' · ',preview.record.upstream.length,' 份答复 · 流程第 ',preview.record.binding.target.graphVersion,' 版'),
      preview.record.reason?h('blockquote',{className:'studio-preserve'},preview.record.reason):null,
      preview.record.upstream.map(r=>h('details',{key:r.id},h('summary',null,title(r),' · ',time(r)),readAnswer(r))),
      rawDetails('完整版本与标识',preview,'instance-review-full-preview'),
      h('label',null,h('input',{'data-testid':'instance-review-ack',type:'checkbox',checked:ack,disabled:cannot,
        onChange:e=>{consent.current++;setAck(e.target.checked)}}),'已核对答复、版本、用途和决定'),
      h('div',{className:'studio-actions'},
       studioAction(prismUi.Check,'确认'+choices[preview.record.decision],confirm,{className:'prism-primary','data-testid':'instance-review-confirm',disabled:cannot||!ack}),
       studioAction(null,'返回修改',cancel,{disabled:busy}))) :
     studioAction(prismUi.FileCheck2,'预览复核决定',prepare,{className:'prism-primary','data-testid':'instance-review-prepare',
      disabled:cannot||(revoking?!revoke||revoke.id!==draft.previousDecisionId:!complete||partial&&draft.decision==='approved')}),
    draft.decision==='approved'?h('label',null,h('input',{'data-testid':'instance-next-auto',type:'checkbox',checked:autoNext,disabled:disabled||busy||!nextCtl,
     onChange:e=>{nextEpoch.current++;setNextBusy(false);setAutoNext(e.target.checked)}}),'本次终审通过后切到下一篇，仅切换论文'):null):null,
   h('p',{'data-testid':'instance-review-status',role:'status',className:unknown?'studio-warning':'prism-muted'},status),
   nextReceipt?studioAction(prismUi.ArrowRight,'前往下一篇',()=>navigateNext(nextReceipt,false),
     {'data-testid':'instance-next-manual',disabled:disabled||nextBusy||!nextCtl}):null,
   nextStatus?h('p',{'data-testid':'instance-next-status',role:'status'},nextStatus):null,
   recent.length?h('details',{'data-testid':'instance-review-history'},h('summary',null,'本步复核记录 · ',recent.length),
    recent.map(r=>h('article',{key:r.id},h('strong',null,choices[r.decision],' · ',studioCore.studyReviewPurpose(r)),
     h('p',{className:'prism-muted'},time(r),' · ',viewName[r.viewStatus]??'历史版本'),h('p',{className:'studio-preserve'},r.reason),
     (r.upstream||[]).map(u=>h('details',{key:u.id},h('summary',null,title(u)),readAnswer(u)))))):null,
   h('details',null,h('summary',null,'复核草稿与历史导出'),
    h('div',{className:'studio-actions'},
     studioAction(prismUi.Download,'下载审核草稿',()=>download(JSON.stringify({schema:'prism-review-draft/v1',target:draft.target||target,draft,authority:'none'}),'PRISM-review-draft.json'),{'data-testid':'instance-review-draft-export'}),
     studioAction(null,'清空本节点审核草稿',reset,{disabled:busy,'data-testid':'instance-review-reset'}),
     studioAction(null,'预览本篇复核历史导出',exportHistory,{disabled:busy,'data-testid':'instance-review-export'})),
    exportRaw?h('div',null,pre(exportRaw,'instance-review-export-raw'),h('label',null,h('input',{'data-testid':'instance-review-export-ack',type:'checkbox',checked:exportAck,onChange:e=>setExportAck(e.target.checked)}),'允许导出以上明文'),
       studioAction(prismUi.Download,'下载历史',()=>download(exportRaw,'PRISM-review-history.json'),{'data-testid':'instance-review-download',disabled:!exportAck})):null,
    rawDetails('当前步骤标识',draft.target||target,'instance-review-target'),
    visible?rawDetails('读取的答复和版本',visible,'instance-review-candidates'):null,
    rawDetails('复核记录明细',history,'instance-review-history-full')),
   typeof InstanceIntentPanel==='function'?h('details',{open:unknown||undefined},h('summary',null,'检查未完成的保存'),
    h(InstanceIntentPanel,{controller:ctl,target,verifyNavigation,kind:'review',scopeKey:key,onInspected:p=>{if(p.blocked)setUnknown(true)}})):null,
   rescue?pre(rescue,'instance-review-recovery'):null);
 }
 return h('section',{'data-testid':'instance-review-decision','aria-busy':busy},h('h4',null,'人工审核决定 · 精确版本'),h('p',null,'仅审核节点登记。通过、退回、撤销均需逐次明确确认，只针对选中结果；不更改原文、不自动执行。图草稿未保存或来源变化时不能确认。'),pre(draft.target||target,'instance-review-target'),stale?h('p',null,'草稿绑定旧版本，不能确认；可导出后明确清空重填。'):null,h('button',{'data-testid':'instance-review-draft-export',onClick:()=>download(JSON.stringify({schema:'prism-review-draft/v1',target:draft.target||target,draft,authority:'none'}),'PRISM-review-draft.json')},'下载审核草稿'),h('button',{'data-testid':'instance-review-reset',onClick:()=>{if(document.defaultView.confirm('清空本节点审核草稿？已保存历史不变。')!==true)return;cancel();onDrafts({...drafts,[key]:{target:null,selectedRecordIds:[],decision:'returned',reason:'',previousDecisionId:''}})}},'清空本节点审核草稿'),h('button',{'data-testid':'instance-review-read',disabled:busy,onClick:read},'明确读取待审原文与历史'),visible?pre(visible,'instance-review-candidates'):null,(visible?.candidates||visible?.records||[]).map(item=>{const r=item.record||item;return h('article',{key:r.id},h('label',null,h('input',{'data-testid':'instance-review-select','data-record-id':r.id,type:'checkbox',checked:draft.selectedRecordIds.includes(r.id),disabled:disabled||busy||stale||item.current===false,onChange:e=>edit('selectedRecordIds',e.target.checked?[...draft.selectedRecordIds,r.id]:draft.selectedRecordIds.filter(x=>x!==r.id))}),'选择答复',r.execution?.reply.finish==='max-tokens'?h('span',null,' · 部分答复（512 token 上限截断）'):null),rich(r.text,r.execution),paper?sourceEvidence(r):null)}),h('select',{'data-testid':'instance-review-choice',value:draft.decision,onChange:e=>edit('decision',e.target.value)},h('option',{value:'returned'},'退回'),h('option',{value:'approved'},'通过'),h('option',{value:'revoked'},'撤销已有决定')),h('input',{'data-testid':'instance-review-previous',value:draft.previousDecisionId,placeholder:'撤销时填写具体决定ID',onChange:e=>edit('previousDecisionId',e.target.value)}),h('textarea',{'data-testid':'instance-review-reason',value:draft.reason,maxLength:4000,placeholder:'人工审核理由',onChange:e=>edit('reason',e.target.value)}),h('button',{'data-testid':'instance-review-prepare',disabled:disabled||busy||unknown||stale,onClick:prepare},'完整预览人工决定'),preview?h('div',null,pre(preview,'instance-review-preview'),(preview.record?.upstream||[]).map(r=>h('article',{key:r.id},rich(r.text,r.execution))),h('label',null,h('input',{'data-testid':'instance-review-ack',type:'checkbox',checked:ack,onChange:e=>{consent.current++;setAck(e.target.checked)}}),'我明确确认此处具体结果、版本和所选决定'),h('button',{'data-testid':'instance-review-confirm',disabled:disabled||busy||unknown||!ack,onClick:confirm},'确认追加人工决定')):null,h('section',null,h('label',null,h('input',{'data-testid':'instance-next-auto',type:'checkbox',checked:autoNext,disabled:disabled||!nextCtl,onChange:e=>{nextEpoch.current++;setNextBusy(false);setAutoNext(e.target.checked)}}),'本次明确通过终审后，仅导航到同项目下一篇（默认关闭）'),h('button',{'data-testid':'instance-next-manual',disabled:disabled||nextBusy||!nextReceipt||!nextCtl,onClick:()=>navigateNext(nextReceipt,false)},'本次已通过：手动前往下一篇'),h('p',{'data-testid':'instance-next-status',role:'status'},nextStatus)),pre(history.filter(r=>r.binding?.target?.instanceId===target.instanceId),'instance-review-history'),history.filter(r=>r.binding?.target?.instanceId===target.instanceId).map(r=>h('article',{key:r.id},h('p',null,'历史决定 '+r.id+' · '+r.viewStatus+(r.decision==='returned'?'；返工目标 '+(nodeNames[r.binding.reviewTarget]||'工作节点')+' ['+r.binding.reviewTarget+']，请选择该节点进入返工区，修改登记后回本节点重审。':'')),(r.upstream||[]).map(u=>h('div',{key:u.id},rich(u.text,u.execution))))),h('button',{'data-testid':'instance-review-export',disabled:busy,onClick:exportHistory},'预览本实例审核历史导出'),exportRaw?h('div',null,pre(exportRaw,'instance-review-export-raw'),h('input',{'data-testid':'instance-review-export-ack',type:'checkbox',checked:exportAck,onChange:e=>setExportAck(e.target.checked)}),h('button',{'data-testid':'instance-review-download',disabled:!exportAck,onClick:()=>download(exportRaw,'PRISM-review-history.json')},'已核对明文，下载历史')):null,typeof InstanceIntentPanel==='function'?h(InstanceIntentPanel,{controller:ctl,target,verifyNavigation,kind:'review',scopeKey:key,onInspected:p=>{if(p.blocked)setUnknown(true)}}):null,rescue?pre(rescue,'instance-review-recovery'):null,h('p',{'data-testid':'instance-review-status',role:'status'},status));
}
