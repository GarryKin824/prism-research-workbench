// A visual aid for the exact local original. Text anchors always come from
// the saved extraction; geometry and a model's page mention cannot create one.
function StudioPageMatches({paper,onPage,initial=''}) {
  const [term,setTerm]=React.useState(initial);
  const deferred=React.useDeferredValue(term);
  const matches=React.useMemo(()=>studioCore.pageIndex(paper.document,deferred),[paper.document,deferred]);
  return h('section',{className:'studio-find-text'},
    h('input',{type:'search','aria-label':'查找正文',placeholder:'查找正文中的词、图号或表号',value:term,
      onChange:e=>setTerm(e.target.value)}),
    h('small',{role:'status'},matches.length?'找到 '+matches.length+' 页':'已提取文字中未找到匹配'),
    h('ol',null,matches.map(row=>h('li',{key:row.page},
      h('button',{type:'button',variant:'ghost',onClick:()=>onPage(row.page)},
        h('strong',null,'第 '+row.page+' 页'),h('span',null,row.preview),
        row.damaged?h('small',{className:'studio-warning'},'有无法识别的字符'):null)))));
}
function StudioPrintedTable({table,onLine,mark}) {
  const rows=table.rows;
  const id=React.useId();
  return h('section',{className:'studio-table-candidate','aria-labelledby':id},
    h('h3',{id},table.title),
    h('div',{className:'studio-table-clip',tabIndex:0,role:'region','aria-label':'按原页位置排列的表格，可横向滚动'},
      h('table',{'data-wide':table.columns.length>6||undefined},h('thead',null,h('tr',null,h('th',{scope:'col'},'行'),
        table.columns.map((column,i)=>h('th',{key:i,scope:'col'},column.text)))),
        h('tbody',null,rows.map((row,r)=>h('tr',{key:r,'data-active':mark===row||undefined},
          h('th',{scope:'row'},h('button',{type:'button',variant:'ghost',onClick:()=>onLine(row),
            'aria-pressed':mark===row,'aria-label':'定位第 '+(r+1)+' 行 '+(row.values?.filter(Boolean)[0]??'列待核')},r+1)),
          row.values?row.values.map((value,i)=>h('td',{key:i},value===null?h('span',{'aria-label':'该列未提取到文字',title:'该列未提取到文字'},'·'):value)):
          h('td',{colSpan:table.columns.length,className:'studio-warning'},'列待核 · '+row.text)))))),
    table.context.length?h('div',{className:'studio-nearby'},h('h4',null,'表下文字 · 含相邻正文'),
      table.context.map((row,i)=>h('button',{key:i,type:'button',variant:'ghost','aria-pressed':mark===row,onClick:()=>onLine(row)},row.text))):null);
}
function studioReadingPage(store,paper) {
  const index=paper.document?.pdfText;
  if (!index) return 0;
  try {
    const raw=localStorage.getItem(store.getStorageKey()+':reading-page:'+paper.document.sha256);
    if (raw!==null&&Number.isSafeInteger(Number(raw))&&Number(raw)>=0&&Number(raw)<=index.pages) return Number(raw);
  }catch{}
  return index.pageSpans[0]?.page??0;
}
function rememberReadingPage(store,paper,page) {
  try{if(paper.document?.pdfText)localStorage.setItem(store.getStorageKey()+':reading-page:'+paper.document.sha256,String(page))}catch{}
}
function StudioOriginal({store,paper,currentPapers,firstPage,onDismiss,onCapture,captureLabel='加入依据',
  direct=null,range=null,position=null,archiveFile=null,claim='',onRemember,initialView='tables',initialQuery='',returnLabel='返回'}) {
  const doc=paper.document;
  const host=React.useRef(null),pane=React.useRef(null),side=React.useRef(null),source=React.useRef(null);
  const [page,setPage]=React.useState(firstPage);
  const [view,setView]=React.useState(initialView);
  const [zoom,setZoom]=React.useState(100);
  const [selected,setSelected]=React.useState(null);
  const [state,setState]=React.useState(null);
  const [message,setMessage]=React.useState('');
  const [retry,setRetry]=React.useState(0);
  const [focusPage,setFocusPage]=React.useState(false);
  const callbacks=React.useRef({});callbacks.current={currentPapers,onRemember};
  const index=doc?.pdfText;
  const span=index?.pageSpans.find(x=>x.page===page);
  const total=index?.pages||1;
  const target=state?.page===page&&state?.hash===doc.sha256?state:null;
  const image=target?.image;
  const findings=React.useMemo(()=>studioCore.tableCandidates(image?.layout),[image]);
  const body=span?doc.text.slice(span.start,span.end):index?'':doc.text;
  React.useLayoutEffect(()=>{
    if(!position||!source.current||page!==firstPage)return;
    const offset=span?.start??0;
    if(position.start<offset||position.end>offset+body.length)return;
    const node=source.current;
    node.focus();node.setSelectionRange(position.start-offset,position.end-offset);
    node.scrollTop=Math.max(0,(position.start-offset)/body.length*node.scrollHeight-node.clientHeight*.3);
  },[position,page,firstPage,view]);
  const changePage=n=>{
    if (!Number.isInteger(n)||n<1||n>total) return;
    setPage(n);setSelected(null);setMessage('');setFocusPage(false);
    if (n!==page) setState(null);
    callbacks.current.onRemember?.(n);
    if (side.current && view!=='search') side.current.scrollTop=0;
    if (pane.current) pane.current.scrollTo(0,0);
  };
  React.useEffect(()=>{
    const operation=new AbortController();
    const active=()=>!operation.signal.aborted;
    (async()=>{
      let reference;
      try {
        reference=readingEvidenceCore.pdfSourceReference(paper);
        if(!reference||!index) throw Error('NO_INDEX');
        const result=await inspectReadingPdf({store,mount:host.current,currentPapers:()=>callbacks.current.currentPapers(),paper,
          reference,isCurrent:active,signal:operation.signal,archiveFile,range:{page,viewPage:true}});
        const eq=(a,b)=>a?.page===b?.page&&a?.start===b?.start&&a?.end===b?.end;
        if (result.pageSpans.length!==index.pageSpans.length||result.pageSpans.some((a,i)=>!eq(a,index.pageSpans[i]))) throw Error('PDF_SOURCE_MISMATCH');
        if(active())setState({page,hash:doc.sha256,image:result.pageImage,name:reference.filename});
      } catch(e) {
        if(active())setState({page,hash:doc.sha256,error:pdfReviewMessages[e.message]
          ??(e.message==='NO_INDEX'?'本篇没有已绑定的原页，可核对保存的文字。':'原件暂时无法读取，请检查文件和本地空间。')});
      }
    })();
    return ()=>operation.abort();
  },[page,retry,store,doc.sha256,paper.id,archiveFile]);
  const selectLine=row=>{
    setSelected(row);setMessage('');
    if (pane.current&&image?.layout) {
      const box=pane.current;
      box.scrollTop=row.y/image.layout.height*box.querySelector('.studio-original-sheet').clientHeight-box.clientHeight*.32;
    }
  };
  const anchor=selected?studioCore.locateLayoutText(doc,span,selected.text):null;
  function capture(position) {
    try {
      if (!position) throw Error('READING_SELECT_TEXT');
      const fresh=callbacks.current.currentPapers().find(p=>p.id===paper.id);
      if(!fresh||fresh.document?.sha256!==doc.sha256) throw Error('READING_SOURCE_CHANGED');
      const draft=readingEvidenceCore.makeReadingDraft(doc,position,globalThis.crypto.randomUUID(),undefined,
        readingEvidenceCore.pdfOriginalAtCapture(paper));
      if(!studioCore.studySourceMatches(draft,fresh))throw Error('READING_SOURCE_CHANGED');
      onCapture(draft);
    } catch(e) {setMessage(readingMessages[e.message]??e.message??'无法摘录这段文字。')}
  }
  function captureSelection(){
    try {
      const field=source.current,start=span?.start??0;
      const selection=readingEvidenceCore.readingTextSelection(body,field.selectionStart,field.selectionEnd);
      capture({start:start+selection.start,end:start+selection.end});
    } catch(e) {setMessage(readingMessages[e.message]??'请先在正文中选择原文。')}
  }
  const directNote=direct?(direct.includes(page)?'在本轮所附页范围内':'不在本轮所附页范围内'):'';
  const switches=[['tables','表格与图注',prismUi.Table2],['text','原文摘录',prismUi.TextCursorInput],['search','查找',prismUi.TextSearch]];
  const showText=()=>{setView('text');setMessage('');if(anchor)requestAnimationFrame(()=>{
    source.current?.focus();source.current?.setSelectionRange(anchor.start-span.start,anchor.end-span.start);
  })};
  return h(StudioDialog,{name:index?'核对 PDF 原页':'核对正文',className:'studio-original',onDismiss,
    footer:h(React.Fragment,null,
      h('div',{className:'studio-original-status'},
        message?h('span',{role:'alert',className:'studio-warning'},message):
          h('span',{role:'status'},target?.name?target.name+' · 已核对原件与正文':target?.error?'仅可核对留存文字':'正在核对原件…'),
        directNote?h('small',null,directNote,range&&!range.kind?'，本轮按文字范围发送':''):null),
      h('div',{className:'studio-actions'},
        studioAction(prismUi.ArrowLeft,returnLabel,onDismiss),
        onCapture&&view!=='search'?studioAction(prismUi.Quote,captureLabel,
          view==='text'?captureSelection:()=>capture(anchor),
          {className:'prism-primary',disabled:view==='text'?!body:!anchor}):null))},
    h('div',{className:'studio-original-tasks'},
      index?h('div',{className:'studio-paginate'},
        studioIconButton(prismUi.ChevronLeft,'上一原页',()=>changePage(page-1),{disabled:page===1}),
        h('select',{'aria-label':'PDF 文件内页序',value:page,onChange:e=>changePage(Number(e.target.value))},
          Array.from({length:total},(_,i)=>h('option',{key:i,value:i+1},'第 '+(i+1)+' / '+total+' 页'))),
        studioIconButton(prismUi.ChevronRight,'下一原页',()=>changePage(page+1),{disabled:page===total})):null,
      image?h('div',{className:'studio-paginate'},
        studioIconButton(prismUi.ZoomOut,'缩小原页',()=>setZoom(zoom-25),{disabled:zoom<=75}),
        h('button',{type:'button',variant:'ghost',onClick:()=>setZoom(100),title:'恢复适合宽度'},zoom+'%'),
        studioIconButton(prismUi.ZoomIn,'放大原页',()=>setZoom(zoom+25),{disabled:zoom>=300}),
        h('button',{type:'button',variant:'ghost','aria-pressed':focusPage,onClick:()=>setFocusPage(!focusPage)},
          focusPage?'恢复对照':'专注原页')):null),
    h('div',{className:'studio-original-main','data-pageonly':focusPage||undefined,'data-single':!index||undefined},
      index?h('div',{className:'studio-scan',tabIndex:0,role:'region','aria-label':'PDF 页图',ref:pane},
        image?h('div',{className:'studio-original-sheet',style:{inlineSize:zoom+'%'}},
          h(ReadingPdfImage,{page:image,onError:()=>{setFocusPage(false);setState({page,hash:doc.sha256,error:'无法显示页图，请重新读取。'})}}),
          selected&&image.layout?h('div',{className:'studio-ruler','aria-hidden':true,style:{
            top:Math.max(0,(selected.y-selected.h*1.1)/image.layout.height*100)+'%',
            height:((selected.last??selected.y)-selected.y+selected.h*1.45)/image.layout.height*100+'%'}}):null):
          target?.error?h('div',{className:'studio-pdf-failed'},h('p',{role:'alert'},target.error),
            studioAction(prismUi.RefreshCw,'重新读取原件',()=>{setState(null);setSelected(null);setRetry(x=>x+1)})):
          h('p',{role:'status'},'正在核对第 '+page+' 页…')):null,
      h('section',{className:'studio-original-side',hidden:focusPage},
        index?h('div',{className:'studio-switch',role:'group','aria-label':'对照内容'},
          switches.map(([id,label,icon])=>studioAction(icon,label,()=>{setView(id);setMessage('');side.current.scrollTop=0},
            {key:id,variant:'ghost','aria-pressed':id===view}))):null,
        h('div',{className:'studio-original-scroll',ref:side},
          claim?h('blockquote',null,claim):null,
          body.includes('\ufffd')?h('p',{className:'studio-warning'},'此页有未识别字符，公式和数字请对照原图。'):null,
          view==='search'&&index?h(StudioPageMatches,{paper,initial:initialQuery,onPage:changePage}):
          view==='text'||!index?h('div',{className:'studio-select-text'},body?h(React.Fragment,null,
            h('small',null,onCapture?'选中下方原文，点击「'+captureLabel+'」。':'下方是已保存的提取文字。'),
            h('textarea',{ref:source,key:page,readOnly:true,value:body,spellCheck:false,'aria-label':'本页原文',rows:16})):
            h('p',null,page>index?.pagesRead?'此页超出已提取范围。':'此页未保留可提取文字。')):null,
          view==='tables'&&index?h(React.Fragment,null,
            findings.tables.length?h('p',{className:'studio-muted'},'按横向位置对齐，点行号核对原图。点号代表未提取到文字，括号含义请查表注。'):null,
            selected?h('div',{className:'studio-selected-line'},h('span',null,anchor?'已定位唯一原文':'文字重复或无法精确匹配，请在原文中选取。'),
              studioAction(prismUi.TextSearch,'看原文',showText,{variant:'ghost'})):null,
            image?.layout?.skipped?h('small',null,'部分竖排、旋转或重叠的文字未参与对齐。'):null,
            findings.tables.map((table,i)=>h(StudioPrintedTable,{key:i,table,onLine:selectLine,mark:selected})),
            findings.captions.length?h('div',{className:'studio-nearby'},h('h4',null,'图题、表题与注释线索'),
              findings.captions.map((row,i)=>h('button',{type:'button',variant:'ghost',key:i,
                'aria-pressed':row===selected,onClick:()=>selectLine(row)},row.text))):null,
            !findings.captions.length&&!findings.tables.length&&target?h('div',{className:'studio-no-table'},
              studioIcon(prismUi.ScanSearch,25),h('p',null,'本页没有可可靠对齐的表格或图注。'),
              studioAction(prismUi.TextCursorInput,'核对提取文字',showText)):null):null))),
    h('div',{ref:host,hidden:true}));
}

// This view is a projection of the saved PDF extraction. It contains no
// synthetic text nodes, so a selection can use its own offsets, even if the
// same sentence occurs elsewhere on a page.
function StudioTypeset({text,first,offset,title,ranges,destination,onCapture,disabled,stale}) {
  const article=React.useRef(null),bar=React.useRef(null);
  const [picked,pick]=React.useState(null);
  const body=React.useMemo(()=>{
    const blocks=studioCore.readingBlocks(text,{firstPage:first,title});
    const marks=studioCore.readingMarks(ranges,offset,offset+text.length);
    const cursor=destination?.start-offset;
    const stop=destination?.end-offset;
    let current=0;
    return blocks.map(({type,start,end})=>{
      const content=[];
      while(current<marks.length&&marks[current].end<=start)current++;
      const points=new Set([start,end]);
      for(let i=current;i<marks.length&&marks[i].start<end;i++){
        points.add(Math.max(start,marks[i].start));points.add(Math.min(end,marks[i].end));
      }
      if(cursor<end&&stop>start){points.add(Math.max(start,cursor));points.add(Math.min(end,stop))}
      const cuts=[...points].sort((a,b)=>a-b);
      let k=current;
      for(let j=0;j<cuts.length-1;j++){
        const position=cuts[j],value=text.slice(position,cuts[j+1]);
        while(k<marks.length&&marks[k].end<=position)k++;
        const hit=cursor<=position&&stop>position;
        // Collapse the visual gap after a line-end hyphen only. Keep the
        // hyphen and newline as separate, selectable source characters.
        const parts=type==='values'||type==='exact'?null:value.split(/(?<=[a-zA-Z]-)(\r?\n)(?=[a-z])/u);
        const display=parts?.length>1?parts.map((piece,i)=>i%2?h('span',{key:i,className:'studio-break'},piece):piece):value;
        content.push(hit||marks[k]?.start<=position?h('mark',{key:position,'data-located':hit||undefined,
          tabIndex:hit&&position===Math.max(0,cursor)?-1:undefined},display):h(React.Fragment,{key:position},display));
      }
      const tag=type==='section'||type==='title'?'h3':type==='space'?'div':'p';
      return h(tag,{key:start,'data-kind':type},...content);
    });
  },[text,first,offset,title,ranges,destination]);
  React.useLayoutEffect(()=>{
    if(!destination)return;
    const anchor=article.current.querySelector('mark[data-located]');
    if(anchor){
      anchor.focus({preventScroll:true});
      anchor.scrollIntoView({block:'center',inline:'nearest'});
    }
  },[destination,offset]);
  React.useEffect(()=>{
    const root=article.current,doc=root.ownerDocument;
    let frame=0;
    function sync(){
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(!root.isConnected||bar.current?.contains(doc.activeElement))return;
        const selection=studioCore.pdfReadingSelection(root,text,doc.getSelection(),offset);
        pick(previous=>selection?.start===previous?.start&&selection?.end===previous?.end?previous:selection);
      });
    }
    doc.addEventListener('selectionchange',sync);
    return ()=>{cancelAnimationFrame(frame);doc.removeEventListener('selectionchange',sync)};
  },[offset,text]);
  const length=picked?picked.end-picked.start:0;
  const long=length>readingEvidenceCore.READING_QUOTE_LIMIT;
  return h('div',{className:'studio-typeset','data-testid':'reading-formatted'},
    h('article',{ref:article,'aria-label':'排版正文','data-testid':'research-content-rendered'},body),
    picked?h('div',{className:'studio-picked',ref:bar},
      h('div',{role:'status'},
        h('span',null,long?'请缩小到 6,000 字以内':disabled?'请先处理当前摘录草稿':'选中 '+length.toLocaleString()+' 字符'),
        long||disabled?null:studioAction(prismUi.Highlighter,stale?'用选区重核':'摘录到草稿',()=>{
          if(!onCapture(picked))return;
          pick(null);article.current?.ownerDocument.getSelection()?.removeAllRanges();
        },{className:'prism-primary',onMouseDown:e=>e.preventDefault(),'data-testid':'typeset-capture'}))):null);
}
function StudioReadingOptions({sections,page,preferences,onPreferences,select,onDismiss}) {
  return h(StudioDialog,{name:'章节与阅读设置',onDismiss,className:'studio-reading-options'},
    h('div',{className:'studio-reading-choices'},h('label',null,'正文字号',
      h('select',{value:preferences.size,onChange:e=>onPreferences({...preferences,size:e.target.value})},
        h('option',{value:'regular'},'标准'),h('option',{value:'large'},'加大'),h('option',{value:'extra'},'大号'))),
      h('label',null,'正文字体',h('select',{value:preferences.font,onChange:e=>onPreferences({...preferences,font:e.target.value})},
        h('option',{value:'sans'},'无衬线'),h('option',{value:'serif'},'衬线'))),
      h('label',{className:'studio-show-mark'},h('input',{type:'checkbox',checked:preferences.mark,
        onChange:e=>onPreferences({...preferences,mark:e.target.checked})}),'标出已保存摘录')),
    h('p',{className:'prism-muted'},sections.length?'从提取正文识别的章节线索，按 PDF 文件内页排序。':'未识别到章节标题，可以按页码或关键词查找。'),
    sections.length?h('ol',{className:'studio-reader-outline'},sections.map(s=>h('li',{key:s.start},
      h('button',{type:'button',variant:'ghost','data-here':s.page===page,onClick:()=>select(s)},
        h('span',null,s.text),h('small',null,'第 '+s.page+' 页'))))):null);
}
function studioReadingPreference(store) {
  let value;
  try{value=JSON.parse(localStorage.getItem(store.getStorageKey()+':reading-preference'))}catch{}
  return {font:value?.font==='serif'?'serif':'sans',size:['large','extra'].includes(value?.size)?value.size:'regular',mark:value?.mark!==false};
}
