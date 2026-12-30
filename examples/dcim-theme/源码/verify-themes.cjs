// 离线验收独立样板。只点浏览器里能看到的入口，依次检查模型、画布实例和截图像素。
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const {chromium,firefox}=require('playwright'),{PNG}=require('pngjs');
const entry=path.resolve(process.argv[2]||path.join(__dirname,'..','DCIM与VIBuilder联动换肤样板.html'));
const root=path.dirname(entry),sidecar=path.join(root,'来源清单.json');
const report=JSON.parse(fs.readFileSync(fs.existsSync(sidecar)?sidecar:path.join(__dirname,'来源清单.json'),'utf8'));
const url=pathToFileURL(entry).href,hash=b=>createHash('sha256').update(b).digest('hex');
const engine=process.env.ENGINE==='firefox'?firefox:chromium;
const shots=process.env.SHOTS==='1'&&engine===chromium;
if(shots)fs.mkdirSync(path.join(root,'效果预览'),{recursive:true});
const log=message=>console.log('PASS',message);
const choice={follow:'跟随系统',original:'保持原始',night:'固定深色',day:'固定浅色'};
const keys={vi:'dcim.b-vi-sample.page.v1.demo.room.overview',viPhoto:'dcim.b-vi-sample.page.v1.demo.room.bitmap-sample'};
const source=fs.readFileSync(entry);
assert.equal(hash(source),report.output.sha256);
const pkg=JSON.parse(source.toString('utf8').split('<script id="assets" type="application/json">')[1].split('</script>')[0]);
const png=Buffer.from(pkg.viBitmap.split(',')[1],'base64');
assert.equal(hash(png),report.bitmap.sha256);
const bitmap=PNG.sync.read(png);
const original=JSON.stringify(pkg.viStage);
const nodes=pkg.viStage.children[0].children;
assert.equal(nodes.length,343);
const refs=nodes.flatMap(({attrs})=>{
  const props=attrs.moduleJson?.attrs;
  return [...(props?.dataKey||[]),...(props?.dataMatrix?.rows.flatMap(row=>row.cells.map(cell=>cell.dataKey))||[])];
});
assert.equal(refs.length,232);
assert.equal(hash(JSON.stringify(refs)),report.input.refs_sha256);
assert.equal(new Set(refs.map(r=>r.key)).size,44);
assert.equal(new Set(refs.map(r=>JSON.stringify([r.key,r.cmdtype,r.name]))).size,122);
const twin=structuredClone(pkg.viStage);
twin.children[0].children.find(o=>o.attrs.id==='canvasBackground').attrs.fill=pkg.viBitmap;
const models={vi:hash(original),viPhoto:hash(JSON.stringify(twin))};
(async()=>{
 const b=await engine.launch({headless:true,timeout:120000});
 const context=await b.newContext({viewport:{width:1600,height:900},deviceScaleFactor:1,offline:true,locale:'zh-CN'});
 const failures=[],evidence=[];
 await context.route(/^https?:/,r=>r.abort());
 function watch(p){
   p.setDefaultTimeout(60000);
   p.on('pageerror',e=>failures.push(e.message.slice(0,200)));
   p.on('console',m=>{if(['error','warning'].includes(m.type()))failures.push(m.text().slice(0,170))});
   p.on('request',r=>{if(r.url().split('#')[0]!==url)failures.push(r.url().slice(0,90))});
   p.on('popup',()=>failures.push('popup'));p.on('download',()=>failures.push('download'));
   return p;
 }
 const page=watch(await context.newPage());
 const pick=s=>page.locator(s).first().click();
 const tab=k=>pick('#tab-title li[data-tab='+k+'] span');
 const fr=k=>page.locator('iframe[data-key='+k+']');
 const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
 const system=async k=>{await pick('.bt-tool [data-choice='+k+']');await settle()};
 const select=async k=>{await pick('#vi-policy');await pick('#vi-policies [data-policy='+k+']');await settle()};
 const scenario=async kind=>{await pick('[data-vi-mode='+kind+']');await settle()};
 const ready=async k=>{
   await fr(k).waitFor({state:'visible'});
   await page.waitForFunction(key=>{
     const f=document.querySelector('iframe[data-key='+key+']'),d=f?.contentDocument;
     const images=[...(d?.querySelectorAll('#room img')||[])];
     return f?.dataset.loaded==='true'&&d.querySelector('#room[data-ready=true]')&&images.length>=148&&
       images.every(i=>i.complete&&i.naturalWidth>0)&&d.querySelectorAll('.iw-kpi-card').length===8;
   },k);
   await settle();
 };
 const modelCheck=async k=>{
   const actual=await fr(k).evaluate(el=>JSON.stringify(el.contentWindow.viInput.model));
   assert.equal(hash(actual),models[k],k+' 模型和全部点位绑定与预期不一致');
 };
 const identity=async (k,initial=false)=>{
   const ok=await fr(k).evaluate((el,start)=>{
     const w=el.contentWindow,d=el.contentDocument,c=d.querySelector('canvas'),st=w.viProof().stageId,m=w.viInput.model;
     const all=window.__stages??={};
     if(start)all[el.dataset.key]=[el,w,d,c,st,m,JSON.stringify(m)];
     const z=all[el.dataset.key];
     return !!(c&&st&&z&&el===z[0]&&w===z[1]&&d===z[2]&&c===z[3]&&st===z[4]&&m===z[5]&&JSON.stringify(m)===z[6]);
   },initial);
   assert.ok(ok,k+' 画布或原始模型发生变化');
 };
 const screenshot=async name=>{
   await page.mouse.move(335,27);await settle();await page.waitForTimeout(180);
   const data=await page.screenshot({caret:'hide'});
   if(shots&&name)fs.writeFileSync(path.join(root,'效果预览',name+'.png'),data);
   return PNG.sync.read(data);
 };
 const contents=new Map();
 const check=async (k,systemSkin,policy,mode='lost',capture='')=>{
   await ready(k);
   const requested=policy==='follow'?systemSkin:policy==='original'?'night':policy;
   const fallback=k==='viPhoto'&&requested==='day',skin=fallback?'night':requested;
   const state=await fr(k).evaluate(el=>{
     const d=el.contentDocument,w=el.contentWindow,p=w.viProof(),r=d.querySelector('#room').getBoundingClientRect();
     return {...p,attrs:{...d.documentElement.dataset},rect:[r.x,r.y,r.width,r.height]};
   });
   const {attrs,scene}=state;
   assert.equal(await page.locator('html').getAttribute('data-skin'),systemSkin);
   assert.equal(await page.locator('#vi-current-policy').innerText(),choice[policy]);
   assert.equal(attrs.policy,policy);assert.equal(attrs.systemSkin,systemSkin);
   assert.equal(attrs.requested,requested);assert.equal(attrs.fallback,String(fallback));
   assert.equal(state.skin,skin);assert.equal(attrs.skin,skin);assert.equal(state.mode,mode);
   const note=page.locator('#vi-bitmap-notice');
   assert.equal(await note.isVisible(),k==='viPhoto');
   if(k==='viPhoto'){
     assert.equal(await note.getAttribute('data-fallback'),String(fallback));
     if(fallback)assert.match(await note.innerText(),/保留原图和深色控件/);
   }
   assert.equal(scene.count,342);assert.equal(scene.stable,true);assert.equal(scene.lamps.length,96);
   assert.equal(scene.status.length,58);assert.equal(scene.links,6);assert.equal(state.layerCount,343);
   assert.deepEqual(scene.overlays,mode==='lost'?[[924,487]]:[]);
   assert.equal(scene.lamps.find(([x,y])=>x===924&&y===487)[2],mode==='normal'?'0':'1');
   assert.equal(scene.status.filter(r=>r[2]==='失联').length,mode==='lost'?1:0);
   assert.equal(scene.status.filter(r=>r[2]==='漏水').length,mode==='normal'?0:1);
   const details={...scene,skin:''};
   if(!contents.has(mode))contents.set(mode,details);
   else assert.deepEqual(details,contents.get(mode),'同一工况的灯值、状态、读数或点位显示改变');
   const outer=await fr(k).boundingBox(),[x0,y0,w,h]=state.rect;
   const rect={x:outer.x+x0,y:outer.y+y0,w,h};
   const {width,height}=page.viewportSize();
   assert.ok(rect.x>=-1&&rect.y>=-1&&rect.x+w<=width+1&&rect.y+h<=height+1&&Math.abs(w/h-1920/1054)<.003);
   const img=await screenshot(capture);
   const pixel=(x,y)=>{
     const px=Math.floor(rect.x+x*w/1920),py=Math.floor(rect.y+y*h/1054);
     const offset=(py*img.width+px)*4;return Array.from(img.data.subarray(offset,offset+3));
   };
   const signal=(x,y)=>{
     const [r,g,b]=pixel(x,y);
     if(g-r>58&&g-b>15)return 'green';
     if(r-g>58&&r-b>46)return 'red';
     if(r>95&&r<226&&b-r<54&&g>=r&&b>=g)return 'gray';
     return [r,g,b].join('/');
   };
   const lights=[signal(1047,181),signal(528,387),signal(960,503)];
   const expected={normal:['green','green','green'],alarm:['red','red','red'],lost:['red','red','gray']}[mode];
   assert.deepEqual(lights,expected,[k,systemSkin,policy,mode,lights].join(' / '));
   const rgb=pixel(840,540);
   assert.ok(skin==='day'?rgb[0]>160&&rgb[1]>175&&rgb[2]>195:rgb[0]<80&&rgb[1]<110&&rgb[2]<170,JSON.stringify({k,skin,rgb}));
   // 页眉与卡片中间是未被控件覆盖的图片带，取暗部、几何块和一颗白星核对源文件。
   if(k==='viPhoto'){
     for(const x of [35,128,389,503,677,994,1301,1476,1599,1714,1781,1844]){
       const offset=(Math.floor(90*bitmap.height/1054)*bitmap.width+Math.floor(x*bitmap.width/1920))*4;
       const ref=[...bitmap.data.subarray(offset,offset+3)],measured=pixel(x,90);
       assert.ok(measured.every((v,i)=>Math.abs(v-ref[i])<=10),JSON.stringify({x,measured,ref}));
     }
   }
   evidence.push({k,systemSkin,policy,skin,mode,fallback,lights,rgb});
 };
 const saved=async expected=>{
   const states=await page.evaluate(map=>Object.fromEntries(Object.entries(map).map(([k,v])=>[k,localStorage.getItem(v)])),keys);
   assert.deepEqual(states,expected);
 };
 try{
   await page.goto(url);await ready('vi');await identity('vi',true);
   log(engine.name()+' 离线文件就绪，归档、PNG 和 232 处绑定核验通过');
   await modelCheck('vi');await check('vi','night','follow');
   await saved({vi:null,viPhoto:null});
   await pick('#vi-policy');
   assert.equal(await page.locator('#vi-policies [role=radio]').count(),4);
   assert.equal(await page.locator('#vi-policies [aria-checked=true]').getAttribute('data-policy'),'follow');
   await screenshot('09-本页主题选项');
   await page.keyboard.press('Escape');assert.ok(await page.locator('#vi-policies').isHidden());
   await select('day');await check('vi','night','day','lost','12-平台深色组态浅色');
   await system('day');await check('vi','day','day');
   await select('original');await check('vi','day','original');
   await saved({vi:'original',viPhoto:null});await identity('vi');
   await page.reload();await check('vi','day','original');await identity('vi',true);
   await select('night');await check('vi','day','night','lost','10-平台浅色组态深色');
   log('实页四种设置可选，系统与画布可分别切换，原样与固定深色分别保存');
   await tab('viPhoto');await ready('viPhoto');await identity('viPhoto',true);
   await modelCheck('viPhoto');await check('viPhoto','day','follow','lost','11-图片底图保护');
   await select('day');await check('viPhoto','day','day');
   await system('night');await check('viPhoto','night','day');
   await select('original');await check('viPhoto','night','original');
   await select('night');await check('viPhoto','night','night');
   await select('follow');await check('viPhoto','night','follow');
   await system('day');await check('viPhoto','day','follow');
   await select('day');await saved({vi:'night',viPhoto:'day'});
   log('仅替换背景的对照页，缺少浅色图时显示原因，固定浅色与跟随系统都可降级');
   for(const mode of ['normal','alarm','lost']){
     await scenario(mode);await check('viPhoto','day','day',mode);
     await pick('#vi-return');await check('vi','day','night',mode);
     await select('day');await check('vi','day','day',mode);
     await select('night');await tab('viPhoto');await ready('viPhoto');
   }
   await tab('alarm');await page.frameLocator('iframe[data-key=alarm]').locator('tbody tr[data-id]').first().waitFor({state:'visible'});
   assert.ok(await page.locator('#vi-policy').isHidden()&&await page.locator('#vi-bitmap-notice').isHidden());
   await system('night');await system('day');
   assert.equal(await fr('alarm').evaluate(el=>el.contentDocument.documentElement.dataset.skin),'day');
   await tab('vi');await check('vi','day','night');await identity('vi');await modelCheck('vi');
   await tab('viPhoto');await check('viPhoto','day','day');await identity('viPhoto');await modelCheck('viPhoto');
   await saved({vi:'night',viPhoto:'day'});
   log('两页切换工况与告警页换肤后，原 iframe、舞台、画布、模型和全部绑定均保留');
   await page.reload();await check('vi','day','night');
   await tab('viPhoto');await check('viPhoto','day','day');await saved({vi:'night',viPhoto:'day'});
   await pick('#tab-title li[data-tab=viPhoto] button');await ready('vi');
   await pick('#vi-policy');await pick('#vi-sibling');await check('viPhoto','day','day');
   await pick('#vi-return');await ready('vi');
   await select('follow');await system('night');await check('vi','night','follow');
   await system('day');await check('vi','day','follow');
   await saved({vi:'follow',viPhoto:'day'});
   log('刷新、关闭重开标签、返回跟随系统均保持页面隔离');
   // 关闭重开后标签次序可能改变。小窗口仍需能看清五个默认页名。
   for(const width of [1024,1093,1160,1161,1241,1280,1366]){
     await page.setViewportSize({width,height:610});await system('night');
     const clipped=await page.locator('#tab-title').evaluate(t=>{
       const box=t.getBoundingClientRect();
       return [...t.querySelectorAll('li>span')].filter(s=>{
         const r=s.getBoundingClientRect();
         return r.left<box.left-1||r.right>box.right+1;
       }).map(s=>s.textContent);
     });
     assert.deepEqual(clipped,[],width+' 页签文字超出可视范围 '+clipped);
   }
   await page.setViewportSize({width:1024,height:610});await settle();
   await pick('#vi-focus');await pick('#vi-policy');
   await page.keyboard.press('End');
   assert.equal(await page.locator('#vi-policies [aria-checked=true]').getAttribute('data-policy'),'day');
   await page.keyboard.press('Escape');
   assert.ok(await page.locator('#vi-policies').isHidden());
   assert.equal(await page.locator('html').getAttribute('data-focus'),'on');
   await page.keyboard.press('Escape');assert.equal(await page.locator('html').getAttribute('data-focus'),'off');
   await pick('#vi-policy');
   const visible=await page.locator('#vi-policies button').evaluateAll(elements=>elements.every(btn=>{
     const r=btn.getBoundingClientRect();
     return r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&btn.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   }));
   assert.ok(visible,'小窗口本页主题菜单被遮挡');
   await pick('#vi-sibling');await ready('viPhoto');await pick('#vi-return');
   await page.setViewportSize({width:1600,height:900});await check('vi','night','day');
   await page.evaluate(map=>localStorage.setItem(map.vi,'invalid-theme'),keys);
   await page.reload();await check('vi','night','follow');await saved({vi:'invalid-theme',viPhoto:'day'});
   await select('follow');await tab('viPhoto');await check('viPhoto','night','day');
   log('7 档宽度的默认页签文字完整，1024×610 菜单和键盘可用，Esc 分层退出，无效偏好按跟随系统显示');
   const blocked=watch(await context.newPage());
   await blocked.addInitScript(()=>{
     if(window===top)Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new Error('本地存储受限')}});
   });
   await blocked.goto(url);await blocked.locator('#vi-save-state').waitFor({state:'visible'});
   await blocked.locator('#vi-policy').click();await blocked.locator('#vi-policies [data-policy=day]').click();
   const stage=blocked.frameLocator('iframe[data-key=vi]');
   await stage.locator('#room[data-skin=day]').waitFor({state:'visible'});
   await blocked.reload();await stage.locator('#room[data-skin=night]').waitFor({state:'visible'});
   await blocked.close();
   log('浏览器禁止本地存储时提示“仅本次”，允许临时换肤，刷新恢复默认值');
   assert.deepEqual([...new Set(failures)],[]);
   log(engine.name()+' '+evidence.length+' 组画面、'+evidence.length*3+' 个灯位像素全部通过，无外部请求、弹窗、下载或控制台异常');
   if(process.env.LOG_DIR)fs.writeFileSync(path.join(process.env.LOG_DIR,engine.name()+'-theme-evidence.json'),JSON.stringify(evidence,null,2));
 }catch(e){
   console.error(String(e.message).slice(0,510),e.stack?.split('\n').slice(-3).join('\n').slice(0,325),failures.slice(0,3));
   if(process.env.LOG_DIR)await page.screenshot({path:path.join(process.env.LOG_DIR,engine.name()+'-theme-error.png')}).catch(()=>{});
   process.exitCode=1;
 }finally{await b.close()}
})()
