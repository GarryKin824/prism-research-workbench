function StudioSourceSummary({document,execution,answer='',onPage,omitQuestion=false}) {
  let view;
  try{view=studioCore.describeStudyInput(document,execution,answer)}
  catch{return h('p',{className:'studio-warning',role:'status'},'保存的页段无法与当前正文对应。请核对来源版本。')}
  const label=studioCore.pageListLabel;
  function pages(items,scope){
    return onPage?h('span',{className:'studio-ref-pages'},items.map(page=>h('button',{key:page,type:'button',
      variant:'ghost','aria-label':scope+' 第 '+page+' 页',onClick:e=>onPage(page,e.currentTarget)},page))):label(items)+' 页';
  }
  return h('div',{className:'studio-coverage','data-testid':'studio-source-report'},
    !omitQuestion&&execution.basis?.question?h('p',null,h('strong',null,'研究问题'),execution.basis.question):null,
    view.attached?h('p',null,h('strong',null,view.excerpt?'选中文字':'直附原文'),
      view.direct.length?h(React.Fragment,null,'PDF 文件内 ',pages(view.direct,'直附原文')):
       view.excerpt?'仅所选正文片段，页码待核对。':document?.pdfText?'未能确定页码，请核对正文版本。':'本篇保存的文字，无 PDF 页码。'):
    h('p',{className:'studio-warning'},studioIcon(prismUi.CircleAlert,16),
      execution.mode==='plan'?'只按题名和问题提议计划，未附原文。':'未附正文。不能据此确认引文、页码或数字。'),
    view.blind?h('p',null,h('strong',null,'独立复核'),'已排除上游答案，仅保留本次任务和选择的材料。'):
      view.upstream||view.revision?h('p',null,h('strong',null,'已有材料'),[
        view.upstream?view.upstream+' 份上游记录':'',view.revision?'原答复与返修意见':'',
      ].filter(Boolean).join('、')):null,
    view.indirect.length?h('p',null,h('strong',null,'仅转述'),pages(view.indirect,'仅转述'),' · 来自已有材料，未直附这些原页。'):null,
    view.missing.length?h('p',{className:'studio-warning'},h('strong',null,'需补核'),pages(view.missing,'需补核'),' · 答复提及，输入未定位。'):null,
    view.damaged.length?h('p',{className:'studio-warning'},studioIcon(prismUi.CircleAlert,15),
      view.damaged.map(({page,count})=>'第 '+page+' 页 '+count+' 处').join('、'),'字符无法解码，公式和符号需对照原页。'):null,
    view.partial?h('p',{className:'studio-warning'},'提取达到上限，末页文字可能不全。'):null);
}
function StudioRequirementsDelta({used,current}) {
  const diff=studioCore.compareRequirements(used,current);
  const title=used?used.version?'本次使用的流程输出要求 · 第 '+used.version+' 版':'本次未设置流程输出要求':'历史请求未记录要求快照';
  return h('details',{className:'studio-requirements-diff'},h('summary',null,title,
    ['changed','different-content','renumbered'].includes(diff.kind)?h('span',{className:'studio-tag'},
      diff.kind==='renumbered'?'内容相同，版本不同':diff.kind==='different-content'?'同版内容不同':'现已更新'):null),
    diff.kind==='changed'||diff.kind==='different-content'?
      h('div',{className:'studio-diff'},h('div',null,h('h4',null,'实际发送'),h('p',null,diff.prefix,h('del',null,diff.removed),diff.suffix)),
        h('div',null,h('h4',null,'当前要求 · 第 '+current.version+' 版'),h('p',null,diff.prefix,h('ins',null,diff.added),diff.suffix))):
      h('p',{className:'studio-preserve'},used?.text||(used?'此请求没有追加统一要求。':'缺少原快照，未套用当前版本。')));
}
function StudioPagePicker({document,value,onChange,onDismiss}) {
  const [query,setQuery]=React.useState(''),[filter,setFilter]=React.useState('全部');
  const [picked,setPicked]=React.useState(()=>{try{return studioCore.parsePageList(value,document.pdfText.pages)}catch{return []}});
  const deferred=React.useDeferredValue(query);
  const rows=React.useMemo(()=>studioCore.pageIndex(document,deferred),[document,deferred]);
  const visible=rows.filter(row=>filter==='全部'||row.labels.includes(filter));
  const label=studioCore.pageListLabel(picked);
  const set=next=>setPicked([...new Set(next)].sort((a,b)=>a-b));
  const selected=picked.length?(()=>{try{return studioCore.selectStudyPages(document,label).range}catch{return null}})():null;
  const estimate=selected?studioCore.byteLength(studioCore.textOfPageSet(document.text,selected)):0;
  const budget=workbenchModelCore.WORKBENCH_MODEL_TEXT_LIMIT;
  return h(StudioDialog,{name:'选择原文页',onDismiss,className:'studio-page-picker',footer:h(React.Fragment,null,
    h('div',null,h('strong',null,picked.length?label+' 页':'尚未选页'),
      picked.length?h('small',null,selected?'正文 '+estimate.toLocaleString()+' 字节，预览将加入指令等内容。':'部分选页没有可送出的文字。'):null),
    h('div',{className:'prism-actions'},studioAction(null,'清空选择',()=>set([]),{variant:'ghost'}),
      studioAction(prismUi.Check,'使用选页',()=>{onChange(label);onDismiss()},{disabled:!selected||estimate>=budget,className:'prism-primary'})))},
    h('label',null,'搜索提取正文',h('input',{type:'search',placeholder:'例如，Table 2、MWMT 或 置信区间',value:query,maxLength:180,
      'data-first':'',onChange:e=>setQuery(e.target.value)})),
    h('div',{className:'studio-page-filters'},['全部','方法','结果','表图','边界'].map(name=>
      h('button',{key:name,type:'button','aria-pressed':filter===name,variant:'ghost',onClick:()=>setFilter(name)},name))),
    h('p',{className:'prism-muted',role:'status'},'共 '+visible.length+' 页有文字。分类源自关键词，按 PDF 文件内页序选择。'),
    estimate>=budget?h('p',{className:'studio-warning'},'仅正文已用尽预算。减少选页，或改用摘录。'):null,
    h('ul',null,visible.map(row=>h('li',{key:row.page},
      h('label',null,h('input',{type:'checkbox',checked:picked.includes(row.page),'aria-label':'选第 '+row.page+' 页',
        onChange:e=>set(e.target.checked?[...picked,row.page]:picked.filter(p=>p!==row.page))}),
       h('strong',null,'第 '+row.page+' 页'),h('span',null,row.preview,h('small',null,[...row.labels,...(row.damaged?['需核字形']:[])].join(' · '))))))));
}
function StudioMaterials({document,busy,review,include,setInclude,excerpt,setExcerpt,selection,setSelection,selectedPages,pages,setPages,blind,setBlind}) {
  const [choosing,setChoosing]=React.useState(false);
  const hint=React.useId();
  const pdf=document.pdfText;
  const limit=workbenchModelCore.WORKBENCH_MODEL_TEXT_LIMIT;
  const state=React.useMemo(()=>{
    if(!include)return null;
    if(excerpt&&!selection)return {message:'请先在正文框中选中要发送的文字。'};
    if(!excerpt&&pdf&&selectedPages?.error)return {message:selectedPages.error};
    const range=excerpt?selection:selectedPages?.range??null;
    try{
      const raw=workbenchModelCore.workbenchEvidenceText(document.text,range);
      const bytes=studioCore.byteLength(raw);
      const snapshot={basis:{range},includeDocument:true};
      return {bytes,snapshot,message:bytes>=limit?'正文已用尽输入预算，请减少页数或选择文字片段。':''};
    }catch{return {message:'选中的文字无法核对，请重新选择。'}}
  },[document,include,excerpt,selection,pdf,selectedPages,limit]);
  return h('section',{className:'studio-materials','aria-label':'本次研究材料'},
    h('div',{className:'studio-materials-bar'},
      h('label',null,h('input',{type:'checkbox',checked:include,disabled:busy,onChange:e=>{
        setInclude(e.target.checked);if(!e.target.checked)setBlind(false)
      }}),'附上论文正文'),
      !include?h('small',null,'当前未附原文'):pdf?h('small',null,'文件内共 '+pdf.pages+' 页 · 仅发送所选文字'):null),
    include&&!excerpt&&pdf?h('div',{className:'studio-page-input'},
      h('label',null,'PDF 文件内页码',h('input',{'aria-describedby':hint,value:pages,disabled:busy,maxLength:1800,placeholder:'例如 3–4、7、10–11',
        autoComplete:'off',spellCheck:false,onChange:e=>setPages(e.target.value)})),
      studioAction(prismUi.FileSearch,'查找原页',()=>setChoosing(true),{disabled:busy}),
      h('small',{id:hint},'可选多段，按文件页序发送。图表图片不会发送。')):null,
    include?h('label',null,h('input',{type:'checkbox',checked:excerpt,disabled:busy,onChange:e=>{setExcerpt(e.target.checked);setSelection(null)}}),'只发送我选中的正文片段'):null,
    include&&excerpt?h('label',{className:'studio-excerpt'},'在正文中选中要发送的文字',
      h('textarea',{value:document.text,readOnly:true,rows:8,disabled:busy,'data-testid':'model-source-selection',
        onSelect:e=>{const {selectionStart:start,selectionEnd:end}=e.currentTarget;
          setSelection(end>start?{start,end}:null)}}),
      selection?h('span',null,'已选择 '+(selection.end-selection.start)+' 个文本位置'):null):null,
    include&&review?h('label',null,h('input',{type:'checkbox',checked:blind,disabled:busy,onChange:e=>setBlind(e.target.checked)}),
      '先独立核对原文，不发送上游答复'):null,
    state?h('div',{className:'studio-material-info',role:'status'},
      state.snapshot?h(StudioSourceSummary,{document,execution:state.snapshot}):null,
      state.bytes?h('small',null,'原文 '+state.bytes.toLocaleString()+' 字节 · 任务与材料合计上限 '+limit.toLocaleString()+' 字节'):null,
      state.message?h('p',{className:'studio-warning'},state.message):null):null,
    choosing?h(StudioPagePicker,{document,value:pages,onChange:setPages,onDismiss:()=>setChoosing(false)}):null);
}
function StudioPlanTemplates({onUse,disabled}) {
  const [open,setOpen]=React.useState(false),[index,setIndex]=React.useState(0);
  const {plans}=studioCore.STUDY_TEMPLATES,plan=plans[index];
  return h(React.Fragment,null,studioAction(prismUi.BookCopy,'研读模板',()=>setOpen(true),{disabled}),
    open?h(StudioDialog,{name:'选择研读模板',className:'studio-template-picker',onDismiss:()=>setOpen(false),
      footer:h(React.Fragment,null,h('small',null,'只填入步骤草稿，保存新版本才会生效。'),
        studioAction(prismUi.Check,'填入步骤草稿',()=>{if(onUse(plan))setOpen(false)},{className:'prism-primary',disabled}))},
      h('label',null,'研究类型',h('select',{value:index,onChange:e=>setIndex(Number(e.target.value))},
        plans.map(({name},i)=>h('option',{key:name,value:i},name)))),
      h('p',null,plan.why),
      h('p',{className:'studio-callout'},h('strong',null,'建议选页 · '),plan.pages),
      h('ol',{className:'studio-guide-list'},[['核对研究设计',plan.source],['解释核心结果',plan.analysis],['复核判断',plan.review]]
        .map(([title,text])=>h('li',{key:title},h('div',null,h('strong',null,title),h('p',null,text))))),
      h('details',null,h('summary',null,'返修示例与写作建议'),h('p',null,plan.revise),h('p',null,plan.extra)),
      h('p',{className:'prism-muted'},'将改为两步研究和一次人工复核，覆盖当前编辑区的步骤与依赖。历史版本、执行记录和已保存的输出要求保留。')):null);
}
