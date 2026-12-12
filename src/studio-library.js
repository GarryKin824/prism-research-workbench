// Library home. A selected file is only read after a user offers it for local extraction.
const studioPublicPaper = Object.freeze({
  name:'riparian-thinning.pdf',
  sha256:'70476bc876edbaf72b140abff3ec7578000986ddc352dfb06f18ae05504e6b95',
  title:'河岸疏伐与溪流水温变化',
  article:'https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0246822',
  correction:'https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0314295',
});
function studioExternalLink(url,text) {
  return h('a',{href:url,target:'_blank',rel:'noopener noreferrer',referrerPolicy:'no-referrer',className:'studio-external'},
    text,studioIcon(prismUi.ArrowUpRight,14));
}
function StudioLibraryHeading({ready,count,project,create,tool,setTool,staged,blocked,canCreate,hasShared,position,paper,move}) {
  const resume=position?.projectId===(project?.id||'')&&position.paperId===paper?.id&&({
    planning:'继续规划',reader:'继续阅读',reading:'返回摘录',notebook:'继续写作',execution:'继续研究',argument:'继续论证',saved:'查看上次结果',
  })[position.view];
  return h('header',{className:'prism-view-heading studio-library-title'},
    h('div',null,h('h2',{id:'prism-import-heading',tabIndex:-1,className:'prism-stage-heading','data-prism-stage-heading':''},
      '论文库',ready&&count?h('span',{className:'studio-count'},count+' 篇'):null),
    h('p',{className:'prism-muted'},!ready?'正在核对项目论文…':count?
      (project?'当前项目的论文与阅读进度':'选择论文开始阅读，或加入项目继续研究。'):
      project&&hasShared?'从共享论文库加入已有论文，或直接导入新资料。':'导入论文，阅读原文，整理可回查的研究判断。')),
    h('div',{className:'prism-actions'},
      resume?studioAction(prismUi.History,resume,()=>move(position.view),{disabled:blocked,variant:'ghost'}):null,
      project?studioAction(prismUi.Settings2,'项目设置',()=>{if(move('settings'))requestAnimationFrame(()=>{
        const el=document.querySelector('[data-testid=studio-project-settings]');if(el){el.open=true;el.querySelector('summary')?.focus()}
      })},{disabled:blocked||staged}):
      studioAction(prismUi.FolderPlus,'新建项目',create,{disabled:blocked||staged||!canCreate}),
      count||hasShared&&project?studioAction(tool==='none'?prismUi.Plus:prismUi.X,tool==='none'?'导入论文':'收起导入',
        ()=>setTool(tool==='none'?'pdf':'none'),{className:tool==='none'?'prism-primary':'',disabled:blocked||staged,
          'aria-expanded':tool!=='none','aria-controls':'studio-import'}):null));
}
function StudioImportSources({tool,setTool,disabled,chooseFile,openArchive}) {
  const choices=[
    ['pdf',prismUi.FileUp,'PDF 论文','提取正文并保留原件'],
    ['text',prismUi.FileType2,'正文文件','TXT / Markdown'],
    ['bibliography',prismUi.BookMarked,'文献目录','RIS / BibTeX 书目'],
    ...(studioReaderMode?[
      ['archive',prismUi.FileArchive,'项目备份','只读查阅已存记录'],
    ]:[
      ['zotero',prismUi.Library,'Zotero','读取本机文献库'],
      ['search',prismUi.Globe2,'在线检索','按关键词查书目'],
    ]),
  ];
  return h('div',{className:'studio-source-list','aria-label':'论文导入方式',role:'group'},
    choices.filter(([id])=>id!=='pdf'||tool!=='pdf').map(([id,Icon,label,detail])=>{
      const caption=h('span',null,h('strong',null,label),h('small',null,detail));
      const mark=h('span',{className:'studio-source-mark','data-source':id},studioIcon(Icon,19));
      if(id==='archive')return h('button',{type:'button',key:id,variant:'ghost',disabled,
        className:'studio-source',onClick:openArchive},mark,caption);
      if(id==='text')return h('label',{className:'prism-file studio-source',key:id,'data-disabled':disabled,title:'UTF-8 正文，最大 512 KiB'},
        mark,caption,h('input',{type:'file','aria-label':'导入正文（TXT / Markdown）',accept:'.txt,.md,text/plain,text/markdown',onChange:event=>{
          if(!event.target.files?.length)return;setTool('text');chooseFile(event);
        },disabled}));
      return h('button',{type:'button',key:id,variant:'ghost',disabled,'aria-pressed':tool===id,'aria-controls':'prism-intake-'+id,
        className:'studio-source',onClick:()=>setTool(tool===id?'pdf':id)},mark,caption);
    }));
}
// Decorative landscape keyed to the topic of the bundled paper. No research data are encoded.
function StudioSampleLandscape() {
  const pine=(x,y,scale,i)=>h('g',{key:i,transform:'translate('+x+' '+y+') scale('+scale+')'},
    h('path',{d:'M0 0-10 23-5 21-15 38-8 36-19 55 19 55 8 36 15 38 5 21 10 23Z'}),
    h('path',{d:'M-1 52h2v11h-2z'}));
  return h('svg',{viewBox:'0 0 440 135',fill:'none','aria-hidden':true,focusable:false,className:'studio-landscape',preserveAspectRatio:'xMidYMid slice'},
    h('rect',{width:440,height:135,fill:'#e9f1e9'}),
    h('circle',{cx:298,cy:43,r:23,fill:'#edb986'}),
    h('path',{fill:'#c6d8d1',d:'M0 26 48 6 123 44 170 23 241 70 330 35 394 64 440 41V135H0Z'}),
    h('path',{fill:'#92bcb6',d:'M0 30Q57 24 160 67T345 63L440 21V135H0Z'}),
    h('path',{fill:'#699b90',d:'M0 37 40 50 104 47 200 82 285 73 343 74 440 31V135H0Z'}),
    h('g',{fill:'#548578'},...[0,11,17,24,39,51,61,83,90,98,110,120,139,149,165,178,189,194,207,219,237,254,264,278,286,294,324,335,341,358,364,393,395,413,418,425,435].map((x,i)=>{
      const sc=.2+.28*(Math.sin((x+15)*2)+1);return pine(x,88-Math.abs(x-240)*.11-53*sc,sc,i);
    })),
    h('path',{fill:'#376c63',d:'M0 55 Q21 40 123 68 T253 84 Q289 73 379 63 L440 48V135H0Z'}),
    h('path',{fill:'#b1d4d0',d:'M234 82C163 89 160 92 239 96S347 104 278 112 156 124 186 135H376C256 126 369 117 334 104S136 99 247 82Z'}),
    h('path',{stroke:'#f6f6e7',strokeWidth:1.8,d:'M232 83C168 93 182 93 242 95S381 102 278 117 M302 105Q321 111 245 116 M201 124Q176 128 197 135 M323 105l-34-4-20-1'}),
    h('path',{fill:'#204f49',d:'M0 91Q77 65 194 105C251 123 72 99 131 135H0ZM440 67C420 90 323 97 370 112L440 135Z'}),
    h('g',{fill:'#204f49'},...[[-5,13,1.45],[26,8,1.4],[55,32,1.12],[76,28,1.2],[118,55,.72],[97,44,.96],[135,52,.9],[156,73,.55],[339,52,.74],[367,30,1.12],[391,31,.95],[405,4,1.6],[436,21,1.5]].map((p,i)=>pine(...p,i))),
    h('path',{stroke:'#1c4d49',strokeWidth:1.8,d:'M225 25q7 0 11 5 3-7 11-9 M249 35q6-1 9 3 4-6 9-6'}));
}
function StudioPdfStart({reference,disabled,onFiles,onSample}) {
  const [drop,setDrop]=React.useState(false);
  const article=reference?.sha256===studioPublicPaper.sha256;
  const input=React.useRef(null);
  return h('div',{className:'studio-pdf-start'},
    h('section',{className:'studio-drop','data-drag':drop,'data-disabled':disabled,'aria-label':'导入本机 PDF',
      onDragOver:e=>{e.preventDefault();e.dataTransfer.dropEffect=disabled?'none':'copy';if(!disabled)setDrop(true)},
      onDragLeave:e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrop(false)},
      onDrop:e=>{e.preventDefault();setDrop(false);if(!disabled)onFiles(e.dataTransfer.files)}},
      h('div',{className:'studio-paper-stack','aria-hidden':true},
        h('div',{className:'studio-sheet'},h('b',null,'PDF'),h('i'),h('i'),h('i')),h('span',null,studioIcon(prismUi.ArrowUp,18))),
      h('h3',null,drop?'松开以选择文件':'拖入一篇 PDF 论文'),
      h('p',null,'在本机提取正文，可保留原页和摘录位置。'),
      studioAction(prismUi.Upload,'选择 PDF',()=>input.current?.click(),{disabled,className:'prism-primary','data-testid':'studio-pdf-select'}),
      h('input',{ref:input,type:'file',accept:'.pdf,application/pdf','aria-label':'选择 PDF 提取文字',hidden:true,
        onChange:e=>{const files=[...e.target.files];e.target.value='';if(files.length)onFiles(files)},disabled}),
      h('small',null,'每次 1 份 · 最大 32 MiB · 最多 300 页')),
    article?h('aside',{className:'studio-sample','aria-label':'公开论文示例'},
      h(StudioSampleLandscape),
      h('div',null,h('div',{className:'studio-folio-meta'},h('span',null,'公开示例'),h('span',null,'PLOS ONE · 2021 · 25 页')),
        h('h3',null,studioPublicPaper.title),h('p',null,'河岸疏伐后，两个流域的水温反应相同吗？哪些季节有足够的对照数据？'),
        h('div',{className:'studio-folio-action'},
          studioAction(prismUi.BookOpen,'试读示例',onSample,{disabled,'data-testid':'studio-sample'}),
          studioExternalLink(studioPublicPaper.correction,'表注更正')))):
    h('aside',{className:'studio-sample studio-alternate'},
      h('h3',null,reference?'已配置的本机论文':'从一篇论文开始'),
      reference?h(React.Fragment,null,h('p',null,reference.name),studioAction(prismUi.BookOpen,'选用本机论文',onSample,{disabled})):
      h('ol',{className:'studio-guide-list'},
        h('li',null,'打开有文字层的 PDF，核对提取结果。'),
        h('li',null,'新建项目，把论文加入研究计划。'),
        h('li',null,'围绕问题选择原页，核对答复再写作。'))));
}
function StudioPdfQueue({queue,confirm,busy,cancel,progress,disabled}) {
  const target=React.useRef(null);
  React.useEffect(()=>{target.current?.focus()},[queue]);
  return h('section',{className:'studio-pdf-queue'},
    h('div',{className:'studio-source-mark','data-source':'pdf'},studioIcon(prismUi.FileText,23)),
    h('div',null,h('h3',{tabIndex:-1,ref:target},queue.name),
      h('p',null,queue.sample?'Roon 等 · PLOS ONE · 2021 · PDF 原版。表 2、3 的脚注另有更正。':
        '只提取可信文件。文字留在本机，扫描页不做识别。'),
      queue.sample?h('div',{className:'prism-actions'},studioExternalLink(studioPublicPaper.article,'论文与许可'),studioExternalLink(studioPublicPaper.correction,'查看更正')):null,
      busy?h('progress',{'aria-label':'PDF 文字提取进度',max:progress?.pages,value:progress?.page}):null),
    h('div',{className:'prism-actions'},
      studioAction(prismUi.ScanText,busy?'提取中…':'信任并提取正文',confirm,{className:'prism-primary',disabled:busy||disabled}),
      studioAction(null,'取消',cancel,{variant:'ghost'})));
}
function GuidedLibraryTask({desk,citation,active,onJump,paper,project,persistence,ready,blocked,canOpen,canPlan,planReady,onRead,onNavigate,onNew}) {
  if(!ready||blocked)return h('p',{role:'status'},blocked?'基础档案需要核对。请保留原始资料并检查存储状态。':'正在核对项目关系…');
  if(!paper)return null;
  const doc=paper.document,pdf=doc?.pdfText,sample=readingEvidenceCore.pdfOriginalAtCapture(paper)?.sha256===studioPublicPaper.sha256;
  return h('section',{className:'studio-paper-summary','aria-label':'所选论文','data-testid':'workspace-current-task'},
    h('h3',null,studioIcon(prismUi.FileText,18),'当前论文'),
    h('h4',null,paper.title),
    h('div',{className:'studio-paper-status'},
      pdf?h('span',null,'PDF · '+pdf.pages+' 页'):h('span',null,doc?'正文文件':'仅有书目'),
      doc?h('span',null,doc.text.length.toLocaleString()+' 字符'):null,
      pdf?.truncated?h('span',{role:'alert'},'正文不完整'):null,
      persistence.saved?h('span',null,'已保存'):h('span',{role:'alert'},'保存待核对')),
    sample?h('div',{className:'studio-paper-links'},studioExternalLink(studioPublicPaper.article,'Roon 等 · 2021'),
      studioExternalLink(studioPublicPaper.correction,'表 2、3 更正')):null,
    h('div',{className:'prism-actions'},
      studioAction(prismUi.BookOpen,'阅读论文',onRead,{disabled:!canOpen,className:'prism-primary','data-testid':'open-paper-reader'}),
      !project?studioAction(prismUi.FolderPlus,'用这篇建项目',onNew,{disabled:!canPlan}):
      studioAction(planReady?prismUi.CirclePlay:prismUi.ClipboardList,planReady?'继续研究':'规划研究',
        ()=>onNavigate(planReady?'execution':'planning'),{disabled:!canPlan}),
      studioAction(prismUi.BookMarked,'核对书目',citation,{disabled:!canOpen,variant:'ghost','aria-haspopup':'dialog'})),
    project?.id?h(StudioResume,{desk,active,paper,project,onJump,blocked:blocked||!canOpen}):null);
}

function StudioStudyExamples({onUse,disabled}) {
  const icons=[prismUi.Table2,prismUi.Microscope,prismUi.BookCopy,prismUi.Workflow,prismUi.Network];
  const plans=studioCore.STUDY_TEMPLATES.plans;
  return h('aside',{className:'studio-start-examples','aria-label':'研究目标示例'},
    h('h3',null,studioIcon(prismUi.Lightbulb,18),'从一个问题开始'),
    h('p',null,'选一条作起点，替换成你的研究对象。已有文字会保留。'),
    h('ul',null,plans.map(({name,example},i)=>h('li',{key:name},h('button',{type:'button',variant:'ghost',
      title:'在目标末尾加入示例',disabled,onClick:()=>onUse(example)},studioIcon(icons[i],17),
      h('span',null,h('strong',null,name),h('small',null,example)))))));
}

// Keep paper identity stable even when a local bibliography revision is in use.
function StudioPaperRow({paper,result,revision,desk}) {
  const pdf=paper.document?.pdfText;
  const saved=revision&&!revision.changed?revision:null;
  const authors=(saved?.authors??paper.metadata?.authors??[]).filter(v=>typeof v==='string');
  const revised=saved?.title!==result.title?saved?.title:'';
  const year=saved?.year??paper.metadata?.year;
  const source=readingEvidenceCore.pdfOriginalAtCapture(paper);
  const example=source?.sha256===studioPublicPaper.sha256;
  const label=[authors.length?authors[0]+(authors.length>1?' 等':''):example&&!saved?'Roon 等':'',
    year||(example&&!saved?'2021':''),pdf?pdf.pages+' 页':result.hasSavedText?'文本':'仅书目',
    revision?.changed?'书目待复核':saved?'书目第 '+saved.version+' 版':''].filter(Boolean).join(' · ');
  const next=desk?.rows&&studioCore.nextDeskItem(desk.rows,paper.id);
  return h(React.Fragment,null,
    h('span',{className:'studio-paper-mark','aria-hidden':true,'data-file':pdf?'pdf':result.hasSavedText?'text':'bib'},
      studioIcon(result.hasSavedText?prismUi.FileText:prismUi.BookMarked,18),
      h('b',null,pdf?'PDF':result.hasSavedText?'TXT':'BIB')),
    h('span',{className:'studio-paper-data'},
      h('strong',null,result.title),
      revised?h('span',{title:revised},revised):null,
      h('small',null,label,next?h('span',{className:'studio-paper-event','data-state':next.kind},next.label):null)));
}
