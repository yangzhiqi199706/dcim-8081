// 样板专用。系统、组态页、图片兼容示例各有独立的偏好键。工况不持久化。
let viMode='lost',viFocus=false;
const viPages={
  vi:{key:'demo.room.overview',name:'示例机房总览',native:'night',background:'tech'},
  viPhoto:{key:'demo.room.bitmap-sample',name:'图片底图示例',native:'night',background:'bitmap'}
};
const viChoices={
  follow:['跟随系统','随管理平台同步换肤','layout'],
  original:['保持原始','保留工程保存时的颜色','vi'],
  night:['固定深色','本页始终使用深蓝','moon'],
  day:['固定浅色','本页始终使用浅色','sun']
};
const viKeys=Object.keys(viPages);
const hasChoice=v=>Object.hasOwn(viChoices,v);
const isViPage=k=>Object.hasOwn(viPages,k);
const viStore=k=>'dcim.b-vi-sample.page.v1.'+viPages[k].key;
const viPolicies=new Map(),volatilePages=new Set();
function readViPolicy(k){
  try{
    const stored=localStorage.getItem(viStore(k));
    return hasChoice(stored)?stored:'follow';
  }catch{volatilePages.add(k);return 'follow'}
}
for(const k of viKeys)viPolicies.set(k,readViPolicy(k));
function viState(k,p){
  const cfg=viPages[k],policy=viPolicies.get(k);
  const requested=policy==='follow'?p.skin:policy==='original'?cfg.native:policy;
  // 只允许有配套样式资源的页面使用浅色。图片不做反相或滤镜处理。
  const fallback=cfg.background==='bitmap'&&requested!==cfg.native;
  return {policy,requested,skin:fallback?cfg.native:requested,fallback,system:p.skin,layout:p.layout};
}
function newViFrame(f,layout){
  const k=f.context.key,initial=viState(k,layout);
  f.srcdoc='<!doctype html><html lang="zh-CN" data-key="'+k+'" data-skin="'+initial.skin+'" data-layout="'+layout.layout+'"><head><meta charset="utf-8"><title>'+viPages[k].name+'</title><style>'+pkg.viStyle+'</style></head><body><main id="room" aria-label="'+viPages[k].name+'"></main><script>window.addEventListener("load",()=>parent.Preview.mount(window),{once:true})<\/script></body></html>';
  return f;
}
function setupViFrame(w,frame){
  const k=frame.context.key,cfg=viPages[k];
  for(const key of ['localStorage','sessionStorage'])Object.defineProperty(w,key,{value:memoryStore,configurable:true});
  const model=w.structuredClone(pkg.viStage);
  if(cfg.background==='bitmap'){
    // 兼容性对照副本只换底图，绝不改动原总览或其点位与层级。
    const back=model.children[0].children.find(n=>n.attrs.id==='canvasBackground');
    back.attrs.fill=pkg.viBitmap;
  }
  w.viInput={...viState(k,prefs()),model,title:cfg.name,mode:viMode,scenes:pkg.viScenes};
  w.addEventListener('keydown',e=>{if(e.key==='Escape')escapeVi()});
  w.addEventListener('pointerdown',()=>closeViMenu(false),true);
  attachScript(w.document,pkg.viRuntime);
  const render=w.previewApply;
  if(typeof render!=='function'){notify('组态控件未就绪，请用新版桌面浏览器重新打开样板。');return;}
  let applied=-1;
  w.previewApply=(state,version)=>{
    if(version<applied)return;
    applied=version;
    const v=viState(k,state),doc=w.document.documentElement;
    doc.dataset.policy=v.policy;doc.dataset.systemSkin=v.system;
    doc.dataset.fallback=String(v.fallback);doc.dataset.requested=v.requested;
    render(v,version);
    if(k===current)updateViTools(k);
  };
  w.previewApply(prefs(),seq);
  frame.dataset.loaded='true';
}
function setViPolicy(k,policy,save=true){
  if(!isViPage(k)||!hasChoice(policy))return;
  viPolicies.set(k,policy);
  if(save){
    try{
      localStorage.setItem(viStore(k),policy);
      volatilePages.delete(k);
    }catch{volatilePages.add(k)}
  }
  frames.get(k)?.contentWindow?.previewApply?.(prefs(),seq);
  if(current===k)updateViTools(k);
}
function markVi(k){
  closeViMenu(false);
  root.dataset.vi=isViPage(k)?'on':'off';
  if(!isViPage(k)&&viFocus)toggleFocus(false);
  updateViTools(k);
}
function selectSample(mode){
  if(!Object.hasOwn(pkg.viScenes,mode))return;
  viMode=mode;
  for(const b of $$('[data-vi-mode]'))b.setAttribute('aria-pressed',String(b.dataset.viMode===mode));
  $('#vi-message').textContent=pkg.viScenes[mode];
  for(const key of viKeys)frames.get(key)?.contentWindow?.viScene?.(mode);
}
function toggleFocus(value){
  viFocus=!!value;
  root.dataset.focus=viFocus?'on':'off';
  const b=$('#vi-focus');b.setAttribute('aria-pressed',String(viFocus));b.title=viFocus?'退出专注模式 (Esc)':'放大组态，保留换肤入口';
  b.querySelector('span').textContent=viFocus?'退出专注':'专注';
  requestAnimationFrame(refreshVisible);
}
function updateViTools(k){
  const photo=$('#vi-bitmap-notice');
  if(!photo)return;
  photo.hidden=k!=='viPhoto';
  if(!isViPage(k))return;
  const v=viState(k,prefs()),key=v.policy,blocked=volatilePages.has(k);
  root.dataset.pageKind=viPages[k].background;
  root.dataset.viSkin=v.skin;root.dataset.viPolicy=key;
  $('#vi-policy-icon').innerHTML=icon(viChoices[key][2]);
  $('#vi-current-policy').textContent=viChoices[key][0];
  $('#vi-policy').title='本页主题 · '+viChoices[key][0]+(blocked?' · 仅本次有效':'');
  $('#vi-policy').setAttribute('aria-label',$('#vi-policy').title);
  $('#vi-save-state').hidden=!blocked;
  $('#vi-policy-title').textContent=viPages[k].name;
  $('#vi-sibling').textContent=k==='vi'?'打开图片底图示例':'返回示例机房总览';
  $$('#vi-policies [data-policy]').forEach(el=>{
    el.setAttribute('aria-checked',String(el.dataset.policy===key));
    el.tabIndex=el.dataset.policy===key?0:-1;
  });
  $('#vi-policy-info').textContent=blocked?'浏览器未允许存储，本页选择仅在当前窗口有效。':
     k==='viPhoto'?'此示例只有深色 PNG。选择浅色时保留原图和深色控件。':
     '本页原稿是深色，保持原始与固定深色目前同色。';
  $('#vi-policies [data-policy=day] small').textContent=k==='viPhoto'?'保存偏好，缺少配套底图时保留原样':viChoices.day[1];
  if(k==='viPhoto'){
    photo.dataset.fallback=String(v.fallback);
    $('#vi-bitmap-badge').textContent=v.fallback?'已保留原样':'图片底图';
    $('#vi-bitmap-text').textContent=v.fallback?'没有配套浅色 PNG，保留原图和深色控件。所选偏好仍有效。':'使用 VIBuilder 自带深蓝 PNG，沿用总览的控件和点位。';
  }
}
function closeViMenu(focusBack){
  const m=$('#vi-policies');
  if(!m||m.hidden)return;
  m.hidden=true;$('#vi-policy').setAttribute('aria-expanded','false');
  if(focusBack)$('#vi-policy').focus({preventScroll:true});
}
function escapeVi(){
  if(!$('#vi-policies').hidden)closeViMenu(true);
  else if(viFocus)toggleFocus(false);
}
function placeViMenu(){
  const menu=$('#vi-policies'),r=$('#vi-policy').getBoundingClientRect();
  menu.style.top=Math.round(r.bottom+8)+'px';
  menu.style.right=Math.max(10,Math.min(innerWidth-330,innerWidth-r.right))+'px';
  menu.style.maxHeight=Math.max(128,innerHeight-r.bottom-18)+'px';
}
function viMenu(){
  const rail=$('.vi-rail');
  rail.insertAdjacentHTML('afterbegin',
    '<button type="button" id="vi-policy" aria-expanded="false" aria-haspopup="dialog" aria-controls="vi-policies"><span id="vi-policy-icon"></span><span class="vi-caption">本页</span><b id="vi-current-policy"></b>'+icon('below')+'</button>'+
    '<span id="vi-save-state" title="浏览器未允许持久化" hidden>仅本次</span><i class="vi-divider"></i>');
  document.body.insertAdjacentHTML('beforeend',
    '<section id="vi-policies" role="dialog" aria-label="页面主题设置" hidden>'+
    '<div class="vi-policies-title"><b>本页主题</b><span id="vi-policy-title"></span></div>'+
    '<div role="radiogroup" aria-label="选择本页主题">'+Object.entries(viChoices).map(([k,[label,detail,i]])=>
      '<button type="button" role="radio" data-policy="'+k+'" aria-label="'+label+'">'+icon(i)+'<span><b>'+label+'</b><small>'+detail+'</small></span><i></i></button>'
    ).join('')+'</div><p id="vi-policy-info"></p><button type="button" id="vi-sibling"></button></section>');
  $('.bt-strip').insertAdjacentHTML('afterend',
    '<div id="vi-bitmap-notice" role="status" hidden><b id="vi-bitmap-badge"></b><span id="vi-bitmap-text"></span><button type="button" id="vi-return">返回原总览</button></div>');
  const opener=$('#vi-policy'),menu=$('#vi-policies');
  $('#vi-return').onclick=()=>go('vi');
  $('#vi-sibling').onclick=()=>go(current==='vi'?'viPhoto':'vi');
  opener.addEventListener('click',()=>{
    if(!menu.hidden)return closeViMenu(true);
    updateViTools(current);menu.hidden=false;opener.setAttribute('aria-expanded','true');
    placeViMenu();menu.querySelector('[aria-checked=true]').focus({preventScroll:true});
  });
  for(const btn of menu.querySelectorAll('[data-policy]')){
    btn.onclick=()=>{setViPolicy(current,btn.dataset.policy);closeViMenu(true)};
    btn.onkeydown=e=>{
      const all=[...menu.querySelectorAll('[data-policy]')],i=all.indexOf(e.currentTarget);
      const pos={ArrowDown:(i+1)%all.length,ArrowRight:(i+1)%all.length,ArrowUp:(i+all.length-1)%all.length,ArrowLeft:(i+all.length-1)%all.length,Home:0,End:all.length-1};
      if(Object.hasOwn(pos,e.key)){e.preventDefault();const next=all[pos[e.key]];setViPolicy(current,next.dataset.policy);next.focus()}
    };
  }
  const outside=e=>{if(!menu.hidden&&!menu.contains(e.target)&&!opener.contains(e.target))closeViMenu(false)};
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside,true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')escapeVi()});
  window.addEventListener('resize',()=>{if(!menu.hidden)placeViMenu()});
  window.addEventListener('storage',e=>{
    for(const k of viKeys)if(e.key===null||e.key===viStore(k))setViPolicy(k,hasChoice(e.newValue)?e.newValue:'follow',false);
  });
}
function addViTools(){
  const strip=$('.bt-strip');
  strip.insertAdjacentHTML('beforeend','<div class="vi-rail"><span class="vi-sample"><i></i>模拟工况</span><div role="group" aria-label="模拟工况" class="vi-cases">'+
  Object.entries({normal:'正常',alarm:'告警',lost:'告警＋失联'}).map(([k,label])=>'<button type="button" data-vi-mode="'+k+'" title="'+pkg.viScenes[k]+'">'+label+'</button>').join('')+'</div>'+
  '<span id="vi-message" aria-live="polite"></span><button id="vi-focus" type="button">'+icon('expand')+'<span>专注</span></button></div>');
  strip.querySelectorAll('[data-vi-mode]').forEach(b=>b.addEventListener('click',()=>selectSample(b.dataset.viMode)));
  $('#vi-focus').onclick=()=>toggleFocus(!viFocus);
  viMenu();selectSample(viMode);toggleFocus(false);
}
