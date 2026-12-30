"""离线构建。只读取已交付的 B 样板、选中的 VIBuilder 工程和渲染源码。"""
import argparse,os,base64,hashlib,io,json,re,subprocess,tempfile,zipfile
from pathlib import Path
from collections import Counter
HERE=Path(__file__).resolve().parent
DEST=HERE.parent
REPO=HERE.parents[2]
VI=Path(os.environ.get('VI_ROOT',REPO/'wwwroot')).expanduser().resolve()
SQL_DIRS=[Path(os.environ['SQL_ROOT']).expanduser().resolve()] if os.environ.get('SQL_ROOT') else [
    REPO.parent/'软件开发', REPO.parent/'sql']
B_FILE=Path('修改更新8086/设计/2026-12-28 B方案实页样板/DCIM实页换肤样板.html')
BASE=next((p/B_FILE for p in SQL_DIRS if (p/B_FILE).is_file()),SQL_DIRS[0]/B_FILE)
ZIP=DEST/'assets'/'overview.zip'
TITLE='DCIM与VIBuilder联动换肤样板'
def txt(p):return p.read_text('utf-8-sig')
def sha(data):return hashlib.sha256(data).hexdigest()
def compact(v):return json.dumps(v,ensure_ascii=False,separators=(',',':'))
def once(s,a,b):
    if s.count(a)!=1: raise RuntimeError('B 样板结构已变化，需核对 '+a[:55])
    return s.replace(a,b)
def get_art(archive):
    blob=archive.read_bytes()
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        assert len(z.infolist())==1
        body=z.read(z.infolist()[0])
    j=json.loads(body.decode('utf-8-sig'))
    while isinstance(j,str):j=json.loads(j)
    assert j['className']=='Stage' and len(j['children'])==1
    assert [j['attrs'][k] for k in ('width','height')]==[1920,1054]
    layer=j['children'][0]['children']
    attrs=[o['attrs'] for o in layer if o['attrs'].get('moduleJson')]
    assert len(attrs)==len({a['id'] for a in attrs})==342
    assert len(layer)==343 and layer[0]['attrs']['id']=='canvasBackground'
    refs=[];kinds=[];links=0;layout=[]
    for i,a in enumerate(attrs):
        m=a['moduleJson'];q=m['attrs'];kinds.append(m['moduleName'])
        layout.append([i]+[a.get(k) for k in ('id','x','y','width','height','scaleX','scaleY','rotation')])
        if a.get('clickEvnt'):
            assert m['moduleName']=='按钮' and all(set(e)<={'weblink','openMode'} for e in a['clickEvnt'])
            links+=1
            # 在内存副本中把跳转指向本地提示，导出文件不携带实际入口。
            a['clickEvnt']=[{'previewOnly':True}]
        assert not a.get('commandPassword') and not m.get('clickEvnt')
        for c in m['children']:
            assert c['className'] in ('Image','Text','Rect','kpiCard','dataMatrix')
            if c['className']=='Image':
                assert c['attrs']['image'].startswith('data:image/svg+xml;base64,')
        refs+=q.get('dataKey',[])
        for row in q.get('dataMatrix',{}).get('rows',[]):refs.extend(x['dataKey'] for x in row['cells'])
    assert links==6 and len(refs)==232
    assert all(not r.get('src') for r in refs)
    distinct=len({(r['key'],r['cmdtype'],r['name']) for r in refs})
    devices=len({r['key'] for r in refs})
    assert (distinct,devices)==(122,44)
    # 仅接受内嵌的本工程素材，拒绝携带外部图像、可执行元素或站点地址。
    flat=compact(j)
    assert not re.search(r'https?://|(?:\d{1,3}\.){3}\d{1,3}|password|javascript:|<script',flat,re.I)
    svg=set(re.findall(r'data:image/svg\+xml;base64,([a-zA-Z0-9+/=]+)',flat))
    for item in svg:
        art=base64.b64decode(item).decode()
        assert not re.search(r'<script|onload=|(?:href|src)\s*=\s*["\x27](?:https?:|//)|foreignObject',art,re.I)
    return j,dict(project="overview.zip",archive_sha256=sha(blob),entry_sha256=sha(body),width=1920,height=1054,
        layout_sha256=sha(compact(layout).encode()),refs_sha256=sha(compact(refs).encode()),widgets=len(attrs),
        byType=dict(Counter(kinds)),bound= len(refs),uniquePoints=distinct,devices=devices,localLinks=links,svgAssets=len(svg))
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--reuse-renderer',action='store_true',help='从已校验的交付文件复用内嵌渲染器，不读取当前正在更新的 VIBuilder 代码')
    parser.add_argument('--project-zip',type=Path,default=os.environ.get('DEMO_ZIP',ZIP),help='Local compatible overview archive, or DEMO_ZIP')
    parser.add_argument('--base',type=Path,default=os.environ.get('B_SAMPLE',BASE),help='Local B sample HTML, or B_SAMPLE (SQL_ROOT selects the sibling repository)')
    parser.add_argument('--output-dir',type=Path,default=DEST,help='Local HTML and verification metadata directory')
    args=parser.parse_args()
    archive=args.project_zip.expanduser().resolve()
    base=args.base.expanduser().resolve()
    dest=args.output_dir.expanduser().resolve()
    if dest==HERE or HERE in dest.parents:
        parser.error('Choose an output directory outside the source tree')
    if not archive.is_file(): parser.error('Missing overview ZIP. Specify --project-zip or DEMO_ZIP.')
    if not base.is_file(): parser.error('Missing B sample. Specify --base, B_SAMPLE or SQL_ROOT.')
    if not (VI/'src/Page/PreviewElement.js').is_file(): parser.error('VI_ROOT must point to the VIBuilder wwwroot directory.')
    dest.mkdir(parents=True,exist_ok=True)
    metadata=dest/'来源清单.json'
    model,report=get_art(archive)
    html=txt(base)
    manifest={'input':report,'bSample':base.name,'b_sha256':sha(base.read_bytes())}
    script_tag='<script id="assets" type="application/json">'
    if args.reuse_renderer:
        old=json.loads(txt(metadata if metadata.is_file() else HERE/'来源清单.json'))
        tested=(dest/(TITLE+'.html')).read_bytes()
        if sha(tested)!=old['output']['sha256'] or report!=old['input'] or old['b_sha256']!=manifest['b_sha256']:
            raise RuntimeError('交付文件、组态或 B 版输入已变化，不能复用')
        existing=json.loads(tested.decode().split(script_tag,1)[1].split('</script>',1)[0])
        js,style=existing['viRuntime'],existing['viStyle']
        manifest['renderer']=old['renderer']
    else:
        with tempfile.TemporaryDirectory(prefix='dcim-vi-') as work:
            w=Path(work)
            subprocess.run(['node',str(HERE/'compile.cjs'),str(VI),work],check=True)
            js=txt(w/'scene.js');style=txt(w/'scene.css')
            manifest['renderer']=json.loads(txt(w/'native.json'))
    assert all(v not in js for v in ['CreateDeviceCommandSendKey','XMLHttpRequest','fetch('])
    start=html.index(script_tag)+len(script_tag)
    end=html.index('</script>',start)
    pkg=json.loads(html[start:end])
    pkg['theme']+='\n'+txt(HERE/'shell.css')
    pkg['page']['vi']={'file':'VIBuilder-local.html','body':'','cls':'','ht':'','css':[],'logic':''}
    pkg['viStage']=model
    # 只内嵌一张核对过的本地 PNG。示例拷贝在打开时创建，不覆盖原工程。
    bitmap_path='public/Images/dcim/bodybg.png'
    bitmap=(VI/bitmap_path).read_bytes()
    if sha(bitmap)!='b2212dbde676b7d90b03b8fa80dbeebc00aa9ce0b4a33a4389566f6d5f484089':
        raise RuntimeError('深色 PNG 底图已变化，请复核兼容示例')
    pkg['viBitmap']='data:image/png;base64,'+base64.b64encode(bitmap).decode('ascii')
    pkg['page']['viPhoto']={**pkg['page']['vi'],'file':'VIBuilder-local-photo.html'}
    manifest['bitmap']=dict(path=bitmap_path,sha256=sha(bitmap),bytes=len(bitmap),fallback='keep-original')
    pkg['viRuntime']=js
    pkg['viStyle']=style
    pkg['viScenes']={'normal':'设备通信正常，无模拟告警','alarm':'A 列漏水，A-05、B-09 停机','lost':'A 列漏水，A-05 停机，B-09 失联'}
    tail=html[end:]
    for old,new in [
        ("const paths={","const paths={\n    vi:'M12 3 2 8l10 5 10-5-10-5zM2 12l10 5 10-5M2 16l10 5 10-5',"),
        ("    overview:'M3 3h7v7H3z","    viPhoto:'M3 3h18v18H3zM3 17l5-5 4 4 4-5 5 6M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',\n    overview:'M3 3h7v7H3z"),
        ("const names={overview:","const names={vi:'示例机房总览',viPhoto:'图片底图示例',overview:"),
        ("const roots=['overview',","const roots=['vi','overview',"),
        ("const menu=[\n", "const menu=[\n    ['组态监控','vi',['vi','viPhoto']],\n"),
        ("({overview:'概况',","({vi:'组态',overview:'概况',"),
        ("!['confirmed','cleared','login'].includes(k)", "!['confirmed','cleared','login','viPhoto'].includes(k)"),
        ("const base=paneKey(k);","const base=paneKey(k),navBase=k==='viPhoto'?'vi':base;"),
        ("toggle('is-current',e.dataset.go===base)","toggle('is-current',e.dataset.go===navBase)"),
        ("String(e.dataset.go===base)","String(e.dataset.go===navBase)"),
        ("dcim.b-prototype.appearance.v1","dcim.b-vi-sample.appearance.v1"),
        ("let skin='day',linked=true","let skin='night',linked=true"),
        ("function newFrame(key,",txt(HERE/'bridge.js')+"\n  function newFrame(key,"),
        ("const p=page[key],st=prefs();","const p=page[key],st=prefs();\n    if(isViPage(key))return newViFrame(f,st);"),
        ("const doc=w.document,{key,params}=frame.context;","const doc=w.document,{key,params}=frame.context;\n    if(isViPage(key))return setupViFrame(w,frame);"),
        ("function setActive(k){","function setActive(k){markVi(k);"),
        ("['overview','alarm','orders'].forEach(makeTab);","addViTools();['overview','vi','viPhoto','alarm','orders'].forEach(makeTab);"),
        ("first!=='login')first='overview';","first!=='login'&&first!=='viPhoto')first='vi';")
    ]: tail=once(tail,old,new)
    prefix=once(html[:start],'<title>DCIM · B 方案｜现有页面换肤样板</title>','<title>DCIM · VIBuilder 机房总览联动换肤</title>')
    bundle=prefix+compact(pkg).replace('<','\\u003c')+tail
    out=dest/(TITLE+'.html')
    data=bundle.encode('utf8')
    manifest['output']={'filename':out.name,'sha256':sha(data),'bytes':len(data)}
    assert sha(archive.read_bytes())==report['archive_sha256'] and sha(base.read_bytes())==manifest['b_sha256']
    out.write_bytes(data)
    metadata.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n','utf8')
    print(out.name,len(data),'bytes',report['widgets'],'widgets',report['bound'],'bindings',report['uniquePoints'],'points')
if __name__=='__main__':main()
