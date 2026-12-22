# VIBuilder 组态开发导览与温度云图合并记录

2026-12-16 · 本地基线 `guosongliu` / `06b46353`。下文路径相对 `wwwroot/`。本次保留当前分支的设计器、预览器、接口和部署配置，从 12 月 15 日的 VIBuilder 工程移入两款温度云图、图标和测试。

## 从需求定位代码

| 要改的功能 | 入口 | 需要一起核对的地方 |
| --- | --- | --- |
| 启动、设计与预览切换 | `src/index.js`、`src/appMode.js` | 默认进设计器，有值的 type 或 swiper 参数进入预览。入口按需加载，当前主文件为 DesignerApp.js。 |
| 组件库、图标、分类、收藏与拖入 | `src/Page/ItemBox.js`、`Data/BasicComponents.json`、`paletteCategories.js`、`paletteIcons.js` | 基础、工业、监控、图表、资产、门禁六类。定义文件现有 51 项，含旧组件。按 className 和 name 或 kind 查找。 |
| 选中、框选、组合、吸附、对齐、锁定、复制、撤销与重做 | `src/Page/DesignerApp.js`、`DesignerRibbonToolbar.js`、`ConElement.js` | React 管理形状列表，Konva 处理画布节点和变换。拖动后检查实际节点位置、imagesRef 和历史快照是否一致。 |
| 尺寸、文本、数据源、设备参数、事件和批量替换 | `InspectorPanel.js`、`ElementAttr.js`、`InterfaceProperties.js` | 属性编辑通过 onChange 回传新形状。多选修改和单选编辑分别测试。 |
| 工业面板、仪表、趋势、数据详情、告警、视频、机柜资产、容量与门禁 | `ConElement.js`、`PreviewElement.js`、`SetChart.js` | 设计和运行分别渲染。涉及历史、告警、实时值时检查刷新依赖和多数据源。 |
| 页面、模板、图片、导入导出、远端同步 | `DesignerApp.js`、`src/setupProxy.js`、`server/local-api-routes.js` | 设计器将 Stage 和当前形状合并序列化。文件接口有 imgData、savePage、saveTpl、export、exportAll、exportImport 和 remoteSync 系列。现场需核对实际接口提供方。 |
| 服务地址、数据请求与多语言 | `public/runtime-endpoints.js`、`src/config/endpoints.js`、`src/Assets/httpsend.js`、`src/i18n/` | 主业务、本地文件和视频接口分开。页面资源用相对路径，新增文案放在字典。 |

表中省略目录的前端组件均在 `src/Page/` 下。

## 一张页面怎样显示实时数据

1. 设计时由 ItemBox 读取组件定义并解析语言标记。DesignerApp 接收拖入的组件，ConElement 绘制，ElementAttr 编辑选中组件。保存时以 Stage 中的形状 ID 对应当前形状，保留 moduleJson。
2. PreviewApp 按页面名读取 imgData，临时预览可读本机 stageJson。它将静态形状和有数据的形状分队列，先静态后动态。排查透明叠图遮挡时先看所属队列，再看层级。
3. `src/Assets/dataSource.js` 按 sourceHost 汇总设备、分发请求并取回对应响应。请求走 httpsend。云图在运行时使用 GetDevCommandListKey，编辑器还会读取 GetDeviceListKey。
4. `previewIncrementalRender.js` 选择本轮依赖的形状，PreviewDeal 将响应转为显示数据，再由 PreviewElement 渲染。新控件若只实现设计器，会在预览中缺失。若漏掉刷新依赖，首次显示后可能不再更新。

## 常规与异形温度云图

在「基础组件」中选择「温度云图」或「异形温度云图」。默认尺寸 720 × 386，网格 24 × 12。可绑定环境、柜前、柜后、上中下层、送风、回风八个图层。先选设备和格子，再点温度参数。批量绑定可按设备或参数编号排列，先预览再应用。同一云图只允许一个数据源。

| 数据 | 用途 |
| --- | --- |
| `moduleJson.children[0].className` | 两款均为 thermalMap，子节点 attrs.name 分别为 thermalMap 和 thermalFree。 |
| `moduleJson.attrs.temperatureMap` | 保留 version 1。freeform 启用异形，outline.rings 记录外框与孔洞，areas 记录分区，另有透明度、色标、走道和超时设置。 |
| `moduleJson.attrs.dataKey[]` | 每个点保留设备、命令 ID、命令类型、参数名、协议、单位、数据源、图层与相对坐标 u/v。调整网格后检查重叠和越界。 |
| `moduleJson.attrs.thermalSamples` | PreviewDeal 在预览副本上生成的读数，按绑定顺序对应。诊断时核对命令标识、原始值、单位、在线状态和时间。 |

`src/Page/thermal/` 内各模块的职责如下。

- **ThermalEditor、PointList、bindings、selection** 管理选格、点表过滤、顺序布点、替换、移动、本层或全部解绑和撤销。
- **OutlineEditor、outline** 负责直线、斜墙、弧线、挖空、边界检查与墙体阻隔。已有常规图可在设置里升级，保留绑定。轮廓排除已有测点时需要先移动测点或修改轮廓。
- **model** 负责默认值、坐标、单位和数据质量。默认 120 秒超时。失效值不参与插值，实测值与模拟值应区分。
- **field、ThermalMap** 负责分区内计算、走道模拟、配色、透明叠加、色标、悬停和图层切换。有效测点少于三个或共线时仅显示实测格。界面文案和设备名称匹配规则在 `src/i18n/dictionaries/thermal.js`。

## 验证与现场边界

服务器只读核对目录为 `/dcim/admin/localhost_8086/wwwroot/public/VIBuilder`。8086 实际响应、目录文件与本地旧交付包的 index.html、static/thermal/index-TNI54QKK.js 分别同哈希。该核对仅说明这两份文件一致。当前合并版未发布。

在 wwwroot 下用 PowerShell 复验。本次环境为 Node 24，仓库自带的依赖中缺 bcryptjs，已按 package-lock.json 校验并补齐本机 3.0.3。新检出时应先核对该依赖。测试和构建直接调用 Node，避免本机 npm 启动 cmd.exe 时的 EACCES。

~~~powershell
node scripts/check-no-cjk.js
node --test tests/*.test.mjs
$env:CI='true'
node node_modules/react-scripts/scripts/test.js --watchAll=false --runInBand
Remove-Item Env:CI
$env:NODE_OPTIONS='--openssl-legacy-provider --max-old-space-size=6144'
$env:PUBLIC_URL='/VIBuilder'
$env:GENERATE_SOURCEMAP='false'
node node_modules/react-scripts/scripts/build.js
if ($LASTEXITCODE -eq 0) { node scripts/patch-service-worker.js }
~~~

- 152 套 Jest 测试共 779 项、云图专项 27 项均通过。生产构建通过，原有两个正则控制字符警告和一个循环内函数警告仍在。
- 本地浏览器模拟验证了轮廓、弧墙、孔洞透明、绑定、解绑恢复和保留 18 个绑定切换款式。整站构建产物用模拟命令同时绘制了 24.5 ℃ 和 32.1 ℃，第二次轮询自动更新为 25.6 ℃ 和 33.2 ℃。
- 尚未用真实设备和现场页面做保存、重开与连续刷新验收。后续可先用页面副本检查底图对齐、旧点位、离线提示、分层显示和跨墙隔离，再决定发布。
