function StudioStudyComparison({rows,onDismiss}) {
  const comparison=studioCore.compareJudgments(rows);
  function line(label,values,warn=false) {
    return h('tr',{key:label,'data-conflict':warn||undefined},h('th',{scope:'row'},label),
      values.map((v,i)=>h('td',{key:i},v||h('span',{className:'prism-muted'},'未填'))));
  }
  return h(StudioDialog,{name:'对照判断',onDismiss,className:'studio-compare'},
    h('p',{className:'studio-warning'},studioCore.comparisonText(rows)),
    h('div',{role:'region',tabIndex:0,'aria-label':'判断对照表，可横向滚动',className:'studio-compare-scroll'},
      h('table',null,h('thead',null,h('tr',null,h('th',{scope:'col'},'比较项'),
        rows.map(({draft:d,revision})=>h('th',{key:d.id,scope:'col'},d.title,h('small',null,
          (d.confirmed?'已采纳':'待核')+' · 第 '+revision+' 版'))))),
        h('tbody',null,
          line('研究问题',rows.map(row=>row.draft.question)),
          line('判断',rows.map(row=>row.draft.judgment)),
          line('判断性质',rows.map(row=>studioCore.kindLabel(row.draft))),
          line('逐段标注',rows.map(({draft:d})=>d.evidence.map((e,i)=>{
            const line=studioCore.evidenceLine(studioCore.sourceNote(d,e.id));
            return line?'引文 '+(i+1)+'　'+line:'';
          }).filter(Boolean).join('\n')),rows.some(r=>studioCore.measurementDiverges(r.draft))),
          ...Object.entries(studioCore.MEASURES).map(([key,label])=>line(label,rows.map(row=>row.draft.measure[key]),
            comparison.differences.includes(label)||key==='uncertainty'&&comparison.intervalsDiffer||key==='value'&&comparison.valuesDiffer)),
          line('判断依据',rows.map(row=>row.draft.reason)),
          line('所选引文',rows.map(row=>row.draft.evidence.map(r=>r.quote).join('\n\n')))))));
}
function StudioShare({store,project,resolve,book,selection,currentPapers,onDismiss}) {
  const [title,setTitle]=React.useState(project.title||'研究笔记');
  const [report,setReport]=React.useState(null),[error,warn]=React.useState('');
  const [format,setFormat]=React.useState('docx'),[busy,setBusy]=React.useState(false);
  const mount=React.useRef(null),flight=React.useRef(null);
  const namespace=store.getStorageKey(),projectId=project.id;
  const lookup=id=>resolve(id).record;
  const privateFile=format==='json';
  const scope={storage:store.annotationStorage,namespace,projectId};
  const [useRevisions,toggleRevisions]=React.useState(false);
  const [includeReasons,setReasons]=React.useState(false);
  function titleOf(rows,citations,include=useRevisions,heading=title,reasons=includeReasons) {
    return studioCore.shareStudy({rows,papers:currentPapers(),heading,citations:include?citations:[],includeReasons:reasons});
  }
  function revisedCitations(rows) {
    const ids=rows.filter(r=>r.ready&&r.draft.confirmed).map(r=>r.draft.paperId);
    const papers=currentPapers().filter(p=>ids.includes(p.id));
    const raw=localStorage.getItem(namespace+':bibliography-notes-v1');
    const entries=studioCore.citationNotes(raw,namespace,projectId,papers,{allowShared:true});
    return {citations:studioCore.matchingCitations(entries,papers,ids),stale:entries.some(e=>e.changed)};
  }
  async function inspect(download=false){
    if(flight.current)return;
    const op=new AbortController();flight.current=op;setBusy(true);warn('');
    try{
      const notebook=studioCore.studyNotebook(scope);
      const tables=await studioCore.inspectJudgmentSources(selection,studioCheckOptions(store,currentPapers,mount.current,op));
      if (op.signal.aborted)return;
      const current=await notebook.read();
      if(JSON.stringify(book)!==JSON.stringify(current))throw Error('STUDY_CONFLICT');
      const rows=tables.map(row=>{
        if (!row.draft.anchor)return row;
        try {
          const {draft:d}=row;
          const r=lookup(d.anchor.id);
          studioCore.checkStudyBinding(d,r,{namespace,projectId});
          const paper=currentPapers().find(p=>p.id===d.paperId);
          if(studioResultData(resolve,r,paper)?.sameDocument)return row;
        } catch {}
        return {...row,ready:false,missingOrigin:true};
      });
      if(op.signal.aborted)return;
      let metadata;
      try{metadata=revisedCitations(rows)}
      catch{metadata={citations:[],stale:true}}
      const {citations,stale}=metadata;
      const fingerprint=JSON.stringify([rows,metadata]);
      const changed=download&&report?.fingerprint!==fingerprint;
      const preview=titleOf(rows,citations,changed?false:useRevisions);
      if(!download||report?.fingerprint!==fingerprint) {
        if(changed)toggleRevisions(false);
        setReport({rows,preview,fingerprint,citations,stale});
        if(download)warn('资料状态有变化，已更新预览。请核对后再下载。');
        return;
      }
      const prefix='PRISM-研究笔记';
      if(format==='docx'){
        const file=studioCore.studyDocx(preview);
        downloadReadingData(file,prefix+'.docx',file.type);
      }else if(format==='md')downloadReadingData(studioCore.studyMarkdown(preview),prefix+'.md','text/markdown;charset=utf-8');
      else if(format==='csv')downloadReadingData(studioCore.studyCsv(preview),'PRISM-来源附表.csv','text/csv;charset=utf-8');
      else downloadReadingData(studioCore.auditJudgments(rows,lookup),'PRISM-个人核对记录.json');
    }catch(e){if(!op.signal.aborted)warn(studyErrors[e.message]??'无法再次确认所选来源。请重新打开判断与写作。')}
    finally{if(!op.signal.aborted){setBusy(false);flight.current=null}}
  }
  React.useEffect(()=>{inspect();return ()=>{flight.current?.abort();flight.current=null}},[]);
  const preview=report?.preview;
  const invalid=report?.rows.filter(row=>!row.ready)??[];
  const labels={docx:'Word 阅读稿',md:'Markdown 阅读稿',csv:'来源附表 CSV',json:'个人核对记录 JSON'};
  const action=privateFile?'下载个人核对记录':'下载'+labels[format];
  return h(StudioDialog,{name:'预览与导出',className:'studio-share',onDismiss,
    footer:h(React.Fragment,null,
      h('div',{className:'studio-original-status'},
        busy?h('span',{role:'status'},'正在逐篇核对原件和来源…'):null,
        error?h('span',{className:'studio-warning',role:'alert'},error):null,
        preview?h('small',null,privateFile?'个人记录含原句、理由、引文与请求标识。':
          '分享稿含 '+preview.papers+' 篇论文、'+preview.count+' 条判断，排除 '+preview.skipped+' 条。'):null),
      studioAction(prismUi.Download,action,()=>inspect(true),{disabled:busy||!preview||(!privateFile&&!preview.count),className:'prism-primary'}))},
    h('div',{className:'studio-share-tools'},
      h('label',null,'格式',h('select',{disabled:busy,value:format,onChange:e=>setFormat(e.target.value)},
        Object.entries(labels).map(([key,label])=>h('option',{key,value:key},label)))),
      !privateFile&&format!=='csv'?h('label',null,'稿件题目',
        h('input',{maxLength:150,value:title,disabled:busy||!report,onChange:e=>{
          const heading=e.target.value;setTitle(heading);
          setReport({...report,preview:titleOf(report.rows,report.citations,useRevisions,heading)});
        }})):null),
    preview?h(React.Fragment,null,
      !privateFile&&format!=='csv'&&report.rows.some(r=>r.ready&&r.draft.confirmed&&r.draft.reason.trim())?
        h('label',{className:'studio-reason-opt'},h('input',{type:'checkbox',checked:includeReasons,disabled:busy,onChange:e=>{
          const withReasons=e.target.checked;setReasons(withReasons);
          setReport({...report,preview:titleOf(report.rows,report.citations,useRevisions,title,withReasons)});
        }}),'附上我的判断依据与改写理由'):null,
      !privateFile&&report.stale?h('p',{className:'studio-warning'},'部分书目修订已换版或暂时无法核对。这些条目沿用原始书目。'):null,
      !privateFile&&report.citations.length?h('div',{className:'studio-export-bib'},
        h('label',null,h('input',{type:'checkbox',checked:useRevisions,disabled:busy,onChange:e=>{
          const include=e.target.checked;toggleRevisions(include);
          setReport({...report,preview:titleOf(report.rows,report.citations,include)});
        }}),'使用已保存的人工书目（',report.citations.length,' 篇）'),
        h('details',null,h('summary',null,'查看范围与版本'),report.citations.map(r=>h('p',{key:r.paperId},
          r.shared?'共享论文库':'当前项目',' · 第 ',r.version,' 版 · ',r.title,' · ',r.authors.join('、')||'无作者',
          ' · ',r.year||'无年份',' · ',r.doi||'无 DOI')))):null,
      !privateFile&&preview.missingMetadata?h('p',{className:'studio-warning'},preview.missingMetadata+' 篇文献的作者、年份或 DOI 不全，保留现有字段。'):null,
      !privateFile&&invalid.length?h('details',{open:!preview.count},h('summary',null,'分享稿未纳入 '+invalid.length+' 条'),
        h('ul',null,invalid.map(row=>h('li',{key:row.draft.id},row.draft.judgment.slice(0,75),' · ',
          !row.draft.confirmed?'尚未采纳':row.missingOrigin?'原答复或来源版本待核':
            studySourceReasons[row.checks.find(c=>c.status==='pending')?.reason]??'未核对全部依据')))):null,
      privateFile?h('section',null,h('p',{className:'studio-warning'},'仅供自己核对。含选中的待核判断、原句、材料指纹和当时的要求，不含账号配置。'),
        h('ul',null,report.rows.map(row=>h('li',{key:row.draft.id},row.draft.title,' · 第 '+row.revision+' 版 · ',
          row.ready?'依据位置可核对':'仍待核对',h('p',null,row.draft.judgment),
          row.draft.anchor?h('small',null,'关联原句　',row.draft.anchor.quote):null)))):
      !preview.count?h('p',null,'当前没有可分享的判断。请先补齐依据并确认采纳。'):
      format==='csv'?h('div',{className:'studio-compare-scroll',role:'region','aria-label':'来源附表预览',tabIndex:0},
        h('table',null,h('thead',null,h('tr',null,preview.table[0].map((cell,i)=>h('th',{scope:'col',key:i},cell)))),
          h('tbody',null,preview.table.slice(1).map((row,i)=>h('tr',{key:i},row.map((v,i)=>h('td',{key:i},v))))))):
      h('article',{className:'studio-reading-copy'},preview.blocks.map((b,i)=>h(b.style==='Title'?'h3':b.style==='Heading1'?'h4':'p',
        {key:i,'data-kind':b.style},b.text)))):null,
    h('div',{ref:mount,hidden:true}));
}
function StudioJudgmentDetail({row,store,projectId,history,paper,resolve,currentPapers,onEdit,onDismiss}) {
  const [version,change]=React.useState(row.revision);
  const {draft,revision,savedAt}=history.find(r=>r.revision===version)??row;
  const [original,set]=React.useState(null);
  const info=React.useMemo(()=>{
    if(!draft.anchor)return null;
    try{
      const {record}=resolve(draft.anchor.id);
      const data=studioResultData(resolve,record,paper);
      return {data,record};
    }catch{return null}
  },[draft,paper,resolve]);
  return h(StudioDialog,{name:'判断与出处',className:'studio-judgment-detail',onDismiss,footer:h(React.Fragment,null,
    h('small',null,new Date(savedAt).toLocaleString('zh-CN'),' · ',draft.confirmed?'已采纳':'待核对'),
    studioAction(prismUi.PencilLine,'修订最新判断',onEdit,{className:'prism-primary',disabled:revision!==row.revision||!paper}))},
    h('div',{className:'studio-index-head'},h('strong',null,draft.title),
      h('select',{'aria-label':'查看判断版本',value:revision,onChange:e=>change(Number(e.target.value))},
        history.map(r=>h('option',{key:r.revision,value:r.revision},'第 '+r.revision+' 版')))),
    h('h3',null,draft.question),h('p',{className:'studio-judgment-body'},draft.judgment),
    h('p',null,[studioCore.kindLabel(draft),studioCore.RELATIONS[draft.relation],draft.reason].filter(Boolean).join(' · ')),
    draft.anchor?h('section',{className:'studio-claim'},h('small',null,'保留的答复原句'),h('blockquote',null,draft.anchor.quote),
      info?.record.execution?h(StudioResultReceipt,{record:info.record,current:info.data?.current}):null,
      !info?.data?.sameDocument?h('p',{className:'studio-warning'},'保存时的来源版本待核对。'):null):null,
    h('dl',{className:'studio-measure-list'},Object.entries(draft.measure).filter(([,v])=>v).map(([k,v])=>
      h(React.Fragment,{key:k},h('dt',null,studioCore.MEASURES[k]),h('dd',null,v)))),
    h('h4',null,'原文依据'),
    draft.evidence.map(e=>h('div',{key:e.id+':'+version},
      h(StudioExcerptOption,{paper,entry:e,note:studioCore.sourceNote(draft,e.id),onView:(page,mode,position)=>set({page,mode,position})}),
      draft.confirmed&&revision===row.revision&&studioCore.studySourceMatches(e,paper)?
        h(StudioKeepEvidence,{store,projectId,paper,entry:e,draft,currentPapers}):null)),
    original?h(StudioOriginal,{store,paper,currentPapers,firstPage:original.page,initialView:original.mode,position:original.position,
      onDismiss:()=>set(null),claim:draft.judgment,returnLabel:'返回判断'}):null);
}

function StudioNotebook({store,deskJump,finishDeskJump,project,paper,papers,active,libraryRevision,scopeToken,currentPapers,onNavigate}) {
  const projectId=project.id,namespace=store.getStorageKey();
  const [snapshot,setSnapshot]=React.useState(null),[refresh,reload]=React.useReducer(n=>n+1,0);
  const [message,say]=React.useState(''),[error,warn]=React.useState('');
  const [dialog,open]=React.useState(null),[picked,setPicked]=React.useState([]);
  const [filter,setFilter]=React.useState(''),[term,setTerm]=React.useState(''),[relation,setRelation]=React.useState('');
  const [accepted,onlyAccepted]=React.useState(false);
  React.useEffect(()=>{
    if(!active){open(null);return}
    let live=true;
    warn('');setSnapshot(null);
    const controller=instanceOutcomesOverviewCore.createInstanceOutcomesOverviewController({store,storage:globalThis.localStorage,projectId});
    const book=studioCore.studyNotebook({storage:store.annotationStorage,namespace,projectId});
    Promise.all([book.read(),controller.read({explicitReadConsent:true},()=>live).catch(()=>null)])
      .then(([ledger,view])=>{
        if(!live)return;
        currentPapers();
        const drafts=studioPending(store,projectId);
        setSnapshot({book:ledger,drafts,resolve:view?.sourceForResult??(()=>{throw Error('STUDY_REPLY_CHANGED')})});
      }).catch(e=>{if(live)warn(studyErrors[e.message]??'暂时无法读取判断或项目范围。原记录已保留。')});
    return ()=>{live=false};
  },[active,refresh,store,namespace,projectId,libraryRevision,scopeToken]);
  const rows=snapshot?studioCore.selectJudgments(snapshot.book,{term,relation,confirmedOnly:accepted,papers:filter?[filter]:papers.map(p=>p.id)})
    .sort((a,b)=>b.savedAt.localeCompare(a.savedAt)):[];
  const chosen=rows.filter(r=>picked.includes(r.draft.id));
  const selection=picked.length?chosen:rows;
  const visible=(id)=>papers.find(p=>p.id===id);
  const getDraft=(id)=>snapshot?.drafts.find(d=>d.id===id);
  function begin(draft,mode='edit') {
    if(!visible(draft.paperId)){warn('这篇论文不在当前项目。请先恢复论文关联。');return}
    warn('');open({kind:mode,draft});
  }
  function edit(row) {
    const pending=getDraft(row.draft.id);
    if(pending&&pending.base!==row.revision) {warn('同一判断已有旧草稿，请先核对后再编辑。');return}
    begin(pending??{...row.draft,base:row.revision});
  }
  const reset=()=>{setPicked([]);setTerm('');setRelation('');setFilter('');onlyAccepted(false)};
  const select=id=>setPicked(picked.includes(id)?picked.filter(p=>p!==id):[...picked,id]);
  function done(row){open(null);if(row){say((row.draft.confirmed?'已采纳判断':'已保存待核判断')+' · 第 '+row.revision+' 版');reset()}reload()}
  const opener=React.useRef(null);
  const last=React.useRef(null);
  React.useLayoutEffect(()=>{
    if(dialog){if(!last.current)last.current=document.activeElement}
    else if(last.current){const el=last.current;last.current=null;if(el.isConnected)el.focus({preventScroll:true})}
  },[dialog]);
  React.useEffect(()=>{
    if(!active||deskJump?.view!=='notebook'||!snapshot||!finishDeskJump)return;
    if(deskJump.projectId!==projectId||deskJump.paperId!==paper?.id){finishDeskJump(deskJump);return}
    const d=getDraft(deskJump.id);
    const row=studioCore.currentJudgments(snapshot.book).find(r=>r.draft.id===deskJump.id&&r.draft.paperId===deskJump.paperId);
    if(deskJump.kind==='draft'&&d?.paperId===deskJump.paperId)begin(d);
    else if(row&&row.revision===deskJump.revision)open({kind:'detail',row});
    else warn('这条记录已换版或不在当前论文中。已保留原内容，请重新定位。');
    finishDeskJump(deskJump);
  },[active,deskJump,snapshot,projectId,paper?.id]);
  if(!active)return null;
  const missing=snapshot?snapshot.book.versions.some(v=>!visible(v.draft.paperId)):false;
  const hasRows=!!snapshot?.book.versions.length;
  return h('section',{className:'studio-notebook','data-testid':'studio-notebook','aria-label':'判断与写作'},
    h('div',{className:'studio-index-head'},
      h('div',null,h('h3',null,'判断与写作'),h('p',{className:'prism-muted'},'按研究问题整理观点、原文和写作依据。')),
      h('div',{className:'studio-actions'},
        studioAction(prismUi.PencilLine,'写判断',()=>begin(studioCore.newStudyDraft({paper})),
          {ref:opener,disabled:!paper||!snapshot,title:paper?'当前论文 · '+paper.title:'请先选择论文',className:hasRows?'':'prism-primary'}),
        hasRows?studioAction(prismUi.Columns2,'对照',()=>open({kind:'compare'}),{disabled:selection.length<2}):null,
        hasRows?studioAction(prismUi.FileDown,'预览导出',()=>open({kind:'share'}),{disabled:!selection.length,className:'prism-primary'}):null)),
    message?h('p',{role:'status',className:'studio-mini-notice'},message):null,
    error?h('p',{role:'alert',className:'studio-warning'},error,studioAction(prismUi.RefreshCw,'重新读取',reload,{variant:'ghost'})):null,
    !snapshot&&!error?h('p',{role:'status'},'正在读取项目判断…'):null,
    snapshot?.drafts.length?h('div',{className:'studio-draft-list'},h('strong',null,'继续草稿'),
      snapshot.drafts.map(d=>h('button',{type:'button',key:d.id,onClick:()=>begin(d),variant:'ghost'},
        studioIcon(prismUi.PencilLine),h('span',null,d.title,' · ',(d.judgment||d.question||d.anchor?.quote||'未写完的判断').slice(0,70)),
        studioIcon(prismUi.ChevronRight,15)))):null,
    missing?h('p',{className:'studio-warning'},'部分论文已移出本项目，关联判断仍在本机，重新加入该论文可查看。'):null,
    snapshot&&!hasRows?h('section',{className:'studio-blank-notes'},
      h('div',null,studioIcon(prismUi.ScanSearch,24),h('h4',null,'从已有答复开始'),
        h('p',null,'选一句需要核实的话，把结论和对应原页放在一起。'),
        studioAction(prismUi.ArrowRight,'查看已保存结果',()=>onNavigate('saved'))),
      h('div',null,studioIcon(prismUi.Quote,24),h('h4',null,'从原文开始'),
        h('p',null,paper?'正在读「'+paper.title+'」。可以直接写判断，或先摘录。':'选择一篇论文，记录你的观察。'),
        studioAction(prismUi.BookOpen,paper?'阅读当前论文':'选择论文',()=>onNavigate(paper?'reader':'library')))):null,
    hasRows?h(React.Fragment,null,
      h('div',{className:'studio-note-filters'},
        h('input',{type:'search','aria-label':'查找研究判断',placeholder:'查找研究问题、判断、指标',value:term,
          onChange:e=>{setTerm(e.target.value);setPicked([])}}),
        h('select',{'aria-label':'按论文筛选判断',value:filter,onChange:e=>{setFilter(e.target.value);setPicked([])}},
          h('option',{value:''},'项目全部论文'),papers.map(p=>h('option',{value:p.id,key:p.id},p.title))),
        h('select',{'aria-label':'按判断关系筛选',value:relation,onChange:e=>{setRelation(e.target.value);setPicked([])}},
          h('option',{value:''},'全部关系'),Object.entries(studioCore.RELATIONS).map(([k,v])=>h('option',{value:k,key:k},v))),
        h('label',null,h('input',{type:'checkbox',checked:accepted,onChange:e=>{onlyAccepted(e.target.checked);setPicked([])}}),'仅已采纳')),
      h('div',{className:'studio-index-head'},h('small',{role:'status'},
        (picked.length?'已勾选':'当前范围')+' · '+new Set(selection.map(row=>row.draft.paperId)).size+' 篇 · '+selection.length+' 条 · '+
        selection.filter(r=>r.draft.confirmed).length+' 条已采纳'),
        term||filter||relation||accepted||picked.length?studioAction(prismUi.X,'重置筛选与选择',reset,{variant:'ghost'}):
        h('small',null,'可勾选部分判断对照或导出')),
      !rows.length?h('p',null,'没有符合筛选条件的判断。'):null,
      h('ol',{className:'studio-note-rows'},rows.map(row=>{
        const {draft:d}=row;
        return h('li',{key:d.id,'data-testid':'judgment-row'},
          h('input',{type:'checkbox',checked:picked.includes(d.id),onChange:()=>select(d.id),'aria-label':'选择判断 '+d.judgment.slice(0,54)}),
          h('div',{className:'studio-note-summary'},
            h('div',null,h('span',{className:'studio-tag','data-status':d.confirmed?'accepted':'pending'},d.confirmed?'已采纳':'待核对'),
              h('span',null,studioCore.RELATIONS[d.relation]),h('span',null,'第 '+row.revision+' 版'),h('span',null,d.title)),
            h('small',null,d.question),
            h('button',{type:'button',variant:'ghost',onClick:()=>open({kind:'detail',row})},d.judgment),
            h('small',null,d.evidence.length+' 段依据',studioCore.kindLabel(d)?' · '+studioCore.kindLabel(d):'',d.measure.location?' · '+d.measure.location:'',
              d.evidence.some(e=>!studioCore.studySourceMatches(e,visible(d.paperId)))?' · 来源变更，待核对':'')),
          h('div',{className:'studio-actions'},
            studioAction(prismUi.FileSearch,'判断与出处',()=>open({kind:'detail',row}),{variant:'ghost'}),
            studioAction(prismUi.PencilLine,getDraft(d.id)?'接续修订':'修订',()=>edit(row),{variant:'ghost'})));
      }))):null,
    snapshot&&dialog?.kind==='edit'?h(StudioJudgmentEditor,{key:dialog.draft.id,store,projectId,initial:dialog.draft,
      paper:visible(dialog.draft.paperId),currentPapers,resolve:snapshot.resolve,onDismiss:()=>done(),onSaved:done}):null,
    snapshot&&dialog?.kind==='detail'?h(StudioJudgmentDetail,{store,projectId,resolve:snapshot.resolve,history:snapshot.book.versions.filter(v=>v.draft.id===dialog.row.draft.id),
      row:dialog.row,paper:visible(dialog.row.draft.paperId),currentPapers,onEdit:()=>edit(dialog.row),onDismiss:()=>open(null)}):null,
    snapshot&&dialog?.kind==='compare'?h(StudioStudyComparison,{rows:selection,onDismiss:()=>open(null)}):null,
    snapshot&&dialog?.kind==='share'?h(StudioShare,{store,project,resolve:snapshot.resolve,book:snapshot.book,
      selection,currentPapers,onDismiss:()=>open(null)}):null);
}
