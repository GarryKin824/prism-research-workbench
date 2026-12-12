// Read only on entry to the library or the local finder. Retain navigation
// targets, never a second copy of the ledger in persistent storage.
function useStudioDesk(store,project,papers,enabled){
  const [state,update]=React.useState(null);
  const [revision,refresh]=React.useReducer(n=>n+1,0);
  const active=!!(enabled&&project?.id&&papers.length);
  const namespace=store.getStorageKey(),pid=project?.id;
  React.useEffect(()=>{
    if(!active){update(null);return}
    let live=true;
    const key=name=>namespace+':'+name+'-v1:'+JSON.stringify(pid);
    const keys=[namespace+':research-instances-v1',key('instance-manual-results'),key('instance-review-decisions'),
      workbenchModelCore.workbenchExecutionKey(namespace,pid)];
    const changed=e=>{
      if(!e.key||keys.includes(e.key)||e.key.startsWith(namespace+':workspace-editor-'))refresh();
    };
    window.addEventListener('storage',changed);
    async function read(){
      const raw=keys.map(k=>localStorage.getItem(k));
      const [flows,results,reviews,requests,book]=await Promise.all([
        raw[0]===null?null:researchInstancesCore.loadInstances(raw[0],namespace),
        raw[1]===null?null:instanceManualResultsCore.readInstanceManualResults(raw[1],namespace,pid),
        raw[2]===null?null:instanceReviewDecisionsCore.readInstanceReviewDecisions(raw[2],namespace,pid),
        workbenchModelCore.readWorkbenchExecutions(raw[3],namespace,pid),
        studioCore.studyNotebook({storage:store.annotationStorage,namespace,projectId:pid}).read(),
      ]);
      if(!live)return;
      if(keys.some((k,i)=>localStorage.getItem(k)!==raw[i])){refresh();return}
      const rows=studioCore.deskEntries({project,papers,book,workflows:flows?.instances,requests:requests.records,
        results:results?.records,reviews:reviews?.records,drafts:studioPending(store,pid),
        readDraft:(kind,ids)=>store.editorDrafts?.read(kind,ids)});
      update({pid,papers,rows});
    }
    read().catch(()=>{if(live)update({pid,papers,rows:[],error:true})});
    return ()=>{live=false;window.removeEventListener('storage',changed)};
  },[active,store,pid,namespace,papers,project?.goal,revision]);
  return active&&state?.pid===pid&&state.papers===papers?state:{rows:[],loading:active};
}

function StudioResume({desk,project,paper,active,onJump,blocked}){
  const next=studioCore.nextDeskItem(desk.rows,paper.id);
  const question=desk.rows.find(row=>row.paperId===paper.id&&row.kind==='question');
  const [dismissed,setDismissed]=React.useState('');
  if(!active)return null;
  const key=next?JSON.stringify([next.kind,next.id,next.at,next.requestId,next.paperId,next.instanceId]):'';
  const action=next&&({uncertain:'查看请求',returned:'打开答复',draft:'接着写',judgment:'继续核对',adopted:'读判断',
    'response-draft':'核对草稿',revision:'查看返修意见',plan:'继续编辑',answer:'核对答复'})[next.kind];
  return h(React.Fragment,null,
    next&&dismissed!==key?h('section',{className:'studio-continue','aria-label':'接着研究','data-testid':'studio-continue'},
      h('div',{className:'studio-index-head'},h('strong',null,studioIcon(prismUi.History),next.label),
        studioIconButton(prismUi.X,'暂时收起此提醒',()=>setDismissed(key))),
      h('p',null,next.text.length>108?next.text.slice(0,108)+'…':next.text),
      studioAction(prismUi.ArrowRight,action,()=>onJump(next),{disabled:blocked})):null,
    desk.error?h('p',{role:'status',className:'studio-warning'},'部分研究记录暂时无法读取。请在研究结果或备份中核对。'):null,
    question?.text||project.goal?h(React.Fragment,null,
      h('h4',null,question?.label||'研究目标'),h('p',{className:'studio-goal'},question?.text||project.goal)):null);
}

function studioSettings(store) {
  try {
    const pref=JSON.parse(localStorage.getItem(store.getStorageKey()+':studio-preferences'));
    return {density:pref?.density==='compact'?'compact':'normal',keys:pref?.keys!==false,collapsed:pref?.collapsed===true};
  } catch {return {density:'normal',keys:true,collapsed:false}}
}
function StudioPreferences({preferences,save,onDismiss}) {
  const [next,change]=React.useState(preferences);
  const [warning,setWarning]=React.useState('');
  return h(StudioDialog,{name:'工作台偏好',onDismiss,className:'studio-preferences',
    footer:h('div',{className:'studio-actions'},studioAction(null,'取消',onDismiss),
      studioAction(prismUi.Check,'保存偏好',()=>{if(save(next))onDismiss();else setWarning('无法写入此浏览器。请检查可用空间。')},
        {className:'prism-primary'}))},
   h('fieldset',null,h('legend',null,'界面密度'),
     [['normal','舒适','宽松排布，便于长时间阅读'],['compact','紧凑','收窄列表与工具间距，保留正文大小']].map(([key,name,description])=>
       h('label',{key},h('input',{type:'radio',name:'density',value:key,checked:next.density===key,
        onChange:()=>change({...next,density:key})}),h('span',null,name,h('small',null,description))))),
   h('label',null,h('input',{type:'checkbox',checked:next.keys,onChange:e=>change({...next,keys:e.target.checked})}),
     '在工作区内启用 Ctrl / ⌘ + K 搜索'),
   h('label',null,h('input',{type:'checkbox',checked:next.collapsed,onChange:e=>change({...next,collapsed:e.target.checked})}),
     '下次打开时收起桌面侧栏'),
   h('p',{className:'prism-muted'},'仅影响当前浏览器的显示和快捷键。论文研究的写作规则在「研究计划」中设置。'),
   warning?h('p',{role:'alert'},warning):null);
}

function StudioRecent({desk,selected,onJump,blocked}){
  const recent=desk.rows.filter(r=>r.at&&r.paperId===selected.id&&['answer','record','judgment','adopted'].includes(r.kind))
    .sort((a,b)=>b.at.localeCompare(a.at)).slice(0,4);
  if(!recent.length)return null;
  return h('section',{className:'studio-recent','aria-label':'当前论文的最近记录'},
    h('h3',null,'最近记录'),
    h('ol',{onKeyDown:studioDirection},recent.map(item=>h('li',{key:item.id},
      h('button',{type:'button',variant:'ghost',onClick:()=>onJump(item),disabled:blocked},
        studioIcon(item.view==='saved'?prismUi.FileCheck2:prismUi.NotebookPen),
        h('span',null,h('small',null,item.label,' · ',new Date(item.at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})),
          h('span',null,item.text)),studioIcon(prismUi.ChevronRight,15))))));
}
