function ProjectPlanningPanel({store,onProject,onApplied,projectChooser=null,selectedPaper=null,disabled,hostWorkbench,onApplicationNavigate,onMembershipChanged,applicationScopeToken='',guided=false}){
 const lock=typeof navigator!=='undefined'&&typeof navigator.locks?.request==='function'?(n,f)=>navigator.locks.request(n,{mode:'exclusive'},f):undefined;
 const [reload,setReload]=React.useState(0),ctl=React.useMemo(()=>createProjectPlanningController({store,storage:localStorage,withLock:lock,hostBridge:hostWorkbench}),[store,reload,hostWorkbench]),owner=React.useRef(ctl);owner.current=ctl;const live=React.useRef(false),[info,setInfo]=React.useState(null),[projectId,setProjectId]=React.useState(''),projectOwner=React.useRef(projectId),epoch=React.useRef(0);if(projectOwner.current!==projectId){projectOwner.current=projectId;epoch.current++}const operationEpoch=epoch.current,disabledRef=React.useRef(disabled);disabledRef.current=disabled;
 const [busy,setBusy]=React.useState(false),[error,setError]=React.useState(''),[title,setTitle]=React.useState(''),[goal,setGoal]=React.useState(''),[definition,setDefinition]=React.useState(projectPlanningCore.defaultProjectDefinition),[target,setTarget]=React.useState('DSH'),[request,setRequest]=React.useState(''),[selectedHistory,setSelectedHistory]=React.useState([]),[scope,setScope]=React.useState({title:false,goal:false,template:false}),[suggestion,setSuggestion]=React.useState(''),[payload,setPayload]=React.useState(''),[paperId,setPaperId]=React.useState(''),[preview,setPreview]=React.useState(null),[ack,setAck]=React.useState(false);
 const owned=()=>live.current&&owner.current===ctl,current=()=>owned()&&epoch.current===operationEpoch;const head=info?projectPlanningCore.latestProject(info.state,projectId):null;
 const [saveStatus,setSaveStatus]=React.useState('');
 const goalAnnouncement=usePrismFieldAnnouncement();
 const [joinPaper,setJoinPaper]=React.useState(null);
 const paperBinding=row=>row?JSON.stringify([row.id,row.title,row.document?.sha256??null]):null;
 const mayJoin=!!(guided&&!head&&selectedPaper);
 const joining=mayJoin&&joinPaper===paperBinding(selectedPaper);
 const pendingJoin=React.useRef(null),goalField=React.useRef(null),creating=React.useRef(false);
 const joinBinding=React.useRef(null);
 joinBinding.current=joining?paperBinding(selectedPaper):null;
 React.useEffect(()=>{if(!joining&&joinPaper)setJoinPaper(null)},[selectedPaper?.id,head?.sha256]);
 async function linkNewProject(id,row,revision) {
  const link=createProjectLibraryController({store,storage:localStorage,withLock:lock});
  await link.initialize();
  const view=await link.snapshot(id);
  const matches=()=>current()&&!disabledRef.current&&paperBinding(row)===paperBinding(store.getSnapshot().papers.find(item=>item.id===row.id));
  if(!matches()||view.project.revisions.at(-1).sha256!==revision||view.paperIds.length)throw Error('PROJECT_LINK_CHANGED');
  const proposed=await link.prepare({projectId:id,paperIds:[row.id]});
  view.stable();
  if(proposed.diff.added.length!==1||proposed.diff.removed.length||proposed.diff.retained.length||
     proposed.diff.added[0].id!==row.id)throw Error('PROJECT_LINK_CHANGED');
  const result=await link.confirm(proposed,matches);
  if(!result.paperIds.includes(row.id))throw Error('PROJECT_LINK_CHANGED');
 }
 const previewHeading=React.useRef(null),projectHeading=React.useRef(null);
 React.useLayoutEffect(()=>{if(guided&&preview)previewHeading.current?.focus()},[guided,preview]);

 const externalMaterials=React.useRef(new Map()),[externalDirty,setExternalDirty]=React.useState(false),[includePlanContract,setIncludePlanContract]=React.useState(false);
 const promptDraftRef=React.useRef({dirty:false,busy:false}),[promptDraftState,setPromptDraftState]=React.useState({dirty:false,busy:false});
 const draftNamespace=React.useMemo(()=>store.getStorageKey?.(),[ctl]),draftLive=React.useRef(null),draftConsentOwner=React.useRef(null);
 const [draftImportError,setDraftImportError]=React.useState('');
 const [draftPreview,setDraftPreview]=React.useState(null),[draftConsent,setDraftConsent]=React.useState(false),[draftImport,setDraftImport]=React.useState(null),[draftApplyConsent,setDraftApplyConsent]=React.useState(false),draftRead=React.useRef(0);
 const defaultDefinition=h=>h?.templateRaw?(()=>{const g=JSON.parse(h.templateRaw).state.graphs.at(-1);return {nodes:g.nodes.map(({promptVersion,...n})=>n),policy:g.policy}})():projectPlanningCore.defaultProjectDefinition();
 const form={title,goal,definition,target,request,scope,suggestion,selectedHistory,paperId};
 const baselineForm={title:head?.title||'',goal:head?.goal||'',definition:defaultDefinition(head),target:'DSH',request:'',scope:{title:false,goal:false,template:false},suggestion:'',selectedHistory:[],paperId:''};
 const formDirty=!!info&&JSON.stringify(form)!==JSON.stringify(baselineForm),dirty=formDirty||promptDraftState.dirty||externalDirty,binding=JSON.stringify({namespace:draftNamespace,projectId:projectId||null,revisionSha256:head?.sha256??null}),formBinding=JSON.stringify(form);
 draftLive.current={binding,formBinding};
 const draftContext=()=>({namespace:draftNamespace,projectId:projectId||null,revisionSha256:head?.sha256??null,history:info?.state.projects.find(p=>p.id===projectId)?.revisions||[],paperIds:info?.papers.map(p=>p.id)||[]});
 function confirmLeave(){if(!dirty&&!promptDraftRef.current.dirty)return true;try{return document.defaultView.confirm('当前项目有未保存草稿。离开会丢失这些内容；外部计划素材和单步骤讨论不包含在项目草稿导出中，请使用单步骤草稿备份或自行保留。仍要继续吗？')===true}catch{return false}}
 function askOtherPlanning(){const E=document.defaultView.CustomEvent;return document.dispatchEvent(new E('prism-planning-leave',{cancelable:true,detail:{namespace:store.getStorageKey?.(),kind:'project'}}))}
 React.useEffect(()=>{if(!dirty)return;const before=e=>{e.preventDefault();e.returnValue='';};const leave=e=>{if(e.detail?.kind==='slot'&&e.detail.namespace===store.getStorageKey?.()&&!confirmLeave())e.preventDefault()};document.defaultView.addEventListener('beforeunload',before);document.addEventListener('prism-planning-leave',leave);return()=>{document.defaultView.removeEventListener('beforeunload',before);document.removeEventListener('prism-planning-leave',leave)}},[dirty,formBinding,binding]);
 React.useEffect(()=>{draftRead.current++;setDraftPreview(null);setDraftConsent(false);setDraftImport(null);setDraftApplyConsent(false);setDraftImportError('')},[binding,ctl]);
 React.useEffect(()=>()=>{draftRead.current++},[]);
 // Recovery uses only the original mounted form binding. It does not unlock, retry,
 // rebase or authenticate a saved revision, and never changes the v1 packet format.
 const draftCurrent=(token,startBinding,startForm)=>owned()&&token===draftRead.current&&draftLive.current?.binding===startBinding&&(startForm===undefined||draftLive.current?.formBinding===startForm);
 async function checkDraftStorage(context){store.assertCurrentStorage();const s=await ctl.snapshot();if(projectPlanningCore.latestProject(s.state,context.projectId)?.sha256!==(context.revisionSha256??undefined))throw Error('PROJECT_DRAFT_CONTEXT_CHANGED');s.stable?.();return s}
 async function previewDraft(memoryOnly=false){
  const token=++draftRead.current,startBinding=binding,startForm=formBinding;setDraftPreview(null);setDraftConsent(false);setError('');
  try{const context=JSON.parse(startBinding),raw=projectDraftCore.createProjectDraft({...context,form:JSON.parse(startForm)});let recovery=memoryOnly;
   if(!memoryOnly)try{const s=await checkDraftStorage(context);s.stable?.()}catch{recovery=true}
   if(!draftCurrent(token,startBinding,startForm))return;
   setDraftPreview({raw,binding:startBinding,formBinding:startForm,recovery,stale:false});setError(recovery?'未核验的本页内存草稿：保留原项目/版本绑定，不代表当前存储，未保存、未重试或解锁。请检查全部明文。':'已核验原项目上下文；草稿仍只在本页，请检查全部明文。');
  }catch(e){if(draftCurrent(token,startBinding,startForm))setError('草稿导出预览失败：'+e.message+'；未改写或截断，原草稿保留，请手动复制。')}
 }
 async function downloadDraft(){
  const captured=draftPreview,token=draftRead.current;if(!draftConsent||!captured||draftConsentOwner.current!==captured||captured.stale||!draftCurrent(token,captured.binding,captured.formBinding))return;
  // Consume consent synchronously so double-clicks and late checks cannot reuse it.
  draftConsentOwner.current=null;setDraftConsent(false);const op=++draftRead.current;
  try{if(!captured.recovery)try{const s=await checkDraftStorage(JSON.parse(captured.binding));s.stable?.()}catch{if(draftCurrent(op,captured.binding,captured.formBinding)){setDraftPreview({...captured,recovery:true});setError('存储已无法核验，未下载。现仅保留原绑定的未核验内存预览，请重新检查并确认下载。')}return}
   if(!draftCurrent(op,captured.binding,captured.formBinding))return;
   let url;try{url=URL.createObjectURL(new Blob([captured.raw],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=captured.recovery?'PRISM-project-planning-UNVERIFIED-memory-draft.json':'PRISM-project-planning-draft.json';a.click();setError('已请求下载；请自行核对磁盘文件，不保证浏览器已保存。草稿未写入项目，原绑定未改变。')}finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000)}
  }catch(e){if(draftCurrent(op,captured.binding,captured.formBinding))setError('草稿下载失败，原草稿保留：'+e.message)}
 }
 async function readDraft(e){const file=e.target.files?.[0];e.target.value='';if(!file)return;const token=++draftRead.current,startBinding=binding;setDraftImport(null);setDraftApplyConsent(false);setDraftImportError('');try{if(!Number.isSafeInteger(file.size)||file.size<1||file.size>projectDraftCore.PROJECT_DRAFT_LIMIT)throw Error('草稿文件须为1字节至2MiB');const bytes=await file.arrayBuffer();if(!draftCurrent(token,startBinding))return;if(bytes.byteLength!==file.size)throw Error('草稿文件大小变化');const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes),packet=projectDraftCore.parseProjectDraft(raw);let mismatch='';try{projectDraftCore.matchProjectDraft(packet,draftContext());const s=await checkDraftStorage(JSON.parse(startBinding));s.stable?.()}catch(e){mismatch=e.message}if(!draftCurrent(token,startBinding))return;setDraftImport({raw,packet,binding:startBinding});setDraftImportError(mismatch);setError(mismatch?'仅供只读查看：原项目/版本或当前存储无法核验，不能填入；可手工核对原文字。':'仅在内存预览，尚未填表或保存。')}catch(e){if(draftCurrent(token,startBinding))setError('无法打开项目草稿：'+e.message)}}
 async function applyDraft(){const token=draftRead.current;try{if(!draftApplyConsent||!draftImport||draftImportError||draftImport.binding!==binding)throw Error('PROJECT_DRAFT_PREVIEW_STALE');store.assertCurrentStorage();const f=projectDraftCore.matchProjectDraft(draftImport.packet,draftContext()),s=await checkDraftStorage(JSON.parse(binding));if(!current()||!draftCurrent(token,binding))return;if(!confirmLeave())return;s.stable?.();invalidate();setTitle(f.title);setGoal(f.goal);setDefinition(f.definition);setTarget(f.target);setRequest(f.request);setScope(f.scope);setSuggestion(f.suggestion);setSelectedHistory(f.selectedHistory);setPaperId(f.paperId);setDraftImport(null);setDraftApplyConsent(false);setDraftImportError('');setError('已填入本页表单；未保存、未应用模板、未发送。')}catch(e){if(owned()&&token===draftRead.current)setError(e.message)}}
 React.useEffect(()=>{live.current=true;setInfo(null);setBusy(false);setError('');setPreview(null);setPayload('');ctl.initialize().then(s=>{if(owned()){setInfo(s);const recent=guided?studioPosition(store).projectId:null;const first=recent===''?null:s.state.projects.find(item=>item.id===recent)??s.state.projects[0];setProjectId(first?.id||'');resetDraft(first?.revisions.at(-1)??null)}}).catch(e=>{if(owned())setError(e.message)});const unsub=store.subscribe?.(()=>{if(!owned())return;try{store.assertCurrentStorage();setInfo(old=>old?{...old,papers:JSON.parse(JSON.stringify(store.getSnapshot().papers))}:old)}catch(e){setError(e.message)}});return()=>{live.current=false;epoch.current++;unsub?.()}},[ctl]);
 function resetDraft(h){draftRead.current++;setDraftImportError('');setTarget('DSH');setDraftImport(null);setDraftApplyConsent(false);setDraftPreview(null);setDraftConsent(false);setSelectedHistory([]);setPreview(null);setAck(false);setPayload('');setIncludePlanContract(false);setTitle(h?.title||'');setGoal(h?.goal||'');setScope({title:false,goal:false,template:false});setRequest('');setSuggestion('');setPaperId('');setDefinition(h?.templateRaw?(()=>{const g=JSON.parse(h.templateRaw).state.graphs.at(-1);return {nodes:g.nodes.map(({promptVersion,...n})=>n),policy:g.policy}})():projectPlanningCore.defaultProjectDefinition())}
 React.useEffect(()=>{setBusy(false);setError('');resetDraft(head)},[projectId]);
 React.useEffect(()=>{onProject?.(head?{id:projectId,title:head.title,goal:head.goal,templateVersion:head.templateVersion,revisionSha256:head.sha256}:null,!!info,
  info?.state.projects.map(row=>({id:row.id,title:row.revisions.at(-1).title}))??[])},[projectId,head?.sha256,!!info]);
 async function run(fn){if(busy||!current())return;setBusy(true);setError('');try{await fn()}catch(e){if(current()){setError(e.message);setPreview(null)}}finally{if(current())setBusy(false)}}
 function invalidate(){epoch.current++;draftRead.current++;setDraftConsent(false);setDraftPreview(p=>p?{...p,stale:true}:null);setDraftImport(null);setDraftApplyConsent(false);setDraftImportError('');ctl.cancel?.(preview);setPreview(null);setAck(false);setPayload('')}function editNode(i,k,v){invalidate();setDefinition(d=>({...d,nodes:d.nodes.map((n,j)=>j===i?{...n,[k]:v}:n)}))}function referencedTemplateNode(id){return definition.nodes.some(n=>n.id!==id&&(n.dependsOn.includes(id)||n.reviewTarget===id))||definition.policy.checkpoints.includes(id)||definition.policy.completion.nodeIds.includes(id)||definition.policy.completion.reviewIds.includes(id)}
 function rejectReferencedNode(id){if(!referencedTemplateNode(id))return false;setError('此模板节点仍被依赖、审核目标、确认点或完成条件引用。请先明确调整这些引用，再删除或改变类型；未自动改写依赖或完成条件。');return true}
 function removeTemplateNode(id){if(rejectReferencedNode(id))return;invalidate();setDefinition(d=>({...d,nodes:d.nodes.filter(n=>n.id!==id)}))}
 function changeTemplateKind(i,kind){const n=definition.nodes[i];if(kind===n.kind||rejectReferencedNode(n.id))return;invalidate();setDefinition(d=>({...d,nodes:d.nodes.map((x,j)=>j===i?{...x,kind,reviewTarget:kind==='work'?null:''}:x)}))}
 function completion(k,id,on){invalidate();setDefinition(d=>({...d,policy:{...d.policy,completion:{...d.policy.completion,[k]:on?[...d.policy.completion[k],id]:d.policy.completion[k].filter(x=>x!==id)}}}))}
 React.useEffect(()=>{if(typeof document==='undefined'||!document.defaultView)return;const changed=e=>{if(e.key===null||e.key===store.getStorageKey?.()+':project-planning-v1'){ctl.invalidatePreviews?.();invalidate();setError('项目存储发生变动，请先保留草稿，再刷新核验。')}};document.defaultView.addEventListener('storage',changed);return()=>document.defaultView.removeEventListener('storage',changed)},[ctl]);
 const base=()=>({projectId:projectId||null,expectedRevisionSha256:head?.sha256??null}),locked=disabled||busy||!info||!lock||promptDraftState.dirty||promptDraftState.busy;
 async function adoptExternalPlan(nextDefinition,isSuggestionCurrent){
  const startBinding=binding,startForm=formBinding;
  const s=await checkDraftStorage(JSON.parse(startBinding));if(!isSuggestionCurrent()||!current()||draftLive.current.binding!==startBinding||draftLive.current.formBinding!==startForm||disabledRef.current)return false;
  if(JSON.stringify(definition)!==JSON.stringify(defaultDefinition(head))){let yes=false;try{yes=document.defaultView.confirm('当前步骤模板有未保存修改。采纳外部建议将替换这些步骤草稿；其它项目表单不变。已在预览中保留采纳前完整步骤，请按需下载。确认替换？')===true}catch{}if(!yes)return false}
  if(!isSuggestionCurrent())return false;s.stable();invalidate();setDefinition(JSON.parse(JSON.stringify(nextDefinition)));setError('外部未核验建议已填入步骤草稿；尚未保存模板、应用论文或执行。');return true;
 }
 const prepare=q=>run(async()=>{const p=await ctl.prepare({...base(),...q});if(current()){setPreview(p);setAck(false)}});
 function chooseProject(id) {
  if(busy || !info || id && !info.state.projects.some(p=>p.id===id)) return false;
  if(id===projectId)return true;
  if(!askOtherPlanning()||!confirmLeave())return false;
  draftRead.current++;invalidate();setJoinPaper(null);setSaveStatus('');setProjectId(id);return true;
 }
 React.useImperativeHandle(projectChooser,()=>({select:chooseProject,seed:row=>{
   if(!mayJoin||locked||paperBinding(row)!==paperBinding(selectedPaper))return false;
   invalidate();setJoinPaper(paperBinding(row));setTitle(value=>value||row.title.slice(0,500));return true;
  }}));
 const projectSelect=h('label',null,'当前项目',h('select',{'aria-label':'当前项目',style:field,disabled:busy||!info,value:projectId,onChange:e=>{if(!chooseProject(e.target.value))e.target.value=projectId}},h('option',{value:''},guided?'新建项目':'新建项目（无需论文）'),info?.state.projects.map(p=>h('option',{key:p.id,value:p.id},p.revisions.at(-1).title))));
 const tool=(label,content)=>guided&&content?guidedDisclosure(label,content):content;
 const goalEditor=guided?h('form',{className:'prism-form','aria-label':head?'编辑项目目标':'创建项目',onSubmit:event=>{
  event.preventDefault();
  if(locked||!title.trim()||!goal.trim())return;
  setSaveStatus('');
  pendingJoin.current=joining?selectedPaper:null;
  prepare({kind:'goal',title,goal});
 }},
  goalAnnouncement.region,
  mayJoin?h('label',{className:'studio-project-source'},h('input',{type:'checkbox',checked:joining,disabled:locked,
    onChange:e=>{invalidate();setJoinPaper(e.target.checked?paperBinding(selectedPaper):null)}}),
    h('span',null,'建好项目后加入当前论文',h('small',null,selectedPaper.title))):null,
  h(PrismRequiredText,{key:projectId+':title',label:'项目标题',name:'title',placeholder:'例如，河岸疏伐与水温变化',message:'请输入项目标题。',maxLength:500,disabled:locked,value:title,
   onFieldError:goalAnnouncement.say,onChange:e=>{invalidate();setSaveStatus('');setTitle(e.target.value)}}),
  h(PrismRequiredText,{key:projectId+':goal',as:'textarea',label:'项目目标',name:'goal',inputRef:goalField,placeholder:'你想核对什么判断？需要比较哪些对象和时期？',message:'请输入研究目标。',rows:4,maxLength:12000,disabled:locked,value:goal,
   onFieldError:goalAnnouncement.say,onChange:e=>{invalidate();setSaveStatus('');setGoal(e.target.value)}}),
  !head&&!preview?h('p',{className:'prism-muted'},joining?'在本机创建项目，并加入勾选的论文。不会发送模型请求。':'仅在本机保存项目，稍后可以加入论文。'):null,
  h('div',{className:'prism-actions'},!head&&!preview?
   studioAction(prismUi.FolderPlus,joining?'创建项目并加入论文':'在本机创建项目',createHere,
    {disabled:locked||!title.trim()||!goal.trim(),className:'prism-primary','data-testid':'project-create-here'}):null,
   h('button',{type:'submit',variant:head?'outline':'ghost',disabled:locked},head?'预览目标更新':'预览创建项目')))
  :h(React.Fragment,null,h('label',null,'项目标题',h('input',{'aria-label':'项目标题',style:field,maxLength:500,disabled:locked,value:title,onChange:e=>{invalidate();setTitle(e.target.value)}})),
   h('label',null,'研究目标、范围与限制',h('textarea',{'aria-label':'项目目标',style:field,maxLength:12000,disabled:locked,value:goal,onChange:e=>{invalidate();setGoal(e.target.value)}})),
   h('button',{type:'button',disabled:locked||!title.trim()||!goal.trim(),onClick:()=>prepare({kind:'goal',title,goal})},head?'预览目标更新':'预览创建项目'));
 // Local creation may use the concise form itself as confirmation. Editing
 // an existing project, applying a template and sending remain separate.
 function createHere(){
  if(creating.current||!guided||head||projectId||locked||preview||!title.trim()||!goal.trim())return;
  const start=formBinding,source=joining?selectedPaper:null;
  const valid=()=>current()&&!disabledRef.current&&draftLive.current.formBinding===start&&paperBinding(source)===joinBinding.current;
  creating.current=true;
  setSaveStatus('');
  return run(async()=>{
   const proposal=await ctl.prepare({...base(),kind:'goal',title,goal});
   if(!valid()||proposal.record.kind!=='goal'||proposal.kind==='apply-project-template'||proposal.sharedUse||!proposal.projectId)
    throw Error('项目或论文在创建时发生变化。请核对后重新创建。');
   await commitProposal(proposal,source,valid);
  }).finally(()=>{creating.current=false});
 }
 function savePreview(){
  return run(()=>commitProposal(preview,guided&&!head&&preview.record.kind==='goal'?pendingJoin.current:null,current));
 }
 async function commitProposal(preview,source,valid){
   const applied=preview.kind==='apply-project-template',savedKind=preview.record.kind,id=preview.projectId,appliedPaper=preview.record.application?.paperId;
   const admissible=()=>!source||joining&&paperBinding(source)===paperBinding(store.getSnapshot().papers.find(item=>item.id===source.id));
   if(!admissible())throw Error('待加入论文已变化，请重新核对项目预览。');
   const s=await ctl.confirm(preview,()=>valid()&&!disabledRef.current&&admissible());
   let linked=false;
   if(source){
    try{await linkNewProject(id,source,projectPlanningCore.latestProject(s.state,id).sha256);linked=true}
    catch{if(owned())setError('项目已保存，论文关联尚未确认。请在论文库检查「管理项目论文」，无需重建项目。')}
   }
   if(!current())return;
   setInfo(s);setProjectId(id);setPreview(null);
   if(!applied&&savedKind==='discussion'){setRequest('');setSuggestion('');setPayload('');setSelectedHistory([]);setScope({title:false,goal:false,template:false})}
   if(applied){setError('已创建共享论文流程版本，非项目隔离副本；未运行、未发送，未自动关联或入队。');onApplied?.(appliedPaper)}
   if(guided&&savedKind==='goal'){
    setSaveStatus(linked?'已建立项目并加入论文。':'项目目标已保存。');
    pendingJoin.current=null;setJoinPaper(null);if(linked)onMembershipChanged?.();
    projectHeading.current?.focus({preventScroll:true});
   }
 }
 return h('section',{id:'studio-plan-configuration','data-testid':'project-planning',className:guided?'prism-tile studio-project-plan':undefined,'data-new':guided&&!head,style:guided?undefined:{...box,marginBottom:20}},
  h('h2',{className:guided&&head?'studio-sr-only':undefined,ref:projectHeading,tabIndex:guided?-1:undefined},guided?(head?'项目':'新建项目'):'项目目标与总体步骤模板'),
  !guided?h('p',null,'可独立设置项目目标、模板和论文关联。'):null,
  !guided||(!head&&!!info?.state.projects.length)?projectSelect:null,error?h('p',{role:'alert'},error):null,!lock?h('p',{role:'alert'},'本环境缺少独占锁，暂无法保存项目。'):null,
  guided?h('div',{role:'status'},saveStatus):null,
  guided&&head?guidedDisclosure('项目设置',h(React.Fragment,null,projectSelect,goalEditor),{'data-testid':'studio-project-settings'}):
   guided?h('div',{className:'studio-project-start'},goalEditor,h(StudioStudyExamples,{
    onUse:example=>{invalidate();setGoal(old=>old.includes(example)?old:(old.trim()?old+'\n':'')+example);goalField.current?.focus()},
    disabled:locked||goal.length>11800})):goalEditor,
 h('details',{open:guided?undefined:true,className:guided?'prism-support':undefined},guided?h('summary',null,'项目模板、讨论与历史'):null,
 h('button',{disabled:busy,onClick:()=>{if((projectId===(info?.state.projects[0]?.id||'')||askOtherPlanning())&&confirmLeave()){draftRead.current++;setReload(x=>x+1)}}},'重新读取项目'),
    tool('项目文件',typeof ProjectTransferPanel==='function'?h(ProjectTransferPanel,{ctl,store,contextKey:binding+':'+JSON.stringify(info?.state),disabled:disabled||busy||!info}):null),
 h('details',{'data-testid':'project-draft-panel'},h('summary',null,'未保存项目草稿：主动导出 / 本地重开'),h('p',null,dirty?'有未保存表单变更。':'表单与已保存目标/模板一致。',' 不自动保存。关闭页面仅尽力提醒，浏览器可能不显示提示；父级卸载等未经过离开事件的导航不能阻止。请先导出。文件含原项目表单明文和所选历史引用，不含历史原文，也不含单步骤Prompt讨论草稿，单步骤面板有独立备份；来源可被编辑，不是认证凭证。'),h('p',null,'标准草稿最多2MiB，保留完整表单及原项目/版本绑定；不合格式或超限会拒绝，不截断，请手动复制。存储冲突、写入不明或不可读时，可预览未核验内存草稿；不解锁、不重试、不授权，也不保证关闭页面或崩溃后保留。文件仍须匹配健康的原版本才能填表，否则只读查看。'),h('button',{disabled:!info,onClick:()=>previewDraft(false)},'预览导出项目草稿'),h('button',{disabled:!info,onClick:()=>previewDraft(true)},'预览本页项目内存草稿（未核验）'),draftPreview?h('div',null,h('p',{'data-testid':'project-draft-status'},draftPreview.stale?'预览已失效，请重新预览；旧明文仅供查看。':draftPreview.recovery?'未核验：仅原绑定本页内存，不代表当前存储、保存成功或恢复权限。':'已核验原项目上下文；仍是未保存、无权限的本页草稿。'),h('pre',{'data-testid':'project-draft-export',style:{whiteSpace:'pre-wrap',maxHeight:300,overflow:'auto'}},draftPreview.raw),h('label',null,h('input',{'data-testid':'project-draft-save-consent',type:'checkbox',checked:draftConsent,disabled:draftPreview.stale,onChange:e=>{draftRead.current++;draftConsentOwner.current=e.target.checked?draftPreview:null;setDraftConsent(e.target.checked)}}),'我已检查全部明文及未核验提示，确认下载保存'),h('button',{disabled:!info||!draftConsent||draftPreview.stale||draftPreview.binding!==binding||draftPreview.formBinding!==formBinding,onClick:downloadDraft},'下载项目草稿 JSON')):null,h('input',{'data-testid':'project-draft-file',type:'file',accept:'.json,application/json',disabled:locked,onChange:readDraft}),draftImport?h('div',null,h('pre',{'data-testid':draftImportError?'project-draft-readonly-preview':'project-draft-import-preview',style:{whiteSpace:'pre-wrap',maxHeight:300,overflow:'auto'}},draftImport.raw),draftImportError?h('p',{'data-testid':'project-draft-mismatch',role:'alert'},'只能查看，不能填入：'+draftImportError):null,!draftImportError?h(React.Fragment,null,h('label',null,h('input',{'data-testid':'project-draft-apply-consent',type:'checkbox',checked:draftApplyConsent,disabled:!!draftImportError,onChange:e=>{draftRead.current++;setDraftApplyConsent(e.target.checked)}}),'仅填入当前项目表单，不保存、不应用、不发送'),h('button',{disabled:locked||!draftApplyConsent||!!draftImportError||draftImport.binding!==binding,onClick:applyDraft},'确认填入项目草稿')):null):null,h('button',{onClick:()=>{draftRead.current++;setDraftPreview(null);setDraftConsent(false);setDraftImport(null);setDraftApplyConsent(false);setDraftImportError('')}},'关闭项目草稿预览')),

    tool('导入外部计划',typeof ExternalPlanPanel==='function'?h(ExternalPlanPanel,{key:JSON.stringify([draftNamespace,projectId]),context:JSON.parse(binding),definition,disabled:locked,verifyContext:()=>checkDraftStorage(JSON.parse(binding)),onAdopt:adoptExternalPlan,materialsCache:externalMaterials.current,onMaterialsChange:setExternalDirty}):null),
 head?h(React.Fragment,null,(!guided?h('p',null,'项目ID：',projectId,' · 记录版本 ',head.seq,' · 模板版本 ',head.templateVersion,''):null),h('details',null,h('summary',null,'总体规划讨论 · 手工外部交接'),h('select',{'aria-label':'项目讨论目标',style:field,value:target,disabled:locked,onChange:e=>{invalidate();setTarget(e.target.value)}},['DSH','Codex','ZCode','Other'].map(x=>h('option',{key:x,value:x},x))),h('textarea',{'aria-label':'项目讨论需求',style:field,maxLength:12000,disabled:locked,value:request,onChange:e=>{invalidate();setRequest(e.target.value)}}),h('p',null,'复制范围默认全关，不自动附加论文或其他项目；您填写的文字可能含敏感内容。修改目标后请先保存，再生成讨论上下文。'),Object.entries({title:'已保存项目标题',goal:'已保存目标与范围',template:'已确认步骤模板'}).map(([k,label])=>h('label',{key:k,style:{display:'block'}},h('input',{type:'checkbox',disabled:locked,checked:scope[k],onChange:e=>{invalidate();setScope({...scope,[k]:e.target.checked})}}),label)),h('fieldset',{'data-testid':'project-history-selection',disabled:locked},h('legend',null,'明确选择历史讨论（默认不选）'),h('p',null,'仅附加所选轮次原需求与原建议及版本/来源；可能包含敏感文字。不会递归附加旧上下文、论文或其它项目。请核对完整明文预览。'),info.state.projects.find(p=>p.id===projectId)?.revisions.filter(r=>r.kind==='discussion').map(r=>h('label',{key:r.id,style:{display:'block'}},h('input',{type:'checkbox','data-history-id':r.id,checked:selectedHistory.some(x=>x.id===r.id),onChange:e=>{invalidate();setSelectedHistory(e.target.checked?[...selectedHistory,{id:r.id,sha256:r.sha256}]:selectedHistory.filter(x=>x.id!==r.id))}}),'#'+r.seq+' '+r.time+' · '+r.discussion.target+' · '+r.discussion.request))),h('label',null,h('input',{'data-testid':'project-include-plan-contract',type:'checkbox',checked:includePlanContract,disabled:locked,onChange:e=>{invalidate();setIncludePlanContract(e.target.checked)}}),'在人工交接预览中附结构化步骤输出契约（默认不附）'),h('button',{disabled:locked||!request.trim(),onClick:()=>run(async()=>{const raw=await ctl.payload({...base(),target,request,scope,selectedHistory});if(current())setPayload(includePlanContract?JSON.stringify({handoff:JSON.parse(raw),outputContract:externalPlanCore.makeExternalPlanContract(JSON.parse(binding)),sent:false},null,2):raw)})},'预览项目讨论上下文'),h('button',{disabled:true},'发送项目规划给AI（未连接）'),payload?h('div',null,h('pre',{'data-testid':'project-context-preview',style:{whiteSpace:'pre-wrap',maxHeight:260,overflow:'auto'}},payload),h('button',{disabled:locked,onClick:()=>run(async()=>{if(!navigator.clipboard?.writeText)throw Error('CLIPBOARD_UNAVAILABLE：请手动复制预览');await navigator.clipboard.writeText(payload);if(current())setError('已复制，未发送。')})},'复制项目上下文（不发送）')):null,h(PlanningModelSimulation,{ctl,purpose:'project-planning',input:{namespace:store.getStorageKey?.(),request:{...base(),target,request,scope,selectedHistory}},contextKey:binding+':'+formBinding,disabled:locked||!request.trim(),onUse:text=>{invalidate();setSuggestion(text);setError('已填入带标记的本地模拟建议草稿，未保存、未改模板。')}}),h(PlanningHttpFixture,{ctl,purpose:'project-planning',input:{namespace:store.getStorageKey?.(),request:{...base(),target,request,scope,selectedHistory}},contextKey:binding+':'+formBinding,disabled:locked||!request.trim(),onUse:text=>{invalidate();setSuggestion(text);setError('已填入带标记的本地HTTP合成建议草稿，未保存、未改模板。')}}),typeof PlanningHostFixture==='function'?h(PlanningHostFixture,{ctl,purpose:'project-planning',input:{namespace:store.getStorageKey?.(),request:{...base(),target,request,scope,selectedHistory}},contextKey:binding+':'+formBinding,disabled:locked||!request.trim(),onUse:text=>{invalidate();setSuggestion(text);setError('已填入带合成标记的Host回环建议草稿，未保存、未改模板。')}}):null,h('textarea',{'aria-label':'项目外部建议',placeholder:'手工粘贴建议/自己的讨论结论，不会自动改模板。',style:field,maxLength:16000,disabled:locked,value:suggestion,onChange:e=>{invalidate();setSuggestion(e.target.value)}}),h('button',{disabled:locked||!request.trim(),onClick:()=>prepare({kind:'discussion',target,request,scope,suggestion,selectedHistory})},'预览保存项目讨论')),
    tool('步骤 Prompt 讨论',head.templateRaw?h(ProjectTemplatePromptDiscussion,{key:projectId+':'+head.sha256,ctl,store,projectId,head,history:info.state.projects.find(p=>p.id===projectId)?.revisions||[],disabled:disabled||busy||!info||!lock,formBlocked:formDirty||!!preview,onDraftState:setPromptDraftState,draftRef:promptDraftRef,onSaved:(s,id)=>{setInfo(s);setProjectId(id);resetDraft(projectPlanningCore.latestProject(s.state,id));setError('已保存所选Prompt为模板新版本；本轮讨论未保存，论文流程未改动。')}}):null),
 h('details',{'data-testid':'project-template-editor'},h('summary',null,'编辑可复用步骤模板（不应用论文）'),h('p',null,'模板固定为手动推进、无合成授权。每步输入/输出/审核标准写入Prompt；依赖和完成条件需显式调整，非法关系会拒绝保存。'),definition.nodes.map((n,i)=>h('article',{key:n.id,style:{borderTop:'1px solid #444',padding:12}},h('p',null,'稳定节点ID：',n.id),h('input',{'aria-label':'模板节点'+i+'名称',style:field,maxLength:100,disabled:locked,value:n.name,onChange:e=>editNode(i,'name',e.target.value)}),h('select',{'aria-label':'模板节点'+i+'类型',style:field,disabled:locked,value:n.kind,onChange:e=>changeTemplateKind(i,e.target.value)},h('option',{value:'work'},'工作'),h('option',{value:'review'},'审核')),h('textarea',{'aria-label':'模板节点'+i+'Prompt',style:field,maxLength:16000,disabled:locked,value:n.prompt,onChange:e=>editNode(i,'prompt',e.target.value)}),h('p',null,'依赖节点：'),definition.nodes.filter(x=>x.id!==n.id).map(x=>h('label',{key:x.id,style:{display:'block'}},h('input',{type:'checkbox',disabled:locked,checked:n.dependsOn.includes(x.id),onChange:e=>editNode(i,'dependsOn',e.target.checked?[...n.dependsOn,x.id]:n.dependsOn.filter(id=>id!==x.id))}),x.name+' ['+x.id+']')),n.kind==='review'?h('select',{'aria-label':'模板节点'+i+'审核目标',style:field,disabled:locked,value:n.reviewTarget||'',onChange:e=>editNode(i,'reviewTarget',e.target.value)},h('option',{value:''},'选择审核的工作节点（还需勾选依赖）'),definition.nodes.filter(x=>x.kind==='work').map(x=>h('option',{key:x.id,value:x.id},x.name))):null,h('label',null,h('input',{type:'checkbox',disabled:locked,checked:definition.policy.completion.nodeIds.includes(n.id),onChange:e=>completion('nodeIds',n.id,e.target.checked)}),'完成条件包含此节点'),n.kind==='review'?h('label',null,h('input',{type:'checkbox',disabled:locked,checked:definition.policy.completion.reviewIds.includes(n.id),onChange:e=>completion('reviewIds',n.id,e.target.checked)}),'完成条件要求此审核'):null,h('button',{disabled:locked,onClick:()=>removeTemplateNode(n.id)},'移除此模板节点（需自行修复依赖）'))),h('button',{disabled:locked||definition.nodes.length>=30,onClick:()=>{invalidate();setDefinition(d=>({...d,nodes:[...d.nodes,{id:'node-'+crypto.randomUUID(),name:'新工作步骤',kind:'work',prompt:'输入：待明确。输出：待明确。审核标准：待明确。',dependsOn:[],reviewTarget:null}]}))}},'添加模板步骤'),h('button',{disabled:locked,onClick:()=>prepare({kind:'template',definition})},'预览模板新版本')),
 h('details',{'data-testid':'project-application'},h('summary',null,'将已确认模板应用到论文'),h('p',null,'先保存固定模板应用方案，再单独确认落地图版本。不会自动关联项目或入队；同一论文的图与研究状态由所有关联项目共享，应用可能影响其他项目。已有图只追加版本，旧运行保留；历史节点冲突会拒绝，不暗中改ID或覆盖。活跃运行/队列占用时禁止应用。'),h('select',{'aria-label':'模板目标论文',style:field,value:paperId,disabled:locked,onChange:e=>{invalidate();setPaperId(e.target.value)}},h('option',{value:''},info.papers.length?'明确选择目标论文':'尚无论文，可先保留项目/模板'),info.papers.map(p=>h('option',{key:p.id,value:p.id},p.title+' ['+p.id+']'))),h('button',{disabled:locked||!paperId||!head.templateRaw,onClick:()=>prepare({kind:'application',paperId})},'预览固定模板应用方案'),head.application?h('div',null,h('p',null,'已保存应用方案，目标论文ID：',head.application.paperId,'；落地状态需核查工作流历史，保存方案本身不表示已应用。'),h('button',{disabled:locked,onClick:()=>run(async()=>{const p=await ctl.prepareApply(projectId,head.id);if(current()){setPreview(p);setAck(false)}})},'核查并预览落地图版本')):null,typeof ProjectApplicationFlowPanel==='function'?h(ProjectApplicationFlowPanel,{store,projectId,paperId,contextKey:JSON.stringify([head.sha256,applicationScopeToken]),disabled:locked,onMembershipChanged,onNavigate:onApplicationNavigate}):null),
 h('details',null,h('summary',null,'不可覆盖的项目历史'),info.state.projects.find(p=>p.id===projectId)?.revisions.map(r=>h('div',{key:r.id},h('p',null,'#'+r.seq+' '+r.kind+' · 模板v'+r.templateVersion+' · '+r.time),h('p',null,r.discussion?.suggestion||r.goal),h('small',null,r.sha256))))) :null,
 null),
 preview?h('section',{'data-testid':'project-planning-preview'},h('h3',{ref:previewHeading,tabIndex:guided?-1:undefined},preview.kind==='apply-project-template'?'最后确认：创建目标论文图版本（不运行）':preview.record.kind==='application'?'保存固定应用方案，不改变论文图':guided&&preview.record.kind==='goal'?'确认项目内容':'确认项目记录/模板新版本'),guided&&preview.record.kind==='goal'?h('div',null,h('strong',null,title),h('p',{style:{whiteSpace:'pre-wrap'}},goal),
   !head&&pendingJoin.current?h('p',null,'保存后加入论文 · ',pendingJoin.current.title):null):h('pre',{style:{whiteSpace:'pre-wrap',maxHeight:350,overflow:'auto'}},JSON.stringify(preview.diff,null,2)),preview.sharedUse?h('section',{'data-testid':'project-application-shared-impact'},h('p',null,preview.sharedUse.notice||'共享论文流程，非项目隔离副本；请核对所有已关联项目。'),h('pre',{style:{whiteSpace:'pre-wrap'}},JSON.stringify({sharedUse:preview.sharedUse,affectedProjects:preview.affectedProjects},null,2))):null,h('label',{className:guided?'prism-check':undefined},h('input',{'aria-label':'确认项目差异',type:'checkbox',checked:ack,disabled:busy,onChange:e=>setAck(e.target.checked)}),guided&&preview.record.kind==='goal'?'已核对项目内容，仅保存到本机':'我已核对目标、模板及差异；不授权运行或外发'),h('div',{className:guided?'prism-actions':undefined},h('button',{type:'button',className:guided?'prism-primary':undefined,disabled:locked||!ack,onClick:savePreview},guided&&preview.record.kind==='goal'?'保存项目':'确认当前项目动作'),h('button',{type:'button',disabled:busy,onClick:()=>{invalidate();if(guided)projectHeading.current?.focus()}},'取消项目预览'))):null);
}
