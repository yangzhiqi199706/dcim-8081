/* Local VIBuilder host. Sensor records and display transforms stay in memory. */
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import Konva from 'konva';
import {Stage,Layer} from 'react-konva';
import SvgBackground from 'vi-page/SvgBackground';
import PreviewElement from 'vi-page/PreviewElement';
import PreviewDeal from 'vi-page/PreviewDeal';
import {findFirstHtmlOverlayIndex} from 'vi-page/layerOrder';
import {computePreviewStageDimensions} from 'vi-page/previewViewport';
import {isIndustrialWidgetClass} from 'vi-page/industrialWidgets';
import './scene.css';
import {makeFrames,paintShape,paintBackdrop,inspectPaint,verifyFrame} from './display.js';

const input=window.viInput,raw=input.model;
const ref=document.documentElement,host=document.querySelector('#room');
const view=createRoot(host),stRef=React.createRef();
const {width:W,height:H}=raw.attrs;
const layer=raw.children[0].children;
const first=findFirstHtmlOverlayIndex(layer.map(item=>item.attrs));
const background=layer.find(n=>n.attrs.id==='canvasBackground').attrs.fill;
const stable=[],live=[];
layer.forEach(({attrs:q},i)=>{
  if(!q.moduleJson)return;
  const shape={...q,__layerIndex:i,__aboveHtmlOverlay:first>=0&&i>first};
  (q.moduleJson.attrs.dataKey?.length||isIndustrialWidgetClass(q.moduleJson.children[0].className)?live:stable).push(shape);
});
const sample=makeFrames(live);
let {skin,mode}=input,serial=0,styleVersion=0,renderCount=0;
const norm=new Map(),cache=new Map();
const task=()=>({data:[],code:100});
const contents=kind=>{
  if(norm.has(kind))return norm.get(kind);
  const record={code:100,data:sample(kind)};
  const current=PreviewDeal.PreviewDeal(live,task(),record,task(),task(),task(),task(),task(),[],{});
  if(!Array.isArray(current)||current.length!==live.length)throw new Error('Invalid VIBuilder data batch');
  const shapes=[...stable,...current];
  verifyFrame(shapes,kind);
  norm.set(kind,shapes);
  return shapes;
};
function scene(){
  const k=mode+'/'+skin;
  if(!cache.has(k)){
    const original=contents(mode);
    const items=original.map(o=>paintShape(o,skin));
    cache.set(k,{items,bg:paintBackdrop(background,skin),report:inspectPaint(original,items,skin,mode)});
  }
  return cache.get(k);
}
function link(shape){
  const label=shape.moduleJson.children.find(o=>o.className==='Text')?.attrs.text;
  if(label)parent.Preview.notify('“'+label+'”保留原导航位置，本次样板只载入机房总览。');
}
const nudge=()=>render(true);
function Room({size,data}){
  return <Stage ref={stRef} width={size.width} height={size.height} scaleX={size.scalex} scaleY={size.scaley}
    className="canvasStage" style={{width:size.width+'px',height:size.height+'px',overflow:'hidden'}}>
    <Layer>
      <SvgBackground backgroundUrl={data.bg} width={W} height={H}/>
      {data.items.map(s=><PreviewElement key={s.id} id={s.id} layerIndex={s.__layerIndex}
        aboveHtmlOverlay={s.__aboveHtmlOverlay} shapeProps={s} wheight={size.height} wwidth={size.width}
        wscale={size.scalex} wscaley={size.scaley} onhandleResize={nudge} onSwitchPage={link}
        isSwiper={false} useSlaveId={false}/>)}
    </Layer>
  </Stage>
}
let signature='',lastSize;
Konva.pixelRatio=Math.min(2.5,Math.max(1.5,devicePixelRatio||1));
function render(force=false){
  const w=ref.clientWidth,h=ref.clientHeight;
  if(w<2||h<2){signature='';return;}
  const key=[skin,mode,w,h].join('/');
  if(!force&&signature===key)return;
  const width=Math.min(w,h*W/H);
  const size=computePreviewStageDimensions(W,H,width,width*H/W);
  const data=scene();
  signature=key;lastSize=size;
  host.style.width=size.width+'px';host.style.height=size.height+'px';
  flushSync(()=>view.render(<Room size={size} data={data}/>));
  renderCount++;
  host.dataset.mode=mode;host.dataset.skin=skin;
  host.dataset.count=String(data.items.length);host.dataset.ready='true';
  host.setAttribute('aria-label',input.title+' · '+input.scenes[mode]);
}
function show({skin:next,mode:nextMode,layout},seq){
  if(seq!==undefined&&seq<styleVersion)return;
  if(seq!==undefined)styleVersion=seq;
  if(next)skin=next;
  if(nextMode&&input.scenes[nextMode])mode=nextMode;
  ref.dataset.skin=skin;ref.dataset.mode=mode;
  if(layout)ref.dataset.layout=layout;
  ref.dataset.version=String(styleVersion);
  const id=++serial;
  render();
  requestAnimationFrame(()=>{if(serial===id)render()});
}
window.previewApply=show;
window.previewResize=()=>render();
window.viProof=()=>{
  const st=stRef.current;
  return {skin,mode,renderCount,styleVersion,staticCount:stable.length,dynamicCount:live.length,
    scene:scene().report,layerCount:st?.getLayers()[0].getChildren().length,
    stageId:st?._id,native:Konva.version,size:lastSize,original:[W,H]};
};
window.viScene=next=>show({mode:next});
new ResizeObserver(()=>render()).observe(ref);
window.addEventListener('resize',()=>render());
show(input,0);
