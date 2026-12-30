// 只转换本页面的视觉属性。点位引用、where 规则、图层顺序、位置与设备状态不随主题改动。
const power=[{p:37.82,u:[230.8,231.2,230.4],i:[59.8,57.2,57.3]},
             {p:31.64,u:[231.7,230.5,231.3],i:[49.2,48.1,48.4]}];
const env=[[22.64,47.32],[23.15,48.72],[22.86,46.69],[23.41,47.08],[22.73,46.88],[23.05,47.61]];
const clone=v=>JSON.parse(JSON.stringify(v));
const known=k=>String(k).trim().toUpperCase();
const dataKeys=q=>{
  const {dataKey,dataMatrix}=q.moduleJson.attrs;
  return [...(dataKey||[]),...(dataMatrix?.rows.flatMap(r=>r.cells.map(c=>c.dataKey))||[])];
};
export function makeFrames(sources){
  const refs=sources.flatMap(dataKeys);
  const locate=(name,test,field)=>sources.filter(s=>s.moduleJson.moduleName===name&&test(s)&&dataKeys(s)[0]?.name===field)
      .sort((a,b)=>a.x-b.x).map(r=>dataKeys(r)[0].key);
  const meters=locate('KPI 指标卡',()=>true,'主用系统有功功率P');
  const therm=locate('KPI 指标卡',()=>true,'温度');
  const water=locate('立体状态灯',()=>true,'水浸漏水异常');
  const a=locate('立体状态灯',s=>s.y<400,'停机异常'),b=locate('立体状态灯',s=>s.y>400,'停机异常');
  // 原总览首列是 02，A 列止于 15，B 列止于 17。按原控件反查设备，样例不改绑定。
  if(meters.length!==2||therm.length!==6||a.length!==14||b.length!==16||water.length!==2)throw Error('Unexpected cabinet layout');
  const a05=a[5-2],b09=b[9-2];
  function value(d,mode){
    const key=d.key,name=d.name;
    if(d.type==='1'){
      if(name==='温度')return env[therm.indexOf(key)][0];
      if(name==='湿度')return env[therm.indexOf(key)][1];
      const meter=power[meters.indexOf(key)];
      if(name==='主用系统有功功率P')return meter.p;
      const phase='abc'.indexOf(name.slice(-1));
      if(phase>=0&&meter)return meter[name.includes('电压')?'u':'i'][phase];
      throw Error('Unexpected analogue binding '+name);
    }
    if(mode!=='normal'){
      if(name==='水浸漏水异常'&&key===water[0])return 1;
      if(name==='停机异常'&&(key===a05||key===b09))return 1;
      if(name==='空调通信状态异常'&&key===b09&&mode==='lost')return 1;
    }
    return 0;
  }
  return mode=>{
    const records=new Map();
    for(const d of refs){
      const id=d.key+'/'+d.cmdtype;
      if(!records.has(id))records.set(id,{DevID:d.key,CommandType:d.cmdtype,ProtocolCode:'LOCAL',LastReceiveData:{}});
      records.get(id).LastReceiveData[d.name]=String(value(d,mode));
    }
    return [...records.values()];
  };
}
const txt={
 '#EEF6FF':'#172F52','#ADC9EE':'#405F86','#AEC8EB':'#456287',
 '#D1E4FF':'#284669','#D8ECFF':'#35587D','#99A9BF':'#687C95',
 '#50DDFF':'#145AC7','#34E5A2':'#047656','#FF485B':'#C3213A','#97A4B8':'#576B82'
};
const header={
 '#08143B':'#E9F2FF','#0E2460':'#ECF5FF','#163982':'#DAEBFF',
 '#1A4596':'#E8F3FF','#102C6D':'#F7FBFF','#0B1F52':'#E4EFFF',
 '#2858B0':'#8AB2EA','#3586E8':'#548DE2','#8DF0FF':'#386DD6',
 '#C8F8FF':'#649BEE','#53C7FF':'#84B6FF','#47DCFF':'#296ADD'
};
const memo=new Map();
function paintSvg(url,bar){
  if(!url?.startsWith('data:image/svg+xml;base64,'))return url;
  if(memo.has(url))return memo.get(url);
  const svg=atob(url.slice(url.indexOf(',')+1));
  const themed=bar?svg.replace(/#[0-9a-fA-F]{6}/g,name=>header[known(name)]||name)
    :svg.replace(/<rect\b[^>]*>/gi,r=>r
       .replace('fill="#0B1F44"','fill="#F4F8FF"')
       .replace('fill="#00714d" fill-opacity=".24" stroke="#20ed9c" stroke-opacity=".38"','fill="#DDF6ED" stroke="#B6E6D6"')
       .replace('fill="#445973" fill-opacity=".24" stroke="#9bacc1" stroke-opacity=".38"','fill="#E6EBF2" stroke="#C8D2E1"'));
  const out=themed===svg?url:'data:image/svg+xml;base64,'+btoa(themed);
  memo.set(url,out);
  return out;
}
export function paintBackdrop(value,skin){
  if(skin!=='day')return value;
  const attrs=JSON.parse(value.slice(7));
  return 'techbg:'+JSON.stringify({...attrs,startColor:'#F4F8FF',midColor:'#EEF4FC',endColor:'#E2ECF9',gridColor:'#5489CA',gridOpacity:0.042,crosshairEnabled:false});
}
export function paintShape(raw,skin){
  if(skin!=='day')return raw;
  const name=raw.moduleJson.moduleName;
  if(name==='图例灯')return raw;
  const shape=clone(raw),m=shape.moduleJson,style=m.attrs;
  const selected=name==='按钮'&&!shape.clickEvnt?.length;
  for(const {className,attrs:q} of m.children){
    if(className==='Text'){
      q.fill=name==='按钮'?(selected?'#FFFFFF':'#24528B'):txt[known(q.fill)]||q.fill;
      if(name==='文本'&&shape.y===11)q.fill='#123E83';
    }else if(name==='按钮'){
      q.fill=selected?'#1C63D5':'#FFFFFF';q.stroke=selected?'#1C63D5':'#B9D0ED';
    }else if(name==='方形'){
      const accent=q.width<=6;
      q.fill=accent?'#226ADA':(shape.y>264&&shape.y<530?'#F4F8FF':'#FFFFFF');
      q.stroke=accent?'#226ADA':(shape.y>264&&shape.y<530?'#D8E3F4':'#CDDBF0');
    }else if(name==='页眉背景'||name==='通信中断指示'||name==='立体状态灯'){
      q.image=paintSvg(q.image,name==='页眉背景');
    }
  }
  if(style.kpiCard)style.kpiCard.valueColor='#145ECA';
  if(style.dataMatrix)Object.assign(style.dataMatrix,{headerBg:'#E7F0FF',headerColor:'#264F88',
      bgColor:'#FFFFFF',stripeColor:'#F5F8FD',borderColor:'#D4E0F2',textColor:'#155BBD',labelColor:'#233F66'});
  if(style.dataMatrix)for(const row of style.dataMatrix.rows){
    for(const cell of row.cells)cell.color=({'#50DDFF':'#095EB8','#C8E7FF':'#224D84'})[known(cell.color)]||cell.color;
  }
  return shape;
}
const at=s=>s.moduleJson.children[0].attrs;
export function verifyFrame(list,kind){
  if(list.length!==342||new Set(list.map(v=>v.id)).size!==342)throw Error('Missing or duplicated VIBuilder shape');
  if(!['normal','alarm','lost'].includes(kind))throw Error('Unexpected scene');
}
export function inspectPaint(original,themed,skin,mode){
  const signature=list=>list.map(a=>[a.id,a.x,a.y,a.width,a.height,a.rotation,a.scaleX,a.scaleY,a.clickEvnt,
    a.__layerIndex,a.__aboveHtmlOverlay,a.moduleJson.attrs.where,dataKeys(a),a.moduleJson.children.map(c=>c.attrs.text)]);
  if(JSON.stringify(signature(original))!==JSON.stringify(signature(themed)))throw Error('A binding, rule or geometry changed');
  const of=t=>themed.filter(a=>a.moduleJson.moduleName===t);
  const status=of('状态文本').map(a=>[a.x,a.y,at(a).text]);
  const gradient=source=>atob(source.split(',')[1]).match(/<radialGradient[\s\S]+?<\/radialGradient>/)?.[0];
  const lamps=of('立体状态灯').map(a=>{
    const q=a.moduleJson.attrs,which=q.where.find(r=>gradient(r.statusSelectColor)===gradient(at(a).image));
    return [a.x,a.y,which?.conditionNum??'?'];
  });
  const overlays=of('通信中断指示').filter(a=>atob(at(a).image.split(',')[1]).includes('<rect')).map(a=>[a.x,a.y]);
  const matrix=of('多点数据矩阵')[0].moduleJson.attrs.dataMatrix;
  return {count:themed.length,stable:true,status,lamps,overlays,
    kpi:of('KPI 指标卡').map(a=>a.moduleJson.attrs.kpiCard.displayValue??a.moduleJson.attrs.kpiCard.value),
    values:of('数据文本').map(a=>at(a).text),matrix:matrix.rows.flatMap(row=>row.cells.map(c=>c.displayValue??c.value)),
    links:themed.filter(s=>s.clickEvnt?.length).length,skin,mode};
}
