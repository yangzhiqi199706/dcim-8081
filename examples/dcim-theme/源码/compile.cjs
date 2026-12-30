// 从本机 VIBuilder 代码中构建离线页面需要的渲染器。只读原工程，禁用服务端入口。
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [viDir,outDir]=process.argv.slice(2);
const vi=path.resolve(viDir),pg=path.join(vi,'src','Page'),esbuild=require('esbuild');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function fragment(text,from,to){
  const a=text.indexOf(from),b=text.indexOf(to,a+from.length);
  if(a<0||b<0)throw Error('PreviewElement 源码已变化，需要复核 '+from+' / '+to);
  return text.slice(a,b);
}
// 只取该画布使用的 Image、Text、Rect、kpiCard 和 dataMatrix 路径。
// 保留文字/图片叠层、状态、工控渲染和时间逻辑，导出包排除设备命令、外链和无关对话框。
function previewElement(file){
  const raw=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
  const header=[
    'import React,{useRef,useState,Fragment,useEffect} from "react";',
    'import {Group,Rect} from "react-konva";',
    'import {Html} from "react-konva-utils";',
    'import {isArming, armingUrl} from "./armingControl";',
    'import {buildPromotedRectStyle, computeElementHtmlZIndex} from "./layerOrder";',
    'import {inlineConnectionNotice} from "./sensorPresentation";',
    'import {actionSurface, overlayProps} from "./previewActions";',
    'import {t} from "../i18n";',
    'import TextBox from "./TextBox";',
    'import PreviewImage from "./PreviewImage";',
    'import IndustrialWidgetView, {EnhancedRectView,FormattedDataTextView,StatusBadgeView} from "./IndustrialWidgetRenderer";',
    'import {INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES,hasEnhancedRectStyle,isIndustrialWidgetClass} from "./industrialWidgets";',
    'import {hasCustomUnitStyle} from "./dataEnhancements";',
    'import {isTextBoxShape} from "./textBoxModel";',
    'import {arePreviewElementPropsEqual} from "./previewElementMemo";',
    'import {isFrameActive,subscribeFrameActivity} from "./frameActivity";'
  ].join('\n');
  return [
    header,
    fragment(raw,'const PreviewElement =','const isGifPath ='),
    fragment(raw,'const actionChild = getFirstModuleChild(shapeProps.moduleJson);','const activateElement = event =>'),
    'const dealClick=()=>onSwitchPage?.(shapeProps);const activateElement=()=>{if(hasInteractiveClick)dealClick()};',
    fragment(raw,'const htmlLayerProps = overlayProps(', 'return (\n        <Fragment>\n            {shapeProps && <Group'),
    'const getcalculateDays=()=>"";',
    fragment(raw,'return (\n        <Fragment>\n            {shapeProps && <Group',"if (Ele === 'leakRope')"),
    "if(Ele==='Image'){const type='';",
    fragment(raw,'if (type || aboveHtmlOverlay) {','if (isGifPath(img.attrs.image)) {'),
    'return <PreviewImage key={i} width={img.attrs.width} height={img.attrs.height} imgSRC={img.attrs.image}/>; }',
    fragment(raw,'} else if (isIndustrialWidgetClass(Ele)) {',"} else if (Ele === 'setpointRegulator') {"),
    '} else {',
    fragment(raw,'const safeAttrs = sanitizeKonvaAttrs(Ele, img.attrs);','{isDataDetailsOpen && activeDetailConfig'),
    '</Fragment>);};',
    'export default React.memo(PreviewElement,arePreviewElementPropsEqual);'
  ].join('\n');
}
const plugin={name:'vi-local-runtime',setup(b){
  b.onResolve({filter:/^vi-page\//},a=>({path:path.join(pg,a.path.slice(8)+'.js')}));
  b.onResolve({filter:/\/config\/endpoints$/},()=>({path:'offline',namespace:'endpoints'}));
  b.onResolve({filter:/\/Assets\/httpsend$/},a=>{console.log('已隔离预览通信依赖',path.basename(a.importer));return {path:'disabled',namespace:'no-service'}});
  b.onLoad({filter:/.*/,namespace:'no-service'},()=>({contents:"export default Object.freeze({});"}));
  b.onLoad({filter:/.*/,namespace:'endpoints'},()=>({contents:"export const mainApiBase='';"}));
  // 背景已是图层首节点。移除这个原本无效的 zIndex，避免 React-Konva 挂载时报警。
  b.onLoad({filter:/[\\/]SvgBackground\.js$/},a=>({contents:fs.readFileSync(a.path,'utf8').replace(/zIndex=\{-10000\}/g,''),loader:'jsx',resolveDir:pg}));
  b.onLoad({filter:/[\\/]PreviewElement\.js$/},a=>({contents:previewElement(a.path),loader:'jsx',resolveDir:pg}));
}};
(async()=>{
  const r=await esbuild.build({
    absWorkingDir:vi,entryPoints:[path.join(__dirname,'scene.jsx')],bundle:true,platform:'browser',charset:'utf8',
    nodePaths:[path.join(vi,'node_modules')],outdir:outDir,loader:{'.js':'jsx','.jsx':'jsx','.woff':'dataurl','.svg':'dataurl','.png':'dataurl'},
    define:{'process.env.NODE_ENV':'"production"'},minify:true,legalComments:'inline',format:'iife',
    target:['chrome110','firefox115'],logLimit:4,metafile:true,plugins:[plugin]
  });
  const native={};
  for(const file of Object.keys(r.metafile.inputs)){
    if(file.startsWith("src/")){
      if(/(?:httpsend|config\/endpoints|PreviewApp|DesignerApp|commandPassword|axios)/i.test(file))throw Error('意外的通信或管理依赖 '+file);
      native[file]=hash(path.resolve(vi,file));
    }
  }
  const deps=Object.fromEntries(['konva','react','react-dom','react-konva','react-konva-utils','use-image'].map(n=>[n,JSON.parse(fs.readFileSync(path.join(vi,'node_modules',n,'package.json'))).version]));
  fs.writeFileSync(path.join(outDir,'native.json'),JSON.stringify({compiler:esbuild.version,deps,native},null,2));
  console.log('本地 VIBuilder 源码输入',Object.keys(native).length,'份，React',deps.react,'Konva',deps.konva);
})().catch(e=>{console.error(e.message.slice(0,620));process.exitCode=1});
