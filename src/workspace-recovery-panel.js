function StudioRecoveryCapacity({ capacity }) {
  if (!capacity) return null;
  const size = n => (n / 1048576).toLocaleString('zh-CN',{maximumFractionDigits:2})+' MiB';
  const {textBytes,pdfBytes,count,maxText,maxFiles,maxTotal} = capacity;
  const items = [['正文、记录和草稿',textBytes,maxText],['PDF 原件',pdfBytes,maxTotal],['原件份数',count,maxFiles]];
  const over = items.some(([,n,limit])=>n>limit);
  const close = items.some(([,n,limit])=>n>=limit*.85);
  return h('section',{className:'studio-capacity','aria-label':'本机副本容量'},
    h('h3',null,'当前浏览器的资料'),
    items.map(([label,n,limit],i)=>h('label',{key:label,'data-near':n>=limit*.85},
      h('span',null,label),h('span',null,i<2?size(n)+' / '+size(limit):n+' / '+limit+' 份'),
      h('meter',{min:0,max:limit,value:Math.min(n,limit),high:limit*.85,low:0,optimum:0,'aria-label':label}))),
    close?h('p',{className:'studio-warning',role:'status'},over?'已超过当前副本上限。请先另存资料，上一份本机副本保留。':
      '快到本机副本上限了。添加论文前，建议另存项目档案和原件。'):null,
    h('small',null,capacity.split?'同一原件只保存一份。迁移时请复制完整备份目录，保留 originals 子目录。':'旧宿主使用合并副本。升级宿主插件后可分开保存原件。'));
}

function WorkspaceRecovery({ recovery, store, onRestore, canSave, dialog=false, visible=false, onDismiss }) {
  const state = React.useSyncExternalStore(recovery.subscribe, recovery.getSnapshot, recovery.getSnapshot);
  React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [confirm, setConfirm] = React.useState(false);
  const [version, setVersion] = React.useState('current');
  const busy = ['checking', 'saving', 'restoring'].includes(state.phase);
  React.useEffect(() => {
    void recovery.inspect();
    const save = () => { if (canSave()) void recovery.save(); };
    const timer = setInterval(save, 8000);
    const visibility = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', visibility);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', visibility); };
  }, [recovery, canSave]);
  React.useEffect(()=>{
    setConfirm(false);
    if (visible) void recovery.refreshCapacity();
  },[recovery,visible]);
  if (dialog && !visible) return null;
  const status = state.phase === 'checking' ? '正在检查本机副本'
    : state.phase === 'saving' ? '正在保存本机副本'
    : state.phase === 'restoring' ? '正在核验恢复'
    : state.phase === 'error' ? '本机副本未更新'
    : state.empty && (state.current||state.previous) ? '找到可恢复的本机副本'
    : state.paused ? '本机副本已暂停'
    : state.paired && state.current ? (state.current.summary?.version === 1 ? '旧版副本已保存 · ' : '本机副本已保存 · ') + new Date(state.current.savedAt).toLocaleString()
    : '本机副本未启用';
  const snapshots = [state.current, state.previous, ...(state.legacy ?? [])].filter(Boolean);
  const available = snapshots.filter(row=>!row.unavailable);
  const snapshot = available.find(row => row.fingerprint === version) ?? available[0];
  const coverage = info => !info ? null : info.version === 1
    ? 'exp.3 副本含正文、项目、流程与请求记录。PDF 原件、阅读摘录、论证和编辑草稿未包含。'
    : '含正文、项目、流程与请求记录 · PDF 原件 ' + info.originals + ' 份 · 阅读摘录 ' + info.excerpts + ' 条 · 论证 ' + info.arguments
       + ' 个版本' + (info.version>=3?' · 研究判断 '+info.judgments+' 个版本':'') + ' · 编辑草稿 ' + info.drafts + ' 份。' + (info.missingOriginals ? '当前正文引用的原件有 ' + info.missingOriginals + ' 份不在原件库，请用匹配的原 PDF 补存。' : '');
  const content = h('div', { className: 'prism-recovery-content' },
      dialog?h('h3',{role:'status'},status,state.progress?' · PDF '+state.progress.current+' / '+state.progress.total:''):null,
      state.phase === 'error' ? h('p', {role:'alert', className:'studio-warning'}, ({
        RECOVERY_OWNER_REQUIRED: '需要本机工作台所有者授权。请从原安装目录重新打开，保留当前浏览器中的内容。',
        RECOVERY_DAMAGED: '有一份清单无法核验，已停止写入。保留整个备份目录，在空档案选择可用的版本。',
        RECOVERY_INVENTORY: '原件清单不匹配。请在 PDF 原件库核对文件并刷新状态。',
        RECOVERY_INVENTORY_EXPIRED: '原件核对已中断。请重新保存，宿主会跳过已有原件。',
        RECOVERY_VOLUME_LIMIT: '本机原件已达容量上限。请先分卷另存论文原件。',
        RECOVERY_CONFLICT: '本机已有不同版本。请在原浏览器档案继续使用，或在空档案恢复。本次未覆盖。',
        RECOVERY_OLD_CLIENT: '这个标签使用旧版工作台。请重新打开新版；统一副本仍保留。',
        RECOVERY_DESTINATION_OCCUPIED: '当前浏览器已有 PRISM 资料，未恢复。请在空档案操作。',
        RECOVERY_LOCK_UNAVAILABLE: '此浏览器不能安全写入本机副本。请使用项目便携备份。',
        RECOVERY_PDF_LIMIT: '原件超过统一副本的 40 MiB 总量。先从原件库逐份下载到独立目录，并保留项目便携备份。本次副本未更新。',
        RECOVERY_TEXT_SIZE: '正文、账本和草稿超过 12 MiB。本次副本未更新，请先分开导出项目资料。',
        RECOVERY_SIZE: '整份副本超过 70 MiB。本次副本未更新，请另存原件和项目资料。',
        RECOVERY_DISK_FULL: '宿主磁盘空间不足。本次副本未更新。释放磁盘空间后重新保存，原资料保留。',
        RECOVERY_PDF_READ: '有 PDF 字节未能核验或读取。原副本仍在，请到 PDF 原件库核对后重试。',
        RECOVERY_DRAFT_NOT_STORED: '有草稿只在本页内存，本次副本未更新。请先下载或复制这些草稿，再释放浏览器存储空间。',
        RECOVERY_DRAFT_CONFLICT: '当前标签草稿与浏览器存档不同。请先分别保留原文并核对，本次副本未更新。',
        RECOVERY_CHANGED: '保存前后有新编辑。最新内容仍在浏览器中，请重新保存。',
        RECOVERY_ROLLBACK_UNCONFIRMED: '恢复结果待核对。请保留宿主副本，在另一个空白浏览器档案重试。',
        QuotaExceededError: '浏览器剩余空间不足。本次操作未完成，请先保留宿主副本并使用空白档案或释放空间。',
      }[state.error] ?? '本机副本操作未完成。请保留此页和便携备份，检查宿主后再试。')) : null,
      state.current?.unavailable?h('p',{role:'alert'},'最近副本有原件缺失或损坏。保留现有文件，改用完整的旧副本。'):
        state.current&&!state.empty?h('p',{className:'prism-muted'},(state.paired&&state.phase==='ready'&&!state.paused?'':'宿主最近副本 · '+new Date(state.current.savedAt).toLocaleString()+'。')+coverage(state.current.summary)):null,
      state.measureFailed?h('p',{role:'status'},'当前容量读取失败，请检查原件库和浏览器存储。'):
        !state.empty?h(StudioRecoveryCapacity,{capacity:state.capacity}):null,
      state.occupiedMaterials?h('p',{role:'status'},'这个浏览器已存有原件或摘录。整份恢复只在空档案中开放，请使用另一个空白档案。'):null,
      h('p', { className: 'prism-muted' }, state.empty&&available.length?
        '仅可恢复到空档案。恢复后不自动发送请求，需另行启用备份。':
        '定期备份本机已保存的编辑内容。包括摘录、论证、判断、研究问题、步骤、输出要求与答复草稿。账号和临时预览除外。'),
      state.empty && available.length
        ? h('div', { className: 'prism-recovery-actions' },
          h('label', null, '恢复版本 ', h('select', { value: snapshot?.fingerprint, disabled: busy, onChange: event => { setConfirm(false); setVersion(event.target.value); } },
            available.map(row => h('option', { key: row.fingerprint, value: row.fingerprint }, (row===state.current?'最近副本':row===state.previous?'上一份副本':'旧版备份')+' · '+new Date(row.savedAt).toLocaleString())))),
          h('button', { type: 'button', className:'prism-primary', disabled: busy || !snapshot, onClick: () => {
            if (confirm !== snapshot.fingerprint) return setConfirm(snapshot.fingerprint);
            setConfirm(false);
            void recovery.restore(snapshot.fingerprint).then(ok => { if (ok) onRestore(); });
          } }, confirm===snapshot?.fingerprint ? '确认恢复到本浏览器' : '核对并恢复'),
          confirm ? h('button', { type: 'button', onClick: () => setConfirm(false) }, '取消') : null,
          confirm ? h('span', null, '副本时间 ' + new Date(snapshot.savedAt).toLocaleString() + '。'+coverage(snapshot.summary)+' 待查回请求仍需核查。') : null)
        : h('div', { className: 'prism-recovery-actions' },
          h('button', { type: 'button', className:'prism-primary', disabled: busy || !!state.damaged || !canSave(), onClick: () => void recovery.save({ explicit: true }) },
            state.paused ? '恢复保存本机副本' : state.paired ? '立即保存本机副本' : '启用本机副本'),
          state.paired&&!state.paused?h('button',{type:'button',disabled:busy,onClick:()=>void recovery.pause()},'暂停更新副本'):null,
          h('button', { type: 'button', disabled: busy, onClick: () => void recovery.inspect() }, '检查状态')),
    );
  if (dialog) return h(StudioDialog,{name:'本机副本',className:'studio-recovery-dialog',onDismiss},content);
  return h('details',{className:'prism-workspace prism-recovery',open:state.empty&&!!snapshot?true:undefined},
    h('summary',null,h('span',{role:'status'},status)),content);
}
