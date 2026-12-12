// The existing bibliography controller owns the edit buffer, history and lock.
function StudioCitationEditor({paper,papers,projectId,view,saved,original,draft,preview,ready,dirty,canSave,busy,
   ack,setAck,edit,replace,prepare,save,message,reload,discard,advanced,onDismiss}) {
  const suggestion=React.useMemo(()=>studioCore.suggestStudyCitation(paper.document),[paper]);
  const values=suggestion?.fields;
  const labels={title:'题名',authors:'作者',year:'年份',doi:'DOI'};
  const heading=React.useRef(null);
  const [oldTitle,rememberTitle]=React.useState(null);
  const value=f=>Array.isArray(f)?f.join('、'):f??'';
  const showValues=fields=>h('dl',null,Object.keys(labels).filter(k=>!(fields===values&&k==='doi'&&suggestion.ambiguous)).map(key=>h(React.Fragment,{key},
    h('dt',null,labels[key]),h('dd',null,value(fields[key])||'未填写'))));
  const fillable=Object.keys(values??{}).filter(k=>k!=='title'&&draft&&value(draft[k])===''&&value(values[k])!=='');
  const duplicate=draft?.doi&&papers.find(p=>p.id!==paper.id&&p.metadata?.doi?.toLowerCase()===draft.doi.trim().toLowerCase());
  const baseChanged=saved&&saved.origin!==view.origin;
  const yearError=draft?.year!=null&&(!Number.isInteger(draft.year)||draft.year<1000||draft.year>3000);
  const doiError=draft?.doi&&!/^10\.\d{4,9}\/\S+$/iu.test(draft.doi);
  const invalid=!!(draft&&(!draft.title.trim()||yearError||doiError));
  const status=({
    INVALID_BIBLIOGRAPHY_FIELDS:'请检查题名、年份、DOI、作者和标签。每位作者与标签各占一行，最多各 20 行。',
    BIBLIOGRAPHY_STALE:'书目或项目已更新。请保留草稿，重新读取后再确认。',
    BIBLIOGRAPHY_LIMIT:'书目笔记空间已满。请先下载当前范围的备份。',
    INVALID_BIBLIOGRAPHY_RECORD:'此范围的书目修订已达上限，请先备份或检查已有记录。',
  })[message]||message;
  React.useEffect(()=>{if(preview)heading.current?.focus()},[preview]);
  const field=(key,title,options={})=>h('label',{key},title,
    h(options.multiline?'textarea':'input',{name:key,disabled:!ready,rows:options.multiline?options.rows||2:undefined,
      'aria-invalid':options.invalid?'true':undefined,autoComplete:'off',maxLength:options.max,inputMode:options.mode,
      value:Array.isArray(draft[key])?draft[key].join('\n'):draft[key]??'',onChange:event=>{
        const text=event.target.value;
        if(key==='title')rememberTitle(null);
        if(key==='year'&&text&&!/^\d{1,4}$/u.test(text))return;
        edit(key,Array.isArray(draft[key])?text.split('\n'):key==='year'?(text?Number(text):null):text);
      }}));
  const blank=()=>replace({...draft,...Object.fromEntries(fillable.map(k=>[k,values[k]]))});
  return h(StudioDialog,{name:'核对书目',className:'studio-citation',onDismiss,beforeDismiss:()=>!busy,
    footer:h(React.Fragment,null,h('small',{role:'status'},busy?'正在核对书目…':dirty?'草稿留在当前页面，关闭浏览器前请保存。':
      saved?'已保存第 '+saved.version+' 版':'未改动原始书目'),
      h('div',{className:'studio-actions'},
        studioAction(null,'关闭窗口',onDismiss,{disabled:busy}),
        preview?studioAction(prismUi.Check,'确认保存书目',save,{disabled:!ready||!ack||!canSave,className:'prism-primary'}):
         studioAction(prismUi.FileCheck2,'预览书目',prepare,{disabled:!ready||!draft||!dirty||invalid,className:'prism-primary'})))},
    h('p',{className:'prism-muted'},projectId?'本项目使用的书目修订':'共享论文库的书目修订',' · ',paper.title),
    baseChanged?h('p',{className:'studio-warning'},'原书目已变化，请根据当前来源重新核对。'):null,
    !canSave?h('p',{role:'alert'},'当前环境无法安全写入书目，请使用支持独占写入的浏览器。'):null,
    h('div',{className:'studio-citation-panes'},
      h('div',null,
        suggestion?h('section',null,h('h3',null,'PDF 首页候选'),
          h('p',{className:'prism-muted'},'从文件内第 1 页识别。补入后仍需核对。'),
          showValues(values),
          suggestion.ambiguous?h('div',{className:'studio-dois'},
            h('p',{className:draft?.doi?'prism-muted':'studio-warning'},draft?.doi?'本页同时列出多个 DOI，请复核已填编号。':'本页有多个 DOI，可能包含数据集。请选择对应论文的一项。'),
            suggestion.candidates.map(item=>h('div',{key:item.doi},
             h('small',null,item.inCitation?'书目行　…':'…',item.quote),
             item.doi===draft?.doi?.toLowerCase()?h('strong',null,'已填入　',item.doi):studioAction(null,item.doi,()=>edit('doi',item.doi),{disabled:!ready||!!draft?.doi,
              'aria-label':'填入 DOI '+item.doi,variant:'ghost'}))),
            draft?.doi?h('small',null,'清空引用信息中的 DOI 后可以改选。'):null):null,
          h('div',{className:'studio-actions'},fillable.length?studioAction(prismUi.Plus,'补入空白字段',blank,{disabled:!ready}):null,
            oldTitle!==null?studioAction(null,'还原标题',()=>{edit('title',oldTitle);rememberTitle(null)},{disabled:!ready}):
             values.title&&values.title!==draft?.title?studioAction(prismUi.PencilLine,'使用首页题名',()=>{
               rememberTitle(draft.title);edit('title',values.title);
             },{disabled:!ready}):null),
          h('details',null,h('summary',null,'展开首页提取文字'),h('pre',{className:'studio-preserve'},suggestion.firstPage))):
         h(React.Fragment,null,h('h3',null,'原始书目'),showValues(original)),
        h('p',{className:'prism-muted'},'保存时追加新版本，保留导入信息和去重依据。写作导出时可选择使用本次修订。'),
        saved?h('details',null,h('summary',null,'查看书目历史 · ',saved.version,' 版'),
          view.record.revisions.slice().reverse().map(r=>h('div',{key:r.version},h('strong',null,'第 ',r.version,' 版 · ',new Date(r.savedAt).toLocaleDateString('zh-CN')),showValues(r.fields)))):null),
      h('div',null,h('h3',null,'引用信息'),
        draft?h(React.Fragment,null,
          field('title','题名',{max:500,multiline:true,invalid:!draft.title.trim()}),
          field('authors','作者（每行一位）',{max:6020,multiline:true,rows:3}),
          h('div',{className:'studio-citation-id'},field('year','出版年份',{max:4,mode:'numeric',invalid:yearError}),field('doi','DOI',{max:300,invalid:doiError})),
          yearError?h('p',{className:'studio-warning'},'请填写四位年份，或留空。'):null,
          doiError?h('p',{className:'studio-warning'},'请填写以 10. 开头的 DOI，或留空。'):null,
          duplicate?h('p',{className:'studio-warning'},'与「',duplicate.title,'」的 DOI 相同。这里只记录修订，不合并文献。'):null,
          h('details',null,h('summary',null,'个人标签与说明'),field('tags','标签（每行一个）',{multiline:true,max:1020}),
            field('note','修正说明',{multiline:true,max:2000})),
          h('div',{className:'studio-actions'},studioAction(null,'重新读取',reload,{disabled:busy,variant:'ghost'}),
           studioAction(null,'放弃本篇草稿',discard,{disabled:!ready||!dirty,variant:'ghost'}))):null,
        preview?h('section',{className:'studio-decision-confirm'},
         h('h4',{ref:heading,tabIndex:-1},'待保存 · 第 ',(saved?.version??0)+1,' 版'),
         showValues(JSON.parse(preview.value.fields)),
         h('p',null,'个人标签　',value(draft.tags)||'无'),h('p',null,'说明　',draft.note||'无'),
         h('label',null,h('input',{type:'checkbox',checked:ack,disabled:!ready,onChange:e=>setAck(e.target.checked)}),'已核对本篇书目和保存范围')):null,
        message?h('p',{role:'status'},status):null)),
    h('details',null,h('summary',null,'原始书目、标签检索与单篇备份'),advanced));
}
