// Application chrome. The shell and every panel share the host's React instance.
const studioReaderMode=PRISM_DEVELOPMENT_PREVIEW&&globalThis.__PRISM_READER_ONLY__===true;
const studioIcon=(Icon,size=17)=>Icon?h(Icon,{size,strokeWidth:1.8,'aria-hidden':true,focusable:false}):null;
const studioAction=(Icon,label,onClick,props={})=>h('button',{type:'button',onClick,...props},studioIcon(Icon),label);
function studioIconButton(Icon,label,onClick,props={}) {
  return h('button',{type:'button',variant:'ghost','aria-label':label,title:label,onClick,...props,
    className:'studio-icon '+(props.className||'')},studioIcon(Icon));
}
function studioPosition(store) {
  try {
    const value=JSON.parse(localStorage.getItem(store.getStorageKey()+':last-view'));
    if (value && ['projectId','paperId','view'].every(key=>typeof value[key]==='string'&&value[key].length<=300)) return value;
  } catch {}
  return {};
}
function rememberStudioPosition(store,projectId,paper,view) {
  if (!paper) return;
  try {
    localStorage.setItem(store.getStorageKey()+':last-view',JSON.stringify({projectId:projectId||'',paperId:paper.id,view}));
  } catch { /* Optional UI preference. A failed write never changes a research record. */ }
}
function StudioDialog({name,children,onDismiss,beforeDismiss,className='',initial,footer}) {
  const dialog=React.useRef(null),id=React.useId();
  const latest=React.useRef(onDismiss); latest.current=onDismiss;
  const guard=React.useRef(beforeDismiss); guard.current=beforeDismiss;
  React.useLayoutEffect(()=>{
    const node=dialog.current;
    const first=initial?.current??node.querySelector('[data-first]');
    if(first) first.setAttribute('autofocus','');
    node.showModal();
    const dismiss=()=>latest.current();
    const cancel=e=>{if(guard.current?.()===false)e.preventDefault()};
    node.addEventListener('close',dismiss);node.addEventListener('cancel',cancel);
    return ()=>{node.removeEventListener('close',dismiss);node.removeEventListener('cancel',cancel);if(node.open)node.close()};
  },[]);
  return h('dialog',{ref:dialog,className:'studio-dialog '+className,'aria-labelledby':id},
    h('header',{className:'studio-dialog-top'},h('h2',{id},name),studioIconButton(prismUi.X,'关闭',()=>{if(guard.current?.()!==false)dialog.current.close()})),
    h('div',{className:'studio-dialog-body'},children),footer?h('footer',{className:'studio-dialog-foot'},footer):null);
}
function StudioFinder({papers,choices,onDismiss,onChoose,store,project,paper,onJump,canSelectPaper}) {
  const desk=useStudioDesk(store,project,papers,true);
  const [term,setTerm]=React.useState(''),[draft,setDraft]=React.useState('');
  const composing=React.useRef(false), id=React.useId();
  const index=React.useMemo(()=>paperLookupCore.createPaperLookup(papers),[papers]);
  const found=paperLookupCore.lookupPapers(index,{query:term,textFilter:'all'});
  const links=choices.filter(([,label])=>label.includes(term.trim()));
  const matches=studioCore.findDeskItems(desk.rows,term,paper?.id);
  const docs=found.results.slice(0,40).map(p=>['paper',p.title,prismUi.FileText,p.id,
    p.snippet?p.snippet.label+' · '+p.snippet.text:null]);
  const notes=matches.slice(0,40).map(item=>['entry',item.text.slice(0,110),prismUi.NotebookPen,
    item.kind+':'+item.paperId+':'+(item.id||item.requestId||item.instanceId)+':'+(item.nodeId||''),item.label+' · '+item.title,item]);
  const options=[...notes,...docs,...links];
  const run=item=>{
    if(!item)return;
    if(['entry','paper'].includes(item[0])&&!canSelectPaper)return;
    if(item[0]==='entry'){onDismiss();onJump(item[5]);return}
    onChoose(item);
  };
  return h(StudioDialog,{name:'搜索与跳转',className:'studio-finder',onDismiss},
    h(PrismSearch,{'aria-label':'在当前范围定位'},
      h('label',{htmlFor:id},'论文、作者、原文、研究问题、判断或工具'),
      h('input',{id,name:'query',type:'search','data-first':'',value:draft,autoComplete:'off',autoCapitalize:'none',spellCheck:false,
        placeholder:'输入关键词',maxLength:200,
        onCompositionStart:()=>{composing.current=true},
        onCompositionEnd:e=>{composing.current=false;setTerm(e.currentTarget.value)},
        onChange:e=>{setDraft(e.target.value);if(!composing.current&&!e.nativeEvent.isComposing)setTerm(e.target.value)},
        onKeyDown:e=>{
          if(composing.current||e.nativeEvent.isComposing||e.nativeEvent.keyCode===229)return;
          if(e.key==='Enter'||e.key==='ArrowDown'){
            e.preventDefault();
            if(e.key==='Enter'&&options.length===1&&!desk.loading)run(options[0]);
            else e.currentTarget.closest('dialog')?.querySelector('li button:not(:disabled)')?.focus();
          }
        }})),
    h('p',{className:'prism-muted',role:'status'},found.error?'请减少关键词。':desk.loading?'正在查找项目研究记录…':options.length?
      [term.trim()&&project?matches.length+' 条研究记录':'',found.results.length+' 篇论文',links.length+' 个工具',
        matches.length>40||found.results.length>40?'各显示前 40 条':''].filter(Boolean).join(' · '):'没有匹配。试试更短的关键词。'),
    desk.error?h('p',{className:'studio-warning'},'当前无法读取部分记录，暂时只搜索论文与工具。'):null,
    h('ul',{className:'studio-search-list',onKeyDown:studioDirection},options.map((item,i)=>h('li',{key:item[3]||item[0]},
      studioAction(item[2],h('span',null,item[1],item[4]?h('small',null,item[4]):null),()=>run(item),
       {variant:'ghost',className:'studio-flat',disabled:!canSelectPaper&&['paper','entry'].includes(item[0]),
        onKeyDown:e=>{if(i===0&&e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();e.currentTarget.closest('dialog').querySelector('input[type=search]')?.focus()}}})))));
}
function StudioStorageIndicator({recovery,open}) {
  const state=React.useSyncExternalStore(recovery.subscribe,recovery.getSnapshot,recovery.getSnapshot);
  const paired=state.paired&&state.current;
  const full=state.capacity && (state.capacity.pdfBytes>=.85*state.capacity.maxTotal ||
    state.capacity.count>=.85*state.capacity.maxFiles||state.capacity.textBytes>=.85*state.capacity.maxText);
  const label=state.phase==='error'?'副本未更新':state.phase==='saving'?'正在保存副本':state.empty&&state.current?'可恢复本机副本':
    state.phase==='restoring'?'核对副本中':state.paused?'副本已暂停':full?'副本容量预警':paired?'本机副本 · '+new Date(state.current.savedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):
    state.phase==='checking'?'检查副本中':'本机副本未启用';
  return studioAction(state.phase==='error'?prismUi.CircleAlert:prismUi.HardDrive,h('span',null,label),open,
    {className:'studio-status-action',variant:'ghost','aria-label':label,'data-urgent':state.empty&&!!state.current,
       'data-warn':state.phase==='error'||!!full,title:'查看本机副本和恢复选项'});
}
function GuidedWorkspaceChrome({store,project,projects,paper,papers,onSelect,modelStatus,area,destination,onNavigate,
  onShortcut,onArchive,onRestore,onProject,onJump,canRead,canSelectPaper,scopeStatus,children,position}) {
  const [preferences,setPreferences]=React.useState(()=>studioSettings(store));
  function savePreferences(next) {
    try{localStorage.setItem(store.getStorageKey()+':studio-preferences',JSON.stringify(next))}catch{return false}
    if(preferences.collapsed!==next.collapsed)setCollapsed(next.collapsed);
    setPreferences(next);return true;
  }
  const [collapsed,setCollapsed]=React.useState(preferences.collapsed), [narrow,setNarrow]=React.useState(false);
  const [navigationOpen,setNavigationOpen]=React.useState(false), [modal,setModal]=React.useState('');
  const frame=React.useRef(null), sidebar=React.useRef(null), toggle=React.useRef(null), navId=React.useId();
  const connection={ready:'DeepSeek 账号已就绪','signed-out':'DeepSeek 待登录',unavailable:'DeepSeek 暂不可用',
    checking:'读取账号状态中',local:'DeepSeek 直连未配置','owner-required':'需要重新授权本机宿主',busy:'DeepSeek 忙碌中',unconfigured:'DeepSeek 直连未配置'};
  const primary=[['library','论文库',prismUi.LibraryBig],['planning','研究计划',prismUi.ClipboardList],
    ['execution','执行与复核',prismUi.CirclePlay],['results','研究结果',prismUi.FileCheck2]];
  const tools=[['reader','正文阅读',prismUi.BookOpen,!canRead],['reading','摘录对照',prismUi.Highlighter],
    ['notebook','判断与写作',prismUi.NotebookPen,!project?.id],['argument','研究论证',prismUi.Network,!project?.id],
    ['progress','研究进度',prismUi.ListChecks]];
  const commands=[...primary,...tools].filter(row=>!row[3]).map(([k,t,icon])=>[k==='results'?'saved':k,t,icon]);
  const section=[...primary,...tools].find(([key])=>key===destination)?.[1]??
    ({saved:'已保存结果',matrix:'项目矩阵',comparison:'文献对照表'})[destination]??'研究成果';
  const shrink=collapsed&&!narrow;
  const projectTitle=project?.title||'共享论文库';
  const showDrawer=()=>{if(narrow)setNavigationOpen(!navigationOpen);else setCollapsed(!collapsed)};
  function closeDrawer() {
    if (narrow && navigationOpen) {setNavigationOpen(false);toggle.current?.focus({preventScroll:true})}
  }
  function shortcut(key) {
    if(onShortcut(key)!==false)closeDrawer();
  }
  function openStorage(){
    if(!store.workspaceRecovery)return onArchive();
    closeDrawer();setModal('local');
  }
  function openModal(id){closeDrawer();setModal(id)}
  React.useLayoutEffect(()=>{
    const box=frame.current.closest('.prism-shell');
    const update=()=>{
      const size=box.clientWidth<940;
      setNarrow(size);
      if(!size)setNavigationOpen(false);
      if(box.clientHeight>0)frame.current.style.setProperty('--studio-height',(box.clientHeight-parseFloat(getComputedStyle(box).paddingTop||'0'))+'px');
    };
    update();
    if(typeof ResizeObserver!=='function')return;
    const observer=new ResizeObserver(update);observer.observe(box);return ()=>observer.disconnect();
  },[]);
  React.useLayoutEffect(()=>{
    const node=sidebar.current;
    if(!narrow)return;
    if(navigationOpen) {
      if(typeof node.showPopover==='function'&&!node.matches(':popover-open'))node.showPopover();
      node.querySelector('[aria-selected="true"]')?.focus();
    } else if(typeof node.hidePopover==='function'&&node.matches(':popover-open'))node.hidePopover();
    function closed(event){if(event.newState==='closed'&&!node.matches(':popover-open'))setNavigationOpen(false)}
    node.addEventListener('toggle',closed);
    return ()=>node.removeEventListener('toggle',closed);
  },[narrow,navigationOpen]);
  function paperButton(item) {
    return h('li',{key:item.id},h('button',{type:'button',className:'studio-tree-row',variant:'ghost',
      title:item.title,'aria-label':'选择论文：'+item.title,'aria-current':paper?.id===item.id?'true':undefined,
      disabled:!canSelectPaper,onClick:()=>{if(onSelect(item.id)!==false)closeDrawer()}},
      studioIcon(prismUi.FileText,15),h('span',null,item.title)));
  }
  const makeTool=([key,label,Icon,off])=>h('li',{key},studioAction(Icon,h('span',null,label),()=>shortcut(key),
    {className:'studio-nav-link',variant:'ghost','aria-current':destination===key?'page':undefined,
      'aria-label':label,title:off?(key==='reader'?'先选择一篇论文':'请先创建或选择项目'):label,disabled:!!off}));
  const hasPopover=typeof HTMLElement!=='undefined'&&'showPopover' in HTMLElement.prototype;
  return h('div',{ref:frame,className:'prism-frame studio-frame','data-tool':tools.some(([key])=>key===destination),'data-compact':shrink,
    'data-density':preferences.density,'data-narrow':narrow,'data-open':navigationOpen,onKeyDown:e=>{
      if(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||modal||e.target.closest?.('dialog'))return;
      if(preferences.keys&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='k'){
        e.preventDefault();openModal('find');
      }
    }},
    h('aside',{className:'prism-sidebar',ref:sidebar,id:navId,'aria-label':'项目与研究导航',
      popover:narrow&&hasPopover?'auto':undefined,hidden:narrow&&!navigationOpen&&!hasPopover,
      onKeyDown:e=>{if(e.key==='Escape'&&navigationOpen&&!hasPopover){closeDrawer();e.stopPropagation()}}},
      h('div',{className:'prism-sidebar-pane'},
        h('header',{className:'studio-brand'},
          h('span',{className:'studio-mark'},studioIcon(prismUi.Layers3,19)),
          h('h1',null,'PRISM'),
          PRISM_DEVELOPMENT_PREVIEW?h('small',null,studioReaderMode?'本机研读':'本地预览'):null,
          narrow?studioIconButton(prismUi.X,'关闭导航',closeDrawer):null),
        h('div',{className:'studio-project-switch'},
          shrink?studioIconButton(prismUi.FolderOpen,'展开并切换项目',()=>setCollapsed(false)):
          h('label',{className:'studio-select-wrap'},studioIcon(prismUi.FolderOpen),
            h('select',{'aria-label':'切换项目',title:projectTitle,value:project?.id||'',disabled:!canSelectPaper,onChange:e=>{
              if(!onProject(e.target.value))e.target.value=project?.id||'';else closeDrawer();
            }},h('option',{value:''},'共享论文库'),projects.map(p=>h('option',{key:p.id,value:p.id},p.title))),
            studioIcon(prismUi.ChevronsUpDown,15)),
          shrink?null:studioIconButton(prismUi.FolderPlus,'新建项目',()=>{if(onProject('',true))closeDrawer()},{disabled:!canSelectPaper})),
        h('button',{className:'studio-quick',type:'button',variant:'ghost',title:preferences.keys?'搜索与跳转 (Ctrl+K)':'搜索与跳转','aria-label':'查找论文',
          onClick:()=>openModal('find')},studioIcon(prismUi.Search,16),h('span',null,'搜索与跳转'),preferences.keys?h('kbd',null,'Ctrl K'):null),
        h('div',{className:'studio-nav-group'},
          h('h2',null,'工作区'),
          h(PrismTabStrip,{items:primary,active:area,onSelect:key=>{
            if(key==='library'&&destination==='reader')shortcut('library');
            else if(onNavigate(key,narrow)!==false)closeDrawer();
          },label:'研究步骤',vertical:true,icons:Object.fromEntries(primary.map(([id,,Icon])=>[id,Icon])),
            prefix:'workspace-tab-',panelPrefix:'workspace-zone-',className:'prism-stage-tabs'})),
        h('nav',{className:'studio-nav-group','aria-label':'研读工具'},h('h2',null,'阅读与写作'),h('ul',null,tools.map(makeTool))),
        !shrink&&papers.length?h('section',{className:'studio-nav-group studio-tree','aria-label':project?'项目论文':'共享论文','data-testid':'workspace-project-tree'},
          h('h2',null,'当前范围',h('span',null,papers.length)),h('ul',null,papers.slice(0,6).map(paperButton)),
          papers.length>6?studioAction(prismUi.Search,'查找全部论文',()=>openModal('find'),{variant:'ghost'}):null):null,
        h('footer',{className:'studio-nav-footer'},
          studioAction(prismUi.Settings2,h('span',null,'工作台偏好'),()=>openModal('preferences'),{className:'studio-nav-link',variant:'ghost',title:'工作台偏好','aria-label':'工作台偏好'}),
          studioAction(prismUi.Database,h('span',null,'备份与恢复'),()=>openModal('storage'),{className:'studio-nav-link',variant:'ghost',title:'备份与恢复','aria-label':'备份与恢复'}),
          studioAction(prismUi.CircleHelp,h('span',null,'使用指南'),()=>openModal('guide'),{className:'studio-nav-link',variant:'ghost',title:'使用指南','aria-label':'使用指南'})))),
    h('header',{className:'studio-top'},
      h('div',{className:'studio-breadcrumb'},
        h('button',{type:'button',ref:toggle,className:'studio-icon',variant:'ghost','aria-label':narrow?'导航':shrink?'展开侧栏':'收起侧栏',
          title:narrow?'导航':shrink?'展开侧栏':'收起侧栏','aria-expanded':narrow?navigationOpen:!collapsed,'aria-controls':navId,onClick:showDrawer},
          studioIcon(shrink?prismUi.PanelLeftOpen:prismUi.PanelLeft)),
        h('nav',{'aria-label':'当前位置'},h('ol',{className:'prism-context'},h('li',{title:projectTitle},projectTitle),
          h('li',{'aria-hidden':true},studioIcon(prismUi.ChevronRight,14)),h('li',{'aria-current':'page'},section)))),
      papers.length&&area!=='library'?h('label',{className:'studio-paper-switch studio-select-wrap'},studioIcon(prismUi.FileText,15),
        h('select',{'aria-label':'当前论文',title:paper?.title,value:paper?.id||'',disabled:!canSelectPaper,
          onChange:e=>{if(onSelect(e.target.value)===false)e.target.value=paper?.id||''}},
          !paper?h('option',{value:''},'选择论文'):null,papers.map(p=>h('option',{key:p.id,value:p.id},p.title))),
        studioIcon(prismUi.ChevronDown,15)):null,
      h('div',{className:'studio-top-meta'},
        narrow?studioIconButton(prismUi.Search,'查找论文',()=>openModal('find')):null,
        store.workspaceRecovery?h(StudioStorageIndicator,{recovery:store.workspaceRecovery,open:openStorage}):null,
        studioReaderMode?studioAction(prismUi.HardDrive,'仅本机',()=>openModal('guide'),{
          variant:'ghost',className:'studio-local-help',title:'本机保存与模型连接说明','aria-haspopup':'dialog'}):
        h('span',{className:'studio-connection',role:'status','data-ready':modelStatus==='ready','data-testid':'workspace-model-status'},
          connection[modelStatus]||'模型状态待核对'))),
    h('div',{className:'prism-main-surface'},children),
    store.workspaceRecovery?h(WorkspaceRecovery,{...store.workspaceOptions,store,recovery:store.workspaceRecovery,
      dialog:true,visible:modal==='local',onDismiss:()=>setModal('')}):null,
    modal==='preferences'?h(StudioPreferences,{preferences,save:savePreferences,onDismiss:()=>setModal('')}):null,
    modal==='find'?h(StudioFinder,{store,project,paper,onJump,canSelectPaper,papers,choices:commands,onDismiss:()=>setModal(''),onChoose:([key,,,id])=>{
      setModal('');
      if(key==='paper') {if(canSelectPaper&&onSelect(id)!==false)shortcut('library')}
      else shortcut(key);
    }}):null,
    modal==='guide'?h(StudioGuide,{project,onDismiss:()=>setModal(''),move:key=>{setModal('');shortcut(key)}}):null,
    modal==='volumes'?h(StudioOriginalVolumes,{key:project?.id||'',store,papers,project,onDismiss:()=>setModal('')}):null,
    modal==='storage'?h(StudioStorageDialog,{store,onDismiss:()=>setModal(''),onRestore,onArchive,openStorage,
      openVolumes:()=>setModal('volumes')}):null);
}

function StudioGuide({onDismiss,move,project}) {
  return h(StudioDialog,{name:'从一篇论文开始',onDismiss},
    studioReaderMode?h('p',{className:'studio-notice'},'此窗口只在本机研读。资料保存在当前浏览器，清理网站数据前请导出。需要模型时，按快速开始安装 DSH 版。两个工作区各自保存，资料不会自动迁移。'):null,
    h('ol',{className:'studio-guide-list'},...[
      ['导入和阅读','把可信 PDF 拖到论文库，核对提取范围并保存原件。新建项目后，选择「加入当前项目」。','library'],
      ['选一个问题','创建计划，输入问题。可套用研究模板，调整每步任务和整篇输出要求。','planning'],
      studioReaderMode?['对照原文','阅读时保留准确摘录，选定 PDF 文件页并查看表注。可预览研究任务，不会发给模型。','reading']:
      ['核对再发送','明确选择页码和执行端。先预览，确认后才发送。遇到中断请先查回原请求。','execution'],
      studioReaderMode?['写下你的判断','把摘录关联到自己的判断，核实出处后采纳。在「判断与写作」导出阅读稿。',project?'notebook':'library']:
      ['写下你的判断','在已保存的答复中选一句，打开原页，关联依据。确认自己的判断后从「判断与写作」导出。','saved'],
    ].map(([title,text,key])=>h('li',{key},h('div',null,h('strong',null,title),h('p',null,text)),
      studioIconButton(prismUi.ArrowRight,'前往'+title,()=>move(key))))),
    h('p',{className:'prism-muted'},'按 Ctrl + K 查找论文。换设备前请从「备份与恢复」分别下载项目便携备份和 PDF 原件分卷，另存未提交的草稿。'));
}
function StudioStorageDialog({onDismiss,store,onRestore,onArchive,openStorage,openVolumes}) {
  const go=fn=>{onDismiss();requestAnimationFrame(fn)};
  const list=[
    ...(store.workspaceRecovery?[[prismUi.HardDrive,'本机副本','查看上次保存、容量及恢复选项。仅限同一档案。',openStorage]]:[]),
    [prismUi.FileArchive,'项目便携备份','下载和查阅项目历史、判断、请求及回执。原件和草稿需另存。',onArchive],
    [prismUi.FileText,'PDF 原件分卷','按论文范围另存 PDF 原件和校验清单。每卷独立可读。',openVolumes],
    [prismUi.Database,'基础档案备份与恢复','在独立副本中打开基础论文与旧版流程。',onRestore],
  ];
  return h(StudioDialog,{name:'备份与恢复',onDismiss},
    list.map(([Icon,title,detail,action])=>h('button',{key:title,type:'button',className:'studio-choice',variant:'ghost',onClick:()=>go(action)},
      studioIcon(Icon,19),h('span',null,h('strong',null,title),h('small',null,detail)),studioIcon(prismUi.ChevronRight))));
}
