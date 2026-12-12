function StudioArgumentStart({scope,active,canEdit,busy,versions,projectQuestion,openVersion,begin,onNotebook,scopeToken,revision}) {
  const [data,show]=React.useState(null),[generation,renew]=React.useReducer(n=>n+1,0);
  const core=readingEvidenceCore.researchArgument;
  const latest=[...versions.values()].reverse();
  const [search,find]=React.useState('');
  const [limit,extend]=React.useState(8);
  const key=search.trim().toLowerCase();
  const match=s=>s.toLowerCase().includes(key);
  const {projectId,namespace}=scope;
  const composing=React.useRef(false);
  React.useEffect(()=>{
    if(!active||!canEdit)return;
    let live=true;
    show(null);
    studioCore.studyArgumentGroups({...scope,isCurrent:()=>live})
      .then(groups=>{if(live)show({groups})},()=>{if(live)show({error:true})});
    return ()=>{live=false};
  },[active,canEdit,projectId,namespace,generation,scopeToken,revision]);
  const disabled=!active||!canEdit||busy;
  const groups=data?.groups?.filter(g=>match(g.question)||g.items.some(r=>match(r.draft.judgment)||match(r.draft.title)))??[];
  const entries=latest.filter(row=>match(row.draft.question)||match(row.draft.conclusion));
  const more=Math.max(groups.length,entries.length)>limit;
  return h('div',{className:'studio-argument-start'},
    latest.length+(data?.groups?.length??0)>4?h('input',{type:'search','aria-label':'筛选问题与判断',
     placeholder:'查找研究问题、结论或已采纳判断',defaultValue:search,
     onCompositionStart:()=>{composing.current=true},
     onCompositionEnd:e=>{composing.current=false;find(e.target.value)},
     onChange:e=>{if(!composing.current&&!e.nativeEvent.isComposing)find(e.target.value)}}):null,
    entries.length?h('section',null,h('h4',null,'已保存的论证'),
      entries.slice(0,limit).map(({draft:d,revision,savedAt})=>h('button',{type:'button',variant:'ghost',
        key:d.id,disabled,className:'studio-argument-row',onClick:()=>openVersion(versions.get(d.id))},
        studioIcon(prismUi.FileCheck2),h('span',null,h('strong',null,d.question),h('small',null,
          '第 '+revision+' 版 · '+d.links.length+' 段摘录 · '+new Date(savedAt).toLocaleDateString('zh-CN')),
          d.conclusion?h('span',null,d.conclusion):null),studioIcon(prismUi.ChevronRight)))):null,
    !data?h('p',{role:'status'},'正在读取本项目已采纳的判断…'):
      data.error?h('div',{role:'alert'},'判断暂时无法读取。已保存的论证可以单独打开。',studioAction(null,'重新读取判断',renew)):
      groups.length?h('section',null,h('h4',null,'从已采纳判断开始'),
        groups.slice(0,limit).map(group=>{
          const {items,question,links,skipped,tooLong}=group;
          const count=new Set(items.map(r=>r.draft.paperId)).size;
          return h('article',{key:question,className:'studio-argument-seed'},
            h('div',{className:'studio-index-head'},
              h('div',null,h('strong',null,question),h('small',null,count+' 篇论文 · '+items.length+' 条判断 · '
                +links.length+' 段可关联的项目摘录')),
              studioAction(prismUi.PencilLine,links.length?'用这些摘录起草':'沿用问题起草',()=>begin(group),
                {disabled:disabled||tooLong,className:'prism-primary'})),
            h('ul',null,items.map(({draft:d,revision})=>h('li',{key:d.id},
              h('span',null,d.judgment),h('small',null,d.title+' · 判断第 '+revision+' 版')))),
            skipped.private?h('p',{className:'prism-muted'},skipped.private+' 处仅在判断中。可先到「判断与出处」将引文存为项目摘录。',
              studioAction(null,'到判断与写作',onNotebook,{variant:'ghost',disabled})):null,
            skipped.unavailable?h('p',{className:'studio-warning'},skipped.unavailable+' 处来源仍待核对，暂不带入。'):null,
            skipped.duplicate?h('small',null,'相同引文只带入一次。'):null,
            skipped.overLimit?h('p',{className:'studio-warning'},'超出每个问题的摘录上限，另有 '+skipped.overLimit+' 处未带入。'):null,
            tooLong?h('p',{className:'studio-warning'},'问题超过 '+core.ARGUMENT_FIELDS.question+' 字，请新建问题并提炼表述。'):null);
        })):
      key?h('p',null,'没有匹配的已采纳判断。'):
      !latest.length?h('section',{className:'studio-argument-empty'},
        studioIcon(prismUi.BookOpen,22),h('div',null,
         h('h4',null,projectQuestion||'从一个具体问题开始'),
         h('p',null,'把不同论文中的证据放在一起，区分支持、反例与条件，写下结论和仍待解决的问题。'),
         h('div',{className:'studio-actions'},
           projectQuestion&&projectQuestion.length<=core.ARGUMENT_FIELDS.question?
             studioAction(prismUi.PencilLine,'沿用项目目标起草',()=>begin({question:projectQuestion,links:[]}),{disabled}):null,
           studioAction(prismUi.ArrowRight,'整理研究判断',onNotebook,{disabled,variant:'ghost'})))):null,
    more?studioAction(null,'查看更多问题',()=>extend(n=>n+8)):null);
}
