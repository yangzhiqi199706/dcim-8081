# VIBuilder `guosongliu` 分支合并更新记录（2026-12-30）

## 1. 合并概览

- **源分支**：`origin/guosongliu`（`5d51397da`）
- **目标分支**：`main`（基线 `dc9698686` → 合并提交 `d4a792160`）
- **变更规模**：共 **3** 个功能/修复提交，涉及 **215** 个文件（`+17,631` 行 / `-1,407` 行）
- **包含提交**：
  1. `9cf8e013b` — `feat(vibuilder): integrate local controls, event arming and preview themes on main`
  2. `e1433bdcb` — `fix(vibuilder): authenticate device command lookups and stop on rejection`
  3. `5d51397da` — `接收独立组态联动样板，修正 8086 部署入口版本号并保留新版编辑器`

---

## 2. 新增组件与工具速览

| 类别 | 名称 | 组件标识 / 入口 | 核心能力 | 主要文件 |
| --- | --- | --- | --- | --- |
| 页面模板 | 布防撤防按钮 | `armingControl: true`（左侧「页面模板」） | 按按钮独立编号绑定告警事件，支持预览态布撤防与自定义按钮底图/文字样式 | `wwwroot/src/Page/armingControl.js`<br>`wwwroot/src/Page/ArmingAppearance.js` |
| 资产组件 | 三维机房 | `blenderRoom`（左侧「资产与三维」） | 离线加载内置 `DC01.glb` 或站内/内嵌 `.glb` 模型，按三维节点绑定设备与最多 8 个实时测点 | `wwwroot/src/Page/BlenderRoom/*`<br>`wwwroot/public/Images/room3d/DC01.glb` |
| 画布工具 | 漏水绳 / 定位漏水绳 | `leakRope`（顶部工具栏「编辑」） | 画布折线绘制、双击编辑折点与平移线段；定位绳支持多段米数配置、接头拖动校准与漏水点米数定位 | `wwwroot/src/Page/LeakRopeView.js`<br>`wwwroot/src/Page/leakRope.js`<br>`wwwroot/src/Page/locatingRope.js`<br>`wwwroot/src/Page/ropeRoute.js` |
| 监控分析 | 故障时间线 | `faultTimeline`（左侧「环境与监控」） | 将时间窗口内的告警触发/确认/恢复事件与最多 6 路模拟量/开关量历史曲线同轴对齐回放 | `wwwroot/src/Page/operations/FaultTimeline.js`<br>`wwwroot/src/Page/operations/timeline.js` |
| 监控分析 | 能耗增幅排行 | `energyRanking`（左侧「环境与监控」） | 支持昨日 / 近 7 天 / 近 30 天及环比 / 同比电表能耗增幅排行与逐日双柱明细弹窗 | `wwwroot/src/Page/operations/EnergyRanking.js`<br>`wwwroot/src/Page/operations/energy.js` |

---

## 3. 分模块详细更新内容

### 3.1 事件布撤防与预览联动换肤

- **事件布撤防**：
  - 左侧「页面模板」新增受保护的「布防撤防」模板（禁止误删），每次拖入或复制均拥有独立按钮 ID，互不串绑；
  - 选中后右侧属性面板提供「事件」绑定区（内嵌 `/arming-control.html?editor=1&controlId=...`）与「按钮与文本框」样式区（宽高、文字、字体、颜色、对齐、四向内边距、底色、边框、圆角、本地图片上传底图）；
  - 本地文件接口 `savePage` 请求自动附加当前登录会话 `token`（`wwwroot/src/Assets/httploadnode.js`），配合 8086 服务端完成按钮归属核验与删除释放。
- **预览联动换肤**：
  - 新增 `PreviewAppearance.js`、`previewAppearanceModel.js`、`previewAppearance.css`，支持 **跟随系统（`follow`）/ 保持原始（`original`）/ 固定深色（`night`）/ 固定浅色（`day`）** 四种模式；
  - 支持与 8086 管理平台 `DcimAppearance` 顶栏联动及同主机跨端口 `postMessage` 主题同步；无宿主外壳时在独立预览右下角展示主题选择器，偏好按来源、路径与页面标题隔离存储；
  - 采用 `WeakMap` 只读显示适配层重绘常规底板、文字与图表默认刻度色，**不回写组态页面 JSON**，严格保留自定义系列色、阈值色、实时告警色及图片底图原貌；
  - 同源管理平台 `iframe.x-iframe` 内嵌预览支持按可用区域等比居中缩放（`previewViewport.js`）。
- **离线联动换肤样板**：
  - 新增 `examples/dcim-theme/源码/`（含 `build.py`、`compile.cjs`、`bridge.js`、`display.js`、`scene.jsx`、`verify.cjs`、`verify-themes.cjs` 等）与配套说明文档 `docs/VIBuilder-事件布撤防与联动换肤.md`、`docs/VIBuilder-独立仓库与8086联动验证-20261230.md`。

### 3.2 三维 Blender 机房（`blenderRoom`）

- **离线 GLB 安全校验**：内置 `DC01.glb` 示例模型，支持切换站内 `Images/room3d/*.glb` 或本地导入内嵌 `.glb`（内嵌上限 `2MB`、站内上限 `32MB`）；`inspectGlb` 与 `THREE.LoadingManager` 强制拦截外部纹理 URI、路径穿越及远程 Draco/Meshopt/BasisU 依赖，确保 100% 离线可用。
- **可视化绑点工作台（`BlenderRoom/Editor.js`）**：自动解析模型中 `DCIM_*` 节点或 `extras.dcimId` 清单，支持按数据源筛选设备并勾选最多 8 个实时测点（可指定主展示测点），对模型替换后失效的孤立绑定提供提醒与一键清理。
- **预览态交互与容错（`BlenderRoom/View.js`、`scene.js`、`samples.js`）**：支持正交相机旋转/缩放、一键俯视/复位、三维投影浮动标签防重叠、状态统计筛选、点击聚焦与详情抽屉；告警状态严格由 DCIM `GetAlarmListKey` 活动告警驱动；WebGL 不可用或 `webglcontextlost` 时自动平滑降级为二维设备卡片视图，卸载时完整释放 GPU 资源。

### 3.3 手绘漏水绳与分段定位漏水绳（`leakRope` / `locatingRope`）

- **绘制与走线编辑**：顶部工具栏「编辑」新增「漏水绳」与「定位漏水绳」绘制入口，支持左键连续落点、`Shift` 水平/垂直锁定、`Backspace` / `Ctrl+Z` 撤点、双击或回车收笔；画布双击已绘漏水绳可拖动折点、平移整段线段、`+` 插入折点或右键/Delete 删除折点，自动重算局部包围盒与旋转缩放坐标。
- **定位校准与告警联动**：定位漏水绳支持配置多段物理米数（逗号分隔，最多 100 段）、反向计距、绳上编号接头沿路径拖拽校准及长度核对开关；支持按状态点原始值（正常/漏水/断绳）或关联距离点 DCIM 实时活动告警渲染漏水脉冲点与 `#段号 · 米数` 标签。
- **旧组件兼容**：修复旧版 `leakWater` 在非定位模式（`ropePos === '2'`）下按整条湿接点告警标红显示，不再误算米数偏移。

### 3.4 既有工业与资产组件的运维分析扩展

- **供电链路溯源（`topoNode` + `flowLine`）**：
  - 属性面板新增 `PowerEditor.js`，支持将拓扑节点配置为电源（`supply`）、断路器（`breaker`）、汇流点（`junction`）或双路负载（`loadNode`），按电压阈值（`V/mV/kV`）或状态码配置带电判据，并为 `flowLine` 配置 A/B 支路、起止节点端口与接线确认；
  - 预览态新增 `PowerTracePanel`（`PowerTrace.js`、`powerGraph.js`），点击任一供电节点即可高亮关联供电路径、检测环路/多源冲突/测点过期/时间偏斜，并实时展示双路供电结论（双路正常 / 单路 A / 单路 B / 双路失电 / 待核实）。
- **蓄电池单体横向比对（`cellArray`）**：
  - 支持开启电池组电压 / 内阻比对模式（`BatteryComparison.js`、`battery.js`），支持绑定充放电运行模式测点与采样一致性时间窗，实时计算组内中位数、最大偏差单体排行，并支持下钻查看单体与组中位数的 `1h / 24h / 7d` 历史对比曲线。
- **告警主从关联折叠（`alarmList`）**：
  - 属性面板新增 `CorrelationEditor`（`RelatedAlarms.js`、`correlation.js`），支持按主设备告警、从设备集合、从告警名称与时间窗配置关联规则，同站点验证通过后在预览态将衍生从告警折叠至主告警下展示处置建议，并支持一键打开 `FaultTimeline` 回放故障前后曲线。
- **机柜上架容量核查（`AssetCapacityOverview`）**：
  - 资产容量总览新增「上架核查」工作台（`RackCheckPanel.js`、`rackCapacity.js`），输入拟上架设备的 U 高、重量、功率与冷量需求并补充实测负载/余冷/双路核验后，自动按并发限流批量扫描范围内机柜，给出通过/待核实/不满足结论及连续空闲 U 位推荐。

### 3.5 图表与进度条 3D 立体视觉

- **立体样式开关（`DepthStyleSwitch.js`）**：柱状图、饼图、仪表盘、水球图属性面板统一接入「立体样式」开关，柱状图切换立体/平面样式时自动记忆上次选用的柱形（`barStylePatch`）。
- **渐变圆柱与立体柱图（`cylinderBar.js`）**：新增 `gradientCylinder`（渐变圆柱）并升级 `cylinder` 自定义渲染系列，支持横向/纵向、正负双向数值、自定义主柱色、自动或定高背景轨道柱，以及入场/呼吸/流光动画；未分组柱状图离线测点支持按分类轴独立着色提示。
- **3D 仪表盘（`depthGauge.js`）、3D 饼/环/玫瑰图（`depthPie.js`）、3D 玻璃水球图（`glassWaterBall.js`）与 3D 进度条**：内置默认仪表盘与柱状图升级为深色大屏高对比度配色与 3D 立体风格；`pieDepth` 支持 `4~60px` 厚度调节；水球图支持悬停显示测点别名提示（`waterBallTitle`）；`pueHtml` 未绑点时显示明确未绑点提示而非静默展示静态样例值。

### 3.6 设计器批量编辑、文本序列与检索工具

- **多选批量属性工作台（`BatchEditor.js`、`batchFunctions.js`、`batchGeometry.js`、`batchScope.js`）**：
  - 多选不同组件时顶部提供组件类型筛选胶囊，不改变画布选区即可单独批量修改某一类组件；
  - 提供统一的宽高/旋转（绕中心点保持视觉位置）/缩放批量输入与数据文本快捷单位/小数位面板；
  - 同类组件支持进入「批量功能配置」草稿模式，自动对比差异字段、支持复用参考组件事件/绑定/阈值规则，并在涉及控制指令、密码、设备范围等敏感字段时强制列出目标清单二次确认；
  - 支持 `microModule3D`、`blenderRoom`、`thermalMap` 多选批量修改场景与外观参数（`BatchSceneSettings.js`）。
- **静态文本序列与 Excel 粘贴填充（`BatchTextSeries.js`）**：多选静态文本框时支持按行优先或列优先阅读顺序自动生成递增编号（保留前导零），或直接粘贴 Excel 单列文本批量写入并实时预览变更。
- **批量换绑主机与全量测点清单（`BatchHostAttributes.js`、`bulkHostBinding.js`、`bindingInventory.js`）**：收敛 V3–V6 工业组件、图表副标题、告警筛选、故障时间线、供电节点的测点扫描与替换逻辑，数据源健康检查与设备替换弹窗支持跨站点快照并发读取且互不串站。
- **组合阵列复制与 Excel 列匹配（`designerAssist.js`、`DesignerAssistDialog.js`）**：阵列复制从单元素扩展为支持多选与组合整体阵列复制（自动重映射新副本 `groupId`），并支持粘贴 Excel 单列设备名或设备 ID 按顺序自动校验和匹配测点。
- **跨分类素材检索与交互细节（`ItemBox.js`、`paletteCategories.js`、`searchSelection.js`、`designerHistory.js`、`previewActions.js`）**：
  - 素材库搜索支持跨分类分组展示结果及 `DI` / `AI` / 电池 / 供电 / 上架等业务关键词别名匹配，支持 `Esc` 一键清空；
  - 查找控件批量选中时自动跳过锁定控件与含锁定成员的组合（`getSafeMatches`）；
  - 撤销/重做历史重构为独立快照栈（`createDesignerHistory`），合并连续方向键微移并完整同步画布背景、尺寸与 `alarmCatch` 设置；
  - 为自带内部交互的组件（如三维、轮播、表格、图表控制指令等）配置点击事件时，预览态自动渲染右上角独立触发按钮（`actionSurface === 'button'`），避免与组件内部拖拽/点击冲突。

### 3.7 性能优化、安全加固与部署修复

- **i18n 自动字典体积压缩（`pack-auto-dictionary.js`、`autoRuntime.json`、`i18n/index.js`）**：在 `prestart` / `prebuild` 自动提取中英共用的 `common` 词条并对超过 `4KB` 的大模板使用 deflate 压缩生成 `autoRuntime.json`（约 `182KB`，替代原 `~5.5MB` `auto.js` 直接打入前端包），运行时通过 `pako` 按需同步解压并缓存。
- **预览态性能优化（`PreviewDeal.js`、`previewDataBatch.js`）**：历史数据改为按图表实际绑定设备惰性解析，避免全量设备历史记录预解析开销；纯未绑点样例柱状图页面（`isSampleBarOnlyPreview`）跳过多余实时轮询。
- **设备控制指令鉴权与阻断（`e1433bdcb`，`PreviewElement.js`）**：预览态执行设备控制指令前，`GetDeviceDetailKey` 与 `GetServerListKey` 强制携带当前平台会话 `token`；查询失败或返回非 `100` 状态码时立即终止整批指令，且绝不向远端从机转发或向指令审计接口泄露会话 `token`。
- **8086 `/VIBuilder` 部署脚本与三维焦点修复（`5d51397da`）**：
  - 修复 `wwwroot/scripts/prepare-vibuilder-build.js` 重写 `index.html` 中 `runtime-endpoints.js?v=2` 时产生双 `?v=` 参数的问题，统一替换为基于主包哈希的单版本号；
  - 修复 `MicroModule3D/Viewport.js` 从视口内工具栏按钮切回画布时 `onBlur` 误断首次拖拽手势的问题。

---

## 4. 配套环境与部署注意事项

1. **0.22 / 8086 部署路径**：按项目强制规范，生产构建经 `prepare-vibuilder-build.js` 处理后唯一部署目标目录为 `/dcim/admin/localhost_8086/wwwroot/public/VIBuilder/`，通过 `/VIBuilder/index.html` 访问。
2. **8086 平台配套接口**：
   - 布撤防面板依赖管理平台根路径 `/arming-control.html`、`/arming-control.svg`、`ArmingControlKey` 接口及本地 API `savePage` 归属校验；
   - 能耗增幅排行依赖主后端 `GetEnergyHistoryKey`（`kind: 'meter'`）；
   - 联动换肤依赖宿主 `DcimAppearance` 或独立预览右下角主题选择器。

---

## 5. 审查与验证结果

| 验证项 | 执行命令 | 结果 |
| --- | --- | --- |
| 源码禁中文与乱码扫描 | `npm run check:no-cjk` | 通过（0 违规） |
| 中英字典键值对称性校验 | `zh-CN.js` / `en-US.js` 及 8 个新增子字典比对 | 通过（主字典 `3,115 / 3,115` 键对齐，子字典 0 缺失） |
| 前端 Jest 单元测试 | `react-scripts test --watchAll=false --runInBand` | 通过（**206 / 206** 套，**1,260 / 1,260** 项用例通过） |
| Node 服务端与算法测试 | `node --test server/*.test.js tests/*.test.mjs` | 通过（**39 / 39** 项用例通过） |
| 生产打包与 `/VIBuilder` 部署校验 | `npm run build && node scripts/prepare-vibuilder-build.js && node scripts/prepare-vibuilder-build.test.js` | 通过 |
