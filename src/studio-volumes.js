async function studioReadOriginalList(store) {
  const vault=createPdfOriginalVaultController({namespace:store.getStorageKey(),timeoutMs:20000});
  try {
    const inventory=await vault.snapshotOriginals({metadataOnly:true});
    if(inventory.code==='VAULT_ABSENT')return {records:[],totalBytes:0};
    if(!inventory.ok)throw Error(inventory.code);
    return inventory;
  }finally{vault.close()}
}
const studioFileSize=bytes=>(bytes/1048576).toLocaleString('zh-CN',{maximumFractionDigits:2})+' MiB';

function StudioIntakeSpace({store,hash,size}) {
  const [notice,show]=React.useState(null);
  React.useEffect(()=>{
    let current=true;
    studioReadOriginalList(store).then(inventory=>{
      if(!current)return;
      const split=store.workspaceRecovery?.getSnapshot().splitOriginals;
      show(studioCore.intakeSpace({inventory,hash,size,split}));
    }).catch(()=>{if(current)show({condition:'unknown'})});
    return ()=>{current=false};
  },[store,hash,size]);
  if(!notice)return null;
  const {condition,duplicate,files,bytes,maxBytes}=notice;
  const text=condition==='unknown'?'未读到原件库容量，请另存原文件。':duplicate?'原件库已有相同指纹，本次不额外占用原件空间。':
    condition==='vault'?'这份 PDF 将超出原件库上限。请另存原件。只导入正文会影响日后原页核对。':
    condition==='bundle'?'这份原件可以保存，但旧版本机副本装不下。请分卷另存或升级宿主插件。':
    '保存后原件库共 '+files+' 份，约 '+studioFileSize(bytes)+' / '+studioFileSize(maxBytes)+(condition==='near'?'。接近上限，可在「备份与恢复」按项目另存原件。':'。');
  return h('p',{role:'status',className:condition==='ok'?'prism-muted':'studio-warning'},text);
}

function StudioOriginalVolumes({store,papers,project,onDismiss}) {
  const [list,setList]=React.useState(null),[all,setAll]=React.useState(false);
  const [problem,warn]=React.useState(''),[active,busy]=React.useState(0);
  const [downloads,mark]=React.useState({});
  const current=React.useRef(true),running=React.useRef(false);
  React.useEffect(()=>{
    current.current=true;
    (async()=>{
      try {const data=await studioReadOriginalList(store);if(current.current)setList(data.records)}
      catch{if(current.current)warn('无法读取原件库。请先检查本浏览器中的原件。')}
    })();
    return ()=>{current.current=false};
  },[store]);
  const sources=[];
  for(const p of papers){
    try{
      const ref=readingEvidenceCore.pdfSourceReference(p);
      if(ref)sources.push({hash:ref.pdfSha256,size:ref.byteLength,title:p.title});
      else if(p.document?.pdfText)sources.push({title:p.title});
    }catch{sources.push({title:p.title})}
  }
  const plan=list&&studioCore.volumePlan(list,sources,all);
  const complete=plan?.parts.length>0&&plan.parts.every(part=>downloads[part.number]);
  async function save(part) {
    if(running.current)return;
    running.current=true;busy(part.number);warn('');
    const namespace=store.getStorageKey(),vault=createPdfOriginalVaultController({namespace,timeoutMs:30000});
    const isCurrent=()=>current.current&&store.getStorageKey()===namespace;
    try {
      const records=[];
      for (const file of part.files) {
        const row=await vault.exportOriginal(file.id,{allowCreate:false,isCurrent});
        if(!row.ok||row.size!==file.size||row.name!==file.name||file.id!==row.sha256)throw Error('ORIGINAL_CHANGED');
        records.push({...file,blob:row.blob});
      }
      const packet=await pdfOriginalBundleCore.createPdfOriginalBundle({namespace,records,totalBytes:part.totalBytes},{isCurrent});
      if(!packet.ok)throw Error(packet.code);
      const data=new TextEncoder().encode(packet.text);
      const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
      if(!isCurrent())return;
      const filename='PRISM-originals-'+String(part.number).padStart(2,'0')+'-'+sha256.slice(0,10)+'.json';
      downloadReadingData(data,filename);
      mark(old=>({...old,[part.number]:{filename,sha256,bytes:data.length}}));
    }catch{if(isCurrent())warn('第 '+part.number+' 卷无法核验，请保留原文件并重新打开原件库。')}
    finally{running.current=false;vault.close();if(current.current)busy(0)}
  }
  return h(StudioDialog,{name:'PDF 原件分卷',onDismiss,
    footer:h(React.Fragment,null,h('small',{role:'status'},complete?'请在浏览器确认各卷下载完成。':'每卷原件合计最多 40 MiB'),
      studioAction(prismUi.Download,'下载校验清单',()=>downloadReadingData(studioCore.originalVolumeIndex(plan,downloads),'PRISM-original-index.json'),
        {disabled:!complete||!!active,className:'prism-primary'}))},
    h('label',null,'选取原件',h('select',{disabled:!!active,value:all?'all':'scope',
      onChange:e=>{mark({});setAll(e.target.value==='all');warn('')}},
      h('option',{value:'scope'},project?.id?'当前项目 · '+project.title:'共享论文库 · 当前论文范围'),
      h('option',{value:'all'},'整个原件库，含其他项目和旧版文件'))),
    h('p',{className:'prism-muted'},'只包含 PDF 和文件名。下载各卷后另存校验清单，项目记录和草稿需另行备份。'),
    problem?h('p',{role:'alert'},problem):null,
    plan?h(React.Fragment,null,
      h('p',{role:'status'},plan.total+' 份原件 · '+studioFileSize(plan.bytes)+' · '+plan.parts.length+' 卷'),
      plan.missing.length?h('details',null,h('summary',{className:'studio-warning'},plan.missing.length+' 篇缺少匹配原件，未包含'),
        h('ul',null,plan.missing.map((row,i)=>h('li',{key:i},row.title)))):null,
      plan.parts.map(part=>h('section',{key:part.number,className:'studio-volume-row'},
        h('details',null,h('summary',null,'第 '+part.number+' 卷 · '+part.files.length+' 份 · '+studioFileSize(part.totalBytes)),
          h('ul',null,part.files.map(row=>h('li',{key:row.id},row.name,' · ',row.id.slice(0,10))))),
        studioAction(prismUi.Download,active===part.number?'正在核对':downloads[part.number]?'再次下载第 '+part.number+' 卷':'下载第 '+part.number+' 卷',()=>save(part),{disabled:!!active}))),
      h('small',null,'可在「高级工具与档案 → 归档与备份 → PDF 原件包」逐卷核验、提取原文件。')):
      !problem?h('p',{role:'status'},'正在核对原件清单…'):null);
}
