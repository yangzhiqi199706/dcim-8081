// 在网络离线的浏览器里点击样板，校验显示像素、读数、原始绑定与画布实例。
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),crypto=require('node:crypto');
const {chromium,firefox}=require('playwright'),{PNG}=require('pngjs');
const entry=path.resolve(process.argv[2]||path.join(__dirname,'..','DCIM与VIBuilder联动换肤样板.html'));
const root=path.dirname(entry),sidecar=path.join(root,'来源清单.json');
const manifest=JSON.parse(fs.readFileSync(fs.existsSync(sidecar)?sidecar:path.join(__dirname,'来源清单.json'),'utf8'));
const url=pathToFileURL(entry).href,hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const engine=process.env.ENGINE==='firefox'?firefox:chromium;
const shots=process.env.SHOTS==='1'&&engine===chromium;
if(shots)fs.mkdirSync(path.join(root,'效果预览'),{recursive:true});
const log=message=>console.log('PASS',message);
(async()=>{
 assert.equal(hash(entry),manifest.output.sha256);
 assert.equal(manifest.input.widgets,342);assert.equal(manifest.input.uniquePoints,122);
 const b=await engine.launch({headless:true});
 const page=await b.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1,offline:true,locale:'zh-CN'});
 const errors=[],requests=[],popups=[],files=[],evidence=[];
 page.setDefaultTimeout(8000);
 page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
 page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')errors.push(m.text().slice(0,200))});
 page.on('request',r=>{if(r.url().split('#')[0]!==url)requests.push(r.url().slice(0,88))});
 page.on('popup',p=>popups.push(p.url().slice(0,80)));
 page.on('download',e=>files.push(e.suggestedFilename()));
 await page.route(/^https?:/,r=>r.abort());
 const pick=s=>page.locator(s).first().click();
 const tab=k=>pick('#tab-title li[data-tab='+k+'] span');
 const f=k=>page.frameLocator('iframe[data-key='+k+']');
 const vi=page.locator('iframe[data-key=vi]');
 const proof=()=>vi.evaluate(el=>el.contentWindow.viProof());
 const after=()=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(ok)))));
 const sample=async kind=>{await pick('[data-vi-mode='+kind+']');await ready(kind)};
 const skin=async (s,dialog=false)=>{
   await pick((dialog?'#bt-modal':'.bt-tool')+' [data-choice='+s+']');await after();
   const states=await page.evaluate(()=>[document.documentElement,...Array.from(document.querySelectorAll('iframe[data-loaded=true]')).map(el=>el.contentDocument.documentElement)].map(h=>h.dataset.skin));
   assert.ok(states.every(k=>k===s),JSON.stringify(states));
 };
 const ready=async (mode)=>{
   await vi.waitFor({state:'visible'});
   await f('vi').locator('#room[data-ready=true]'+(mode?'[data-mode="'+mode+'"]':'')).waitFor();
   await page.waitForFunction(()=>{
     const d=document.querySelector('iframe[data-key=vi]').contentDocument;
     const images=[...d.querySelectorAll('#room img')];
     return images.length===148&&images.every(i=>i.complete&&i.naturalWidth>0)&&d.querySelectorAll('.iw-kpi-card').length===8;
   });
   await after();
 };
 const getBox=async()=>{
   const outer=await vi.boundingBox();
   const dom=await vi.evaluate(el=>{
     const r=el.contentDocument.querySelector('#room').getBoundingClientRect();
     return [r.x,r.y,r.width,r.height];
   });
   const [x,y,w,h]=dom;
   assert.ok(x>=-.8&&y>=-.8&&w+x<=outer.width+1&&h+y<=outer.height+1,JSON.stringify({outer,dom}));
   assert.ok(Math.abs(w/h-1920/1054)<.003);
   return {x:x+outer.x,y:y+outer.y,w,h};
 };
 const snap=async name=>{
   await page.mouse.move(326,28);await ready();await page.waitForTimeout(220);
   const buf=await page.screenshot({caret:'hide'});
   if(shots&&name)fs.writeFileSync(path.join(root,'效果预览',name+'.png'),buf);
   return PNG.sync.read(buf);
 };
 const readScene=async (mode,s,name)=>{
   const img=await snap(name),rect=await getBox(),state=await proof();
   assert.equal(state.skin,s);assert.equal(state.mode,mode);
   assert.equal(state.scene.count,342);assert.equal(state.scene.status.length,58);
   assert.equal(state.scene.lamps.length,96);assert.equal(state.scene.links,6);
   assert.ok(state.scene.stable);assert.equal(state.layerCount,343);
   const pixel=(x,y)=>{
     const px=Math.floor(rect.x+x*rect.w/1920),py=Math.floor(rect.y+y*rect.h/1054);
     const offset=(py*img.width+px)*4;return Array.from(img.data.subarray(offset,offset+3));
   };
   const signal=(x,y)=>{
     const [r,g,b]=pixel(x,y);
     if(g-r>58&&g-b>15)return 'green';
     if(r-g>58&&r-b>46)return 'red';
     if(r>95&&r<226&&b-r<54&&g>=r&&b>=g)return 'gray';
     return [r,g,b].join('/');
   };
   const lamps=[signal(1047,181),signal(528,387),signal(960,503)];
   const expected={normal:['green','green','green'],alarm:['red','red','red'],lost:['red','red','gray']}[mode];
   assert.deepEqual(lamps,expected,'A列水浸、A-05、B-09 灯色 '+s+'/'+mode+' '+lamps);
   assert.equal(state.scene.status.filter(r=>r[2]==='失联').length,mode==='lost'?1:0);
   assert.equal(state.scene.status.filter(r=>r[2]==='漏水').length,mode==='normal'?0:1);
   assert.equal(state.scene.overlays.length,mode==='lost'?1:0);
   if(mode==='lost')assert.deepEqual(state.scene.overlays[0],[924,487]);
   assert.equal(state.scene.lamps.find(r=>r[0]===924&&r[1]===487)[2],mode==='normal'?'0':'1');
   assert.equal(state.scene.kpi.length,8);assert.equal(state.scene.values.length,6);assert.equal(state.scene.matrix.length,12);
   assert.equal(state.scene.kpi[0],'37.82 kW');
   assert.equal(state.scene.matrix[0],'230.80');
   assert.ok(state.scene.values[0].includes('47.32'));
   for(const [x,y] of [[840,540],[49,150],[120,48]]){
      const [r,g,b]=pixel(x,y);
      assert.ok(s==='day'?r>160&&g>175&&b>195:r<80&&g<110&&b<170,JSON.stringify({s,x,y,r,g,b}));
   }
   evidence.push({skin:s,mode,lamps,position:[+rect.w.toFixed(2),+rect.h.toFixed(2)],stage:state.stageId});
   return state;
 };
 try{
   await page.goto(url);await ready('lost');
   await page.evaluate(()=>{
     const frame=document.querySelector('iframe[data-key=vi]'),doc=frame.contentDocument;
     window.__original=[frame,doc,doc.querySelector('canvas'),JSON.stringify(frame.contentWindow.viInput.model)];
   });
   const first=await readScene('lost','night','01-深蓝联动');
   log('载入原工程，342 个控件、96 个状态灯、58 个状态文本、8 张指标卡和 12 个三相数值');
   await skin('day');const second=await readScene('lost','day','02-浅色联动');
   assert.equal(first.stageId,second.stageId);
   assert.deepEqual({...first.scene,skin:'day'},second.scene);
   await sample('normal');await readScene('normal','day','03-浅色正常');
   await sample('alarm');await readScene('alarm','day','04-浅色告警');
   await skin('night');await readScene('alarm','night','05-深蓝告警');
   await sample('normal');await readScene('normal','night','06-深蓝正常');
   log('两套皮肤 × 三种工况，18 次灯位截图取色全部符合预期。通信失联时覆盖旧停机灯');
   await sample('lost');
   const buttonDefs=await vi.evaluate(el=>el.contentWindow.viInput.model.children[0].children.map(x=>x.attrs).filter(a=>a.moduleJson?.moduleName==='按钮').map(a=>({x:a.x,y:a.y,w:a.width,h:a.height,name:a.moduleJson.children[1].attrs.text})));
   assert.deepEqual(buttonDefs.map(b=>b.name),['机房总览','A 列头柜','B 列头柜','A 列空调','B 列空调','机房环境','UPS 监测']);
   const where=(b,rect)=>({x:rect.x+b.x*rect.w/1920,y:rect.y+b.y*rect.h/1054,width:b.w*rect.w/1920,height:b.h*rect.h/1054});
   const b2=where(buttonDefs[1],await getBox());
   await page.mouse.click(b2.x+b2.width/2,b2.y+b2.height/2);await page.locator('#bt-tip').waitFor({state:'visible'});
   assert.match(await page.locator('#bt-tip').innerText(),/机房总览/);
   await pick('#bt-link');await skin('day');assert.equal(await page.locator('html').getAttribute('data-layout'),'side');
   await pick('#bt-link');assert.equal(await page.locator('html').getAttribute('data-layout'),'top');
   log('原导航按钮给出本地提示，关闭联动布局可固定侧栏，开启后恢复自动排版');
   await tab('alarm');const a=f('alarm');
   await a.locator('tbody tr[data-id]').first().waitFor({state:'visible'});
   await a.locator('[name=search]').fill('UPS');await a.locator('.search').click();
   await a.locator('tbody [title=确认]').first().click();
   const txt=f('ack').locator('textarea');await txt.click();await txt.fill('组态联动离线对照');
   await skin('night',true);assert.equal(await txt.inputValue(),'组态联动离线对照');
   await pick('#bt-modal [data-dismiss]');assert.equal(await a.locator('[name=search]').inputValue(),'UPS');
   await tab('vi');await ready('lost');await readScene('lost','night');
   await tab('overview');await f('overview').locator('#alarmChart canvas').first().waitFor({state:'visible'});
   await skin('day');await tab('vi');await ready('lost');await readScene('lost','day');
   log('在消息概况及告警弹窗换肤，切回原组态时主题同步，模拟工况和输入保持不变');
   await pick('#vi-focus');await ready();await snap('07-浅色专注');
   assert.equal(await page.locator('html').getAttribute('data-focus'),'on');
   await skin('night');await snap('08-深蓝专注');
   await f('vi').locator('#room').click({position:{x:20,y:30}});
   await page.keyboard.press('Escape');assert.equal(await page.locator('html').getAttribute('data-focus'),'off');
   for(const [width,height] of [[1024,610],[1093,614],[1280,720],[1366,768],[1536,864],[1688,918],[1920,1080]]){
     await page.setViewportSize({width,height});
     for(const k of ['night','day']){
       await skin(k);await ready();const rect=await getBox();
       assert.ok(rect.x>=-1&&rect.y>=-1&&rect.y+rect.h<=height+1&&rect.x+rect.w<=width+1);
       for(const btn of buttonDefs){
         const r=where(btn,rect),label=btn.name;
         assert.ok(r&&r.width>0&&r.x>=-1&&r.x+r.width<=width+1&&r.y+r.height<=height+1,JSON.stringify({width,height,k,label,r}));
       }
       const usable=await page.evaluate(()=>[...document.querySelectorAll('.bt-tool [data-choice],.vi-rail button')].every(b=>{
         const r=b.getBoundingClientRect();return r.height>0&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
       }));
       assert.ok(usable,'窗口控件被遮挡 '+width+'/'+k);
     }
   }
   log('7 档窗口宽度下深浅两套均等比显示，7 个页内按钮和切换入口均在可视区域内');
   await page.setViewportSize({width:1536,height:864});
   for(let i=0;i<20;i++)await skin(i%2?'day':'night');
   await ready('lost');const end=await proof();
   assert.equal(first.stageId,end.stageId);assert.deepEqual({...first.scene,skin:'day'},end.scene);
   assert.ok(await page.evaluate(()=>{
     const [f,d,c,model]=window.__original;
     return f===document.querySelector('iframe[data-key=vi]')&&d===f.contentDocument&&c===d.querySelector('canvas')&&model===JSON.stringify(f.contentWindow.viInput.model);
   }));
   await page.reload();await ready('lost');assert.equal((await proof()).skin,'day');
   log('连续切换 20 次，iframe、Konva 舞台、画布均保留，原模型完全一致，刷新记住外观');
   assert.deepEqual([...new Set(errors)],[]);assert.deepEqual(requests,[]);assert.deepEqual(files,[]);assert.deepEqual(popups,[]);
   log('浏览器离线运行，无外站请求、弹出窗口、下载或控制台异常');
   if(process.env.LOG_DIR)fs.writeFileSync(path.join(process.env.LOG_DIR,engine.name()+'-evidence.json'),JSON.stringify(evidence,null,2));
 }catch(e){
   console.error(String(e.message).slice(0,488),e.stack?.split('\n').slice(-3).join('\n').slice(0,320),errors.slice(0,3));
   if(process.env.LOG_DIR)await page.screenshot({path:path.join(process.env.LOG_DIR,engine.name()+'-error.png')});process.exitCode=1;
 }finally{await b.close()}
})();
