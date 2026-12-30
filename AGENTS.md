# 项目记忆 - 组态设计 (react-moodboard)

> 本文档供下次启动 Codex 时快速回忆项目结构、约定与坑位。
> 上次更新：2026-05-22

---

## 1. 项目定位

一个浏览器端 **组态/可视化大屏设计器**，支持：
- 拖拽元素（基础组件 / 图表 / 模板）到画布
- 设置元素属性、绑定设备数据、配置点击事件
- 多选 / 组合 / 磁吸对齐 / 锁定 / 剪贴板 / 撤销重做
- 保存为页面或模板，预览模式（`?type=…`）下根据协议/历史/告警/参数数据动态渲染
- 多语言（zh-CN / en-US），源码不允许中文，全部走 i18n 字典

项目代号：`react-moodboard`（见 `wwwroot/package.json`）。

---

## 2. 目录结构（关键路径）

```
localhost_8081/                       # 仓库根
├── .Codex/                          # Codex 本地配置（agents / agent-memory / settings*.json）
├── .gitignore                        # 已忽略 build / node_modules / .env / *.bak 等
├── localhost_8086/                   # 备份位（untracked，旧版本副本）
└── wwwroot/                          # 实际前端 + 本地 API 服务
    ├── package.json                  # React 18 + Konva + ECharts + antd + MUI
    ├── .env                          # REACT_APP_APP_PORT=8081 / MAIN_API_PORT=8086 / VIDEO=18080
    ├── public/
    │   ├── index.html                # 主入口（title=组态设计）
    │   ├── login.html                # jQuery 登录页，POST /ZTLoginKey
    │   ├── runtime-endpoints.js      # 运行时注入 window.__RUNTIME_ENDPOINTS__
    │   ├── css/ js/                  # jquery-2.2.4.min.js / 公用样式
    │   └── Images/                   # dcim / icon / page / pagetpl / uploads / exports
    ├── scripts/
    │   └── check-no-cjk.js           # 源码内禁止 CJK 字符（字典除外）
    ├── server/
    │   ├── local-api.js              # 独立 Node 进程：node server/local-api.js（端口 8086）
    │   └── local-api-routes.js       # 6 个 POST 路由：见 §5
    └── src/
        ├── index.js                  # ReactDOM.createRoot -> <Home />
        ├── setupProxy.js             # dev: 把 /api/local/* 挂到本地路由
        ├── Assets/                   # http 工厂 + 公用样式
        │   ├── httpFactory.js        # createHttpClient（axios + nprogress + i18n 报错）
        │   ├── httpload.js           # 主 API 客户端（baseURL = mainApiBase）
        │   ├── httploadlocal.js      # 旧版本直接拼 :8086（保留以防）
        │   ├── httploadnode.js       # 本地 API 客户端（localApiBase）
        │   ├── httploadvideo.js      # 视频 API 客户端（:18080）
        │   ├── httpsend.js           # 统一出口：getData / getDataLocal / getDataVideo
        │   ├── imageDirectory.js     # 解析 nginx/apache 目录索引列文件
        │   └── style.css             # 主样式
        ├── config/
        │   └── endpoints.js          # 端口/URL 拼装，DEV 走 /api/local，PROD 拼 :8086
        ├── i18n/
        │   ├── index.js              # t() / setLocale / resolveI18nToken / localizeDeep
        │   └── dictionaries/         # zh-CN.js / en-US.js / auto.js (~5.5MB) / auto-extra.js
        └── Page/
            ├── Home.js               # 主画布（3631 行，单体 God Component）
            ├── ItemBox.js            # 左侧素材库 7 个 tab
            ├── ItemNav.js            # ItemBox 导航元数据
            ├── ToolList.js           # 顶部工具栏（撤销/复制/对齐…）
            ├── ConElement.js         # 设计态单个 Konva 节点
            ├── ElementAttr.js        # 右侧属性面板（2100 行，含 3 个 tab + 结构树）
            ├── ElementSvg.js         # SVG 形状渲染
            ├── SetChart.js           # ECharts 配置：仪表 / 饼 / 柱 / 折线 / 玫瑰 / 告警…
            ├── SvgBackground.js      # SVG 背景
            ├── PreviewElement.js     # 预览态节点（带跳转/视频/时间）
            ├── PreviewDeal.js        # 预览态数据处理（协议/历史/告警合并到 attrs）
            ├── PreviewGif.js / PreviewImage.js
            └── Data/
                ├── BasicComponents.json   # 基础组件库（93KB）
                ├── ScreenTemplate.json    # 大屏模板（27KB）
                ├── PageTemplate.json
                ├── GifImages.json
                └── tools.json             # 顶部工具栏元数据
```

代码体量：14731 行（不含 node_modules / dictionaries / 模板 JSON）。

---

## 3. 运行 / 构建

> ⚠️ 当前安装的 `react-scripts` 是 2.x（很老），Node ≥17 可能需 `NODE_OPTIONS=--openssl-legacy-provider`。

```bash
cd wwwroot

# 开发：8081 跑前端，setupProxy 把 /api/local/* 转发到 server/local-api-routes
npm start

# 单独跑本地文件 API（默认端口 8086，可被 LOCAL_API_PORT 覆盖）
npm run start:local-api

# 生产构建
NODE_OPTIONS=--openssl-legacy-provider node node_modules/react-scripts/bin/react-scripts.js build
# 或：node_modules/.bin/react-scripts build

# 提交前必跑：禁止源码出现中文
npm run check:no-cjk
```

端口约定（`.env` + `runtime-endpoints.js`）：
| 用途 | 端口 | 变量 |
|---|---|---|
| 前端 React | 8081 | `REACT_APP_APP_PORT` / `appPort` |
| 主业务后端（登录、Key 接口） | 8086 | `REACT_APP_MAIN_API_PORT` / `mainApiPort` |
| 本地文件 API | 8086（同主后端，挂在 `/api/local/*`） | `REACT_APP_LOCAL_API_BASE` / `localApiBase` |
| 视频 API | 18080 | `REACT_APP_VIDEO_API_PORT` / `videoApiPort` |

部署到生产时只需要修改 `public/runtime-endpoints.js`，无需重新打包。

### 3.1 0.22 VIBuilder 部署目标（强制）

> 用户已明确指定：后续所有针对 0.22 的 VIBuilder 前端、运行时配置、页面与资源部署，唯一目标目录是：
>
> `/dcim/admin/localhost_8086/wwwroot/public/VIBuilder/`

- 禁止将 VIBuilder 文件部署到 `/dcim/admin/localhost_8081/wwwroot/` 或其它旧目录。
- 部署前必须备份上述目标目录中将被替换的文件；部署后必须通过 `http://192.168.0.22:8086/VIBuilder/index.html` 验证。
- 页面 TXT、上传图片、模板和导出文件均以该目录下的 `Images/` 为准；排查本地 API 时不得混用 8081 旧目录的资源文件。

---

## 4. 关键约定（务必遵守）

### 4.1 离线运行（用户全局规则）
> 引入资源必须能在本地运行，例如 **ECharts 必须可离线**。
- 当前 ECharts 走 `import * as echarts from "echarts"`，依赖 `node_modules` 已入仓（package-lock.json 921KB）。
- **禁止**新引入 CDN / Google Fonts / 外部图床。如需图标统一放 `public/Images/icon/`。

### 4.2 源码禁止中文
- `scripts/check-no-cjk.js` 扫描 `src/ server/ scripts/`，正则 `[㐀-鿿豈-﫿]`、`�`、`[Ѐ-ӿ]`（西里尔疑似乱码）。
- 唯一豁免：`src/i18n/dictionaries/**`。
- 已有大量 `// Comment translated to English.` 形如占位，**改代码时不要再把中文注释写回去**，要写英文。

### 4.3 国际化
- 静态文案：`t('auto.k0333')` 或 `t('itemBox.myPages')`。
- 字典里值可写为 `'__i18n__.some.key'`，使用时 `resolveI18nToken(value)` 或 `localizeDeep(obj)` 解析。
- 默认 zh-CN，存在 `localStorage.app_locale`。

### 4.4 HTTP 出口统一走 `httpsend`
```js
import httpsend from '../Assets/httpsend';

httpsend.getData('GetXxxKey', { ... });        // 主后端 :8086
httpsend.getDataLocal('imgData', { action: 'upload', ... }); // 本地文件 API
httpsend.getDataVideo('api/...', { ... });     // 视频后端 :18080，自动带 access-token
httpsend.mainURL();  // 前端 base
httpsend.viewURL();  // 主后端 base，用于拼图片地址
```
URL 不要硬编码端口，统一用 `config/endpoints.js` 里的 `appBase / mainApiBase / videoApiBase / buildMainApiUrl(path)`。

### 4.5 登录
- `localStorage.wl` 是登录 token。空 token + 非预览模式 → 弹错并跳 `login.html`。
- `login.html` 用 jQuery，POST 到 `${MAIN_API_BASE}/ZTLoginKey`，成功后写 `localStorage.wl` 跳 `index.html`。

### 4.6 预览模式
URL 带 `?type=...` 即进入预览，跳过登录校验；带 `?swiper=...` 走轮播。`title` 参数控制标题。

---

## 5. 本地 API 路由（`server/local-api-routes.js`）

挂载基址：`/api/local`（dev 由 setupProxy；prod 由 `local-api.js` 直接 `app.listen`）。
所有 6 个路由都是 **POST**，返回 `{ code: 100|400, msg, data }`：

| 路由 | 作用 |
|---|---|
| `imgData` | 列目录 / 上传 / 系统素材（含 action: upload / system / page / template / export） |
| `saveTpl` | 保存模板 txt 到 `public/Images/pagetpl/` |
| `savePage` | 保存页面 txt 到 `public/Images/page/` |
| `export` | 导出页面到 `public/Images/exports/` |
| `upload` | 通用文件上传 |
| `exportImport` | 导入导出兼容入口 |

PUBLIC 根固定为 `wwwroot/public`，所有目录在缺失时会 `fs.mkdirSync(recursive: true)`。文件名经 `sanitizeName` 清洗，禁止路径穿越。

---

## 6. 画布架构要点（Home.js 心智模型）

> Home.js 体量 3631 行，是项目最大的"上帝组件"。改它之前先全文搜索 ref 名。

### 6.1 关键状态
- `images` / `imagesRef` — 画布上所有元素数组，**真正的单一来源**。
- `selectedId` / `selectedIds` — 单选 / 多选 ID 集合。
- `marqueeHoverIds` / `hoverElementIds` — 框选过程高亮 / 鼠标悬停高亮。
- `stageWidth` / `stageHeight` — 默认 1920×1080，受 `normalizeStageSize` 保护。
- `history` — 模块级数组（不是 state），用于撤销。
- 多拖 / 磁吸 / 剪贴板 都通过 `useRef` 管理避免重渲染。
- 剪贴板 key：`PAGE_DESIGNER_CLIPBOARD_KEY = 'page_designer_clipboard_v1'`（sessionStorage）。

### 6.2 已实现编辑器特性（F-系列）
出自 git 历史，可作排查/扩展参考：
- **F1** 磁吸对齐 + 参考线（画布主线 / 元素相邻边）
- **F2** 元素锁定（`draggable:false`，Ctrl+K / Ctrl+Shift+K）
- **F3** undo 重构（移除全局 historyStep）
- **F4** savePage 始终回写 imagesRef
- **F5** 模板/重置时清理多拖、磁吸、选中、hover
- **F6** 多选拖动跟随（精简）
- **F7** 组合 / 取消组合 + 按组扩展
- **F8** Ctrl+C/X/V 剪贴板
- **F9** 画布边界约束（`getBoundedDragPosition` / `getBoundedTransformerBox`）
- **F10** 顶栏 flex 拆分 topLeft / topCenter / topRight
- **F12** 切换页面 tab 闪烁动画
- **F13** 结构树（属性面板第三个 tab）+ hover 联动
- **F14** 柱状图自动排序（见 SetChart）
- **F15** 素材库 tab 拆分 基础/图表 + 缩略图悬停大图预览
- **F16** 图片选择弹窗悬停大图预览
- **F17** 二级弹窗可拖动 + 居中
- **F18** 鼠标悬停元素 / 组合显示边框
- **F19** 框选拖拽过程实时给相交元素绿色边框

### 6.3 多选拖动血泪史（修过 N 次）
- dragstart 必须用 **Konva 节点真实位置** 记录起点，不要读 imagesRef（可能未同步）。
- dragmove **用鼠标指针 delta 计算位移**（不用 react state，避免重渲染回拉）。
- 拖动期间禁用其它 setState；`useLayoutEffect` 仅对 `pendingPositions` 做 backstop。
- dragend **只 push 一次 history**。
- 操作前（复制/对齐/保存）必须先把 Konva 真实位置同步回 `imagesRef`，否则会错位。
- 复制组合时要**重新映射 groupId**，避免新旧成员留在同组。

如果你又在调多选/组合拖动 bug，先去看 `git log --oneline | grep '多选\|组合'`，几乎全是踩过的坑。

---

## 7. 图表（SetChart.js）

- 入口：`setChart.echart(images, selectedId, alarmData)`，遍历 DOM `.chart` 节点找匹配 image 并渲染。
- 渲染器：Firefox 用 `svg`，其它用 `canvas`（`isFirefox` 检测）。
- 所有 setOption 走 `safeSetOption`，强制 `animation: false`、`notMerge: true`、`silent: true`，避免抖动。
- 复用实例：`echarts.getInstanceByDom`，painter 类型不一致才 dispose 重建。
- 支持类型：`gauge / pie / bar / line / rose / alarm` 等，配置字段命名风格 `xxxSwitch === '2'` 表示开启。

---

## 8. Git 现状

- 当前分支：**`port-yf`**（远端：`origin/port-yf`，`origin/main`，`origin/your-feature`）。
- 未提交修改：`wwwroot/src/Page/ConElement.js`（M）以及一些副本/中文文件名的 D 项。
- 未跟踪：`localhost_8086/`（旧版本备份目录）。
- 提交规范（参考 `.Codex/settings.json` 历史）：
  - 提交模板：`feat(F##): xxx` / `fix(模块): xxx` / `refactor(F##): xxx`
  - 提交时常用 `git -c core.hooksPath=/dev/null commit -m '...'` 绕过本地 hook（注意 hook 可能就是 check-no-cjk）。

---

## 9. 常见任务速查

| 任务 | 起点文件 |
|---|---|
| 加新组件类型 | `Page/Data/BasicComponents.json` + `ConElement.js` 渲染逻辑 |
| 加图表类型 | `Page/SetChart.js`（switch by `chartInfo.cat`） |
| 改属性面板 | `Page/ElementAttr.js`（tab 切换看 `divTab`） |
| 调多选/组合 | `Page/Home.js` 搜 `multiDragRef / groupId / dragOffset` |
| 加 i18n key | `src/i18n/dictionaries/zh-CN.js` + `en-US.js`，组件里 `t('your.key')` |
| 加本地 API | `server/local-api-routes.js`，记得 dev 走 setupProxy、prod 走 local-api.js |
| 新增端口/服务 | `runtime-endpoints.js` + `config/endpoints.js` + `.env` 三处 |
| 改顶部工具栏 | `Page/Data/tools.json` + `Page/ToolList.js` |

---

## 10. 已知坑 / 待办

1. **node_modules 已入库**：历史遗留。`.gitignore` 注释说"如果后续要清理，单独开分支用 `git rm -r --cached`"。短期别动。
2. **`localhost_8086/` 目录**：根目录下旧版本副本，untracked，不要误改。
3. **副本/* 中文目录**：已 `D` 标记待提交清理。
4. **react-scripts 2.x**：升级到 5.x 风险大（大量 webpack 5 适配），暂时维持。
5. **`Home.js` 历史入口已收敛**：主入口 `src/index.js` 按运行模式按需加载 `DesignerApp.js` 与 `PreviewApp.js`，`Home.js` 已精简为指向 `DesignerApp` 的兼容重导出，核心设计器与图表/属性面板按职责模块化拆分。
6. **图片地址混用**：有 `mainApiBase` 拼接，也有 `Images/...` 相对路径，预览时注意拼装规则。
7. **`auto.js` 字典 5.5MB**：自动生成的翻译字典，不要手编辑，改 `zh-CN.js / en-US.js` 即可。
8. **导入页面 TXT 严禁含 UTF-8 BOM（`EF BB BF`）**：`Home.js` 双层 `JSON.parse` 遇首字符 `\uFEFF` 会抛异常并静默返回空画布；已在 `server/local-api-routes.js` 加入 `stripUtf8Bom()` 覆盖导入/读取/保存/导出，生成 ZIP 脚本仍须使用纯净无 BOM UTF-8。
9. **PreviewApp.js 统一层级与 HTML 覆盖层提升红线**：`PreviewApp.js` 已统一按原始画布顺序 `__layerIndex` 合并排序，并通过 `layerOrder.js` 将位于首个 HTML 覆盖层之上的 Konva 基础图元及 `thermalMap` 标记 `aboveHtmlOverlay` 提升至 HTML 层；生成工程包时仍须把 `headerBar`、`panelCard` 及背景外框置于前景元素之前，确保设计态与预览态层级一致、零遮挡。
10. **资产容量四色阶统一为 VIBuilder v2 标准**：`0–25% #44d560`（绿）/ `25–50% #17b8f4`（蓝）/ `50–75% #f3af2c`（黄）/ `75–100% #f42e2e`（红）/ `待核对 #64748b`，须显式写 `capacityScaleVersion: 2`，且主图例、弹窗图例、机柜卡、排行榜四处保持一致；`BasicComponents.json` 已扩容至 63 项（含工业组件 V5 6 件套与 V6 4 件套），禁止硬编码下标，须按 `className + name/kind` 检索。
11. **离线 HTML 小屏适配、防内卡溢出 & 预览构建前缀**：离线 HTML `#stage` 必须 `position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) scale(s)`（避免 flex 压窄裁切）并实测 `1366×768` 截图；所有 `.panel-body` 须采用 `display: flex; flex-direction: column; min-height: 0;`，内部子卡区（如 `.r3-left-split`、`.alarm-list`）严禁写死固定像素高度，须用 `flex: 1; min-height: 0;` 自适应，保证与外框底边至少留 `12px` 安全内距且经 Chrome 边界框审计零溢出；工况切换条置于 `#stage` 内右下角（`right: 36px; bottom: 28px`）严禁跨压外框底边；当前 `wwwroot/build` 为 `PUBLIC_URL=/VIBuilder`，无头浏览器验收须剥离 `/^\/VIBuilder(\/|$)/` 前缀且按 `multipart/form-data` 解析 `httpsend.getData` 请求。
12. **大屏标准字号 & 超多参数用「数据详情」按钮承接（强制）**：
    - **后续所有界面统一执行大屏远距可读字号标准（禁止压到 10–11px）**：KPI 主值 `30~31px Bold`（标题 `14~14.5px`、副指标 `13~13.5px`）、卡片区块主标题 `16px Bold`（徽章 `12px`）、数据矩阵（`dataMatrix`）`15px`、分路/单体卡（`cellArray`）编号 `13.5px` / 主值 `20~21px Bold` / 副值 `13px`、拓扑与遥信（`topoNode` / `signalGrid`）`13~14px`、告警统计条与图表数值 `13~15px`。
    - **参数过多严禁缩字硬塞**：当设备参数过多无法以标准字号在一张界面内完整展示时，主屏只聚焦核心态势与高频关键指标，并在页眉或区块右上角放置原生按钮（如「全部数据」/「更多参数」），配置原生点击事件 **「数据详情」（`dataDetails`，展示模式：`选择设备` / `选择参数`）**，点击后通过设备选项卡弹窗查看该设备的全部实时数据。
13. **UPS 与精密空调界面必须优先呈现真实工艺运行拓扑图（强制）**：
    - 严禁把 UPS 或精密空调的核心态势区做成机械平铺的 2×3 卡片网格，必须给出充裕画布宽度（`w ≥ 960px`）并用原生 `topoNode` + `flowLine`（`horizontal` / `vertical` / `custom` 折线与双向箭头）呈现真实工艺链路：
      - **UPS 运行拓扑**：上支路 `市电 ↱ 静态旁路 ↴ 关键负载`（L 型折线动态切换）、中干线 `市电三相输入 → 整流单元 → [DC母线T点] → 逆变单元 → 关键负载输出`、下支路 `[DC母线T点] ⇅ 正负双极蓄电池组`（双向充放电动态能流）。
      - **精密空调运行拓扑**：横向气路 `热通道/回风（橙红热风）→ 换热盘管/蒸发器（核心热交换）→ 室内风机阵列（冰蓝冷风）→ 送风/冷通道（青绿精密送风）` 与纵向冷源水路/制冷剂回路（冷冻水机型：`冷冻水供水&水阀 ↓ 换热盘管 ↓ 冷冻水回水&冷凝泵`；直膨机型：`压缩机/冷凝器 ↔ 蒸发盘管`）正交交叉呈现。
    - **原生 `flowLine` & `topoNode` 实操避坑红线**：
      - `flowLine` 必须使用 `pathPreset`（`'horizontal' | 'vertical' | 'lRightDown' | 'lDownRight' | 'zHorizontal' | 'zVertical' | 'custom'`）与相对坐标 `customPoints: "x1,y1; x2,y2; ..."`，禁止写 `mode: 'straight'`（会退化为水平直线）；支持 `arrowMode: 'none' | 'end' | 'start' | 'both'` 与 `rules[].reverse` 双向流向切换。
      - 纵向 `flowLine` 高度须 **`h ≥ 46px`**（推荐 `48~50px`），水平连线宽须 **`w ≥ 44px`**，避免箭头过大吞掉流动虚线杆身。
      - `topoNode` 宽 `194~232px` 时标题须控制在 **6~7 个中文字符以内**（因顶栏并排渲染图标 + 标题 + 状态胶囊，过长会触发 `…` 省略号截断），指标标签用 2~4 字短名确保双指标单行齐平。
      - **数据详情弹窗（`DataDetailsDialog`）**已原生支持「智能卡片 / 专业表格」双视图与异常置顶，超多参数设备直接用按钮绑定 `dataDetails` 事件承接即可。
14. **全站统一指挥舱页眉（`1920 × 88` · `标准页眉_1920x88.svg` · 强制规则）**：
    - **所有 VIBuilder 工程包与离线 HTML 预览必须 100% 使用同一套标准指挥舱页眉**（禁止在离线 HTML 中另写普通扁平横条页眉），统一底图与结构见 `AI8081/标准页眉_1920x88.svg`：
      - **矢量底图（`1920×88`）**：深蓝斜角指挥舱轮廓（`M0,0 H1920 V66 H1410 L1375,84 H545 L510,66 H0 Z`）、青色发光地平线、中央 `x=740..1180, y=81, h=3` 亮青聚光条、左右对称三道 45° 折线箭羽（左 `482..528` / 右 `1392..1438`）。
      - **左翼（`x: 22..468`）**：`40×40` 圆角青框矢量图标 + 两行站点/型号文字 + 实时状态胶囊（严禁越过 `x=470` 压盖左侧箭羽）。
      - **中央主冠（`x: 560..1360` 居中）**：`26px Bold #F5FAFF` 主标题 + `11.5px #6DC4FF` 大写英文副标题。
      - **右翼（严格起于 `x=1448`，避开右侧箭羽 `1392..1438`）**：`全部数据 ▸` 按钮（`x=1448, w=102, h=34`，`#123A7A` 底 + `#34E5B8` 青绿框，绑定 `dataDetails`）+ 时钟胶囊（`x=1558, w=182, h=34`）+ `返回总览`（`x=1748, w=100, h=34`）+ `⛶` 全屏按钮（`x=1858, w=34, h=34`）。
      - **离线 HTML 工况切换条禁入页眉**：任何离线预览的工况切换条必须悬浮在右下角（`bottom: 20px; right: 24px`），严禁塞入页眉遮挡左右箭羽。
15. **界面严禁单独判定告警，所有告警状态仅由关联 DCIM 实时告警驱动（强制规则）**：
    - 严禁前端/界面通过本地数值阈值（如风机转速 `= 0` / `<= 100 rpm`、温度 `>= 27℃`、漏水距离 `> 0`）或本地表达式（`statusOperator`/`statusTriggerValue`、`primaryThresholds` 标红、`signalGrid` 告警模式本地判等）自行判定或伪造告警。
    - 所有组件的告警状态（`cellArray.activeAlarm`、`signalGrid` 非 `running` 模式的 `activeAlarm`、`envSensorStrip.zone.alarm`、`leakDetectorBar.leakDetected` / `auxItems[].activeAlarm`、`alarmSummaryBar`、`alarmList` 及原生 `Text`/`leakWater`/`paoHtml`）一律只以关联的 **DCIM 实时告警（`GetAlarmListKey` 返回的活动告警）** 为唯一依据，统一经 `alarmListScope.js` 的 `hasBindingLiveAlarm()` 精确匹配 `DevId` + 测点名/告警名/`NotifyModeID`。
    - 仅展示运行工况（开机/关机、开启/关闭、交流/直流、备机/待机）时，直接展示 DCIM 协议返回的实时状态文字，无 DCIM 实时告警时严禁标红闪烁或显示「异常告警」；后续生成任何 VIBuilder 工程包时，`cellArray` 禁止写把停机/待机值标红的本地告警规则，`signalGrid` 用于纯运行状态展示时显式标注 `semanticMode: 'running'`，用于保护/告警状态展示时只绑点位由 DCIM 实时告警触发。
16. **设计新界面前必须先核验代码库可用组件清单并优先选用最佳专属组件（强制规则）**：
    - 每次承接新的设备监控/大屏界面设计任务前，**必须先核验** `wwwroot/src/Page/Data/BasicComponents.json`（当前 63 项）及 `industrialWidgets.js` / `industrialWidgetsV5.js` / `industrialWidgetsV6.js` 中已落地的全量组件与属性结构，禁止凭惯性只套用旧组件组合。
    - 优先按业务场景择优选用专属高阶组件：
      - **V6 高阶可视化（4 项）**：`dualArcGauge`（双环弧形表）、`comboBarLine`（柱线组合图，如温度柱+湿度折线同图）、`envRadarCard`（多维环境雷达图）、`spatialZoneMap`（空间分区微环境图）；
      - **热力云图 & 3D**：`thermalMap` / `thermalFree`（机房温度场云图）、`microModule3D`（3D 微模块）；
      - **V5 AI-Native（6 项）**：`navBar`、`alarmSummaryBar`、`pueGaugeCard`、`envSensorStrip`、`leakDetectorBar`、`trendKpiCard`；
      - **V3/V4 工业核心（11 项）**：`kpiCard`（`avg/max/min/countEq` 容错聚合 + `max/min` 自动展示极值来源测点）、`progressBar`、`dataMatrix`、`signalGrid`、`flowLine`、`topoNode`、`cellArray`、`deviceCard`、`tabPanel`、`headerBar`、`panelCard`；
      - **专项组件**：`setpointRegulator`（温湿度远程设定）、`cabinetAssets` + `assetCapacityChart`（资产容量 9 种图表）+ `assetKpiStrip`、`doorAttendance/StatusCard/RemoteControl/StatsChart`（门禁考勤 4 件套）、`pageCarousel`、`alarmList`。
    - 选用每个组件前同步核对对应 `normalize*Config` 的真实字段名与运行时行为（如 `variant`、`pathPreset`、`showExtremeSource`、DCIM 告警联动口径），确保设计态与预览态 100% 一致。

---

## 11. 速访问命令

```bash
# 看最近提交（F-系列特性 / 修复）
git log --oneline -30

# 全文搜（用 Grep 工具，不要直接 grep）
# - 找 i18n key 用法
# - 找 ref 名（multiDragRef / clipboardRef / snapGuideRef）
# - 找路由（POST /imgData 等）

# 提交前自检
cd wwwroot && npm run check:no-cjk
```

---

> 📌 **下次会话从这里开始**：先 `git status`、`git log --oneline -10`、读这份 AGENTS.md，
> 然后根据用户需求定位到对应章节（编辑器特性 → §6.2 / 图表 → §7 / API → §5）。

---

## 12. CLAUDE.md 原文归档

> 以下内容于 2026-07-12 从 `CLAUDE.md` 读取并追加，用于保留原 Claude Code 项目记忆。
> 本文件前文的 Codex 版说明仍作为当前执行主版本。

# 项目记忆 - 组态设计 (react-moodboard)

> 本文档供下次启动 Claude Code 时快速回忆项目结构、约定与坑位。
> 上次更新：2026-05-22

---

## 1. 项目定位

一个浏览器端 **组态/可视化大屏设计器**，支持：
- 拖拽元素（基础组件 / 图表 / 模板）到画布
- 设置元素属性、绑定设备数据、配置点击事件
- 多选 / 组合 / 磁吸对齐 / 锁定 / 剪贴板 / 撤销重做
- 保存为页面或模板，预览模式（`?type=…`）下根据协议/历史/告警/参数数据动态渲染
- 多语言（zh-CN / en-US），源码不允许中文，全部走 i18n 字典

项目代号：`react-moodboard`（见 `wwwroot/package.json`）。

---

## 2. 目录结构（关键路径）

```
localhost_8081/                       # 仓库根
├── .claude/                          # Claude 本地配置（agents / agent-memory / settings*.json）
├── .gitignore                        # 已忽略 build / node_modules / .env / *.bak 等
├── localhost_8086/                   # 备份位（untracked，旧版本副本）
└── wwwroot/                          # 实际前端 + 本地 API 服务
    ├── package.json                  # React 18 + Konva + ECharts + antd + MUI
    ├── .env                          # REACT_APP_APP_PORT=8081 / MAIN_API_PORT=8086 / VIDEO=18080
    ├── public/
    │   ├── index.html                # 主入口（title=组态设计）
    │   ├── login.html                # jQuery 登录页，POST /ZTLoginKey
    │   ├── runtime-endpoints.js      # 运行时注入 window.__RUNTIME_ENDPOINTS__
    │   ├── css/ js/                  # jquery-2.2.4.min.js / 公用样式
    │   └── Images/                   # dcim / icon / page / pagetpl / uploads / exports
    ├── scripts/
    │   └── check-no-cjk.js           # 源码内禁止 CJK 字符（字典除外）
    ├── server/
    │   ├── local-api.js              # 独立 Node 进程：node server/local-api.js（端口 8086）
    │   └── local-api-routes.js       # 6 个 POST 路由：见 §5
    └── src/
        ├── index.js                  # ReactDOM.createRoot -> <Home />
        ├── setupProxy.js             # dev: 把 /api/local/* 挂到本地路由
        ├── Assets/                   # http 工厂 + 公用样式
        │   ├── httpFactory.js        # createHttpClient（axios + nprogress + i18n 报错）
        │   ├── httpload.js           # 主 API 客户端（baseURL = mainApiBase）
        │   ├── httploadlocal.js      # 旧版本直接拼 :8086（保留以防）
        │   ├── httploadnode.js       # 本地 API 客户端（localApiBase）
        │   ├── httploadvideo.js      # 视频 API 客户端（:18080）
        │   ├── httpsend.js           # 统一出口：getData / getDataLocal / getDataVideo
        │   ├── imageDirectory.js     # 解析 nginx/apache 目录索引列文件
        │   └── style.css             # 主样式
        ├── config/
        │   └── endpoints.js          # 端口/URL 拼装，DEV 走 /api/local，PROD 拼 :8086
        ├── i18n/
        │   ├── index.js              # t() / setLocale / resolveI18nToken / localizeDeep
        │   └── dictionaries/         # zh-CN.js / en-US.js / auto.js (~5.5MB) / auto-extra.js
        └── Page/
            ├── Home.js               # 主画布（3631 行，单体 God Component）
            ├── ItemBox.js            # 左侧素材库 7 个 tab
            ├── ItemNav.js            # ItemBox 导航元数据
            ├── ToolList.js           # 顶部工具栏（撤销/复制/对齐…）
            ├── ConElement.js         # 设计态单个 Konva 节点
            ├── ElementAttr.js        # 右侧属性面板（2100 行，含 3 个 tab + 结构树）
            ├── ElementSvg.js         # SVG 形状渲染
            ├── SetChart.js           # ECharts 配置：仪表 / 饼 / 柱 / 折线 / 玫瑰 / 告警…
            ├── SvgBackground.js      # SVG 背景
            ├── PreviewElement.js     # 预览态节点（带跳转/视频/时间）
            ├── PreviewDeal.js        # 预览态数据处理（协议/历史/告警合并到 attrs）
            ├── PreviewGif.js / PreviewImage.js
            └── Data/
                ├── BasicComponents.json   # 基础组件库（93KB）
                ├── ScreenTemplate.json    # 大屏模板（27KB）
                ├── PageTemplate.json
                ├── GifImages.json
                └── tools.json             # 顶部工具栏元数据
```

代码体量：14731 行（不含 node_modules / dictionaries / 模板 JSON）。

---

## 3. 运行 / 构建

> ⚠️ 当前安装的 `react-scripts` 是 2.x（很老），Node ≥17 可能需 `NODE_OPTIONS=--openssl-legacy-provider`。

```bash
cd wwwroot

# 开发：8081 跑前端，setupProxy 把 /api/local/* 转发到 server/local-api-routes
npm start

# 单独跑本地文件 API（默认端口 8086，可被 LOCAL_API_PORT 覆盖）
npm run start:local-api

# 生产构建
NODE_OPTIONS=--openssl-legacy-provider node node_modules/react-scripts/bin/react-scripts.js build
# 或：node_modules/.bin/react-scripts build

# 提交前必跑：禁止源码出现中文
npm run check:no-cjk
```

端口约定（`.env` + `runtime-endpoints.js`）：
| 用途 | 端口 | 变量 |
|---|---|---|
| 前端 React | 8081 | `REACT_APP_APP_PORT` / `appPort` |
| 主业务后端（登录、Key 接口） | 8086 | `REACT_APP_MAIN_API_PORT` / `mainApiPort` |
| 本地文件 API | 8086（同主后端，挂在 `/api/local/*`） | `REACT_APP_LOCAL_API_BASE` / `localApiBase` |
| 视频 API | 18080 | `REACT_APP_VIDEO_API_PORT` / `videoApiPort` |

部署到生产时只需要修改 `public/runtime-endpoints.js`，无需重新打包。

---

## 4. 关键约定（务必遵守）

### 4.1 离线运行（用户全局规则）
> 引入资源必须能在本地运行，例如 **ECharts 必须可离线**。
- 当前 ECharts 走 `import * as echarts from "echarts"`，依赖 `node_modules` 已入仓（package-lock.json 921KB）。
- **禁止**新引入 CDN / Google Fonts / 外部图床。如需图标统一放 `public/Images/icon/`。

### 4.2 源码禁止中文
- `scripts/check-no-cjk.js` 扫描 `src/ server/ scripts/`，正则 `[㐀-鿿豈-﫿]`、`�`、`[Ѐ-ӿ]`（西里尔疑似乱码）。
- 唯一豁免：`src/i18n/dictionaries/**`。
- 已有大量 `// Comment translated to English.` 形如占位，**改代码时不要再把中文注释写回去**，要写英文。

### 4.3 国际化
- 静态文案：`t('auto.k0333')` 或 `t('itemBox.myPages')`。
- 字典里值可写为 `'__i18n__.some.key'`，使用时 `resolveI18nToken(value)` 或 `localizeDeep(obj)` 解析。
- 默认 zh-CN，存在 `localStorage.app_locale`。

### 4.4 HTTP 出口统一走 `httpsend`
```js
import httpsend from '../Assets/httpsend';

httpsend.getData('GetXxxKey', { ... });        // 主后端 :8086
httpsend.getDataLocal('imgData', { action: 'upload', ... }); // 本地文件 API
httpsend.getDataVideo('api/...', { ... });     // 视频后端 :18080，自动带 access-token
httpsend.mainURL();  // 前端 base
httpsend.viewURL();  // 主后端 base，用于拼图片地址
```
URL 不要硬编码端口，统一用 `config/endpoints.js` 里的 `appBase / mainApiBase / videoApiBase / buildMainApiUrl(path)`。

### 4.5 登录
- `localStorage.wl` 是登录 token。空 token + 非预览模式 → 弹错并跳 `login.html`。
- `login.html` 用 jQuery，POST 到 `${MAIN_API_BASE}/ZTLoginKey`，成功后写 `localStorage.wl` 跳 `index.html`。

### 4.6 预览模式
URL 带 `?type=...` 即进入预览，跳过登录校验；带 `?swiper=...` 走轮播。`title` 参数控制标题。

---

## 5. 本地 API 路由（`server/local-api-routes.js`）

挂载基址：`/api/local`（dev 由 setupProxy；prod 由 `local-api.js` 直接 `app.listen`）。
所有 6 个路由都是 **POST**，返回 `{ code: 100|400, msg, data }`：

| 路由 | 作用 |
|---|---|
| `imgData` | 列目录 / 上传 / 系统素材（含 action: upload / system / page / template / export） |
| `saveTpl` | 保存模板 txt 到 `public/Images/pagetpl/` |
| `savePage` | 保存页面 txt 到 `public/Images/page/` |
| `export` | 导出页面到 `public/Images/exports/` |
| `upload` | 通用文件上传 |
| `exportImport` | 导入导出兼容入口 |

PUBLIC 根固定为 `wwwroot/public`，所有目录在缺失时会 `fs.mkdirSync(recursive: true)`。文件名经 `sanitizeName` 清洗，禁止路径穿越。

---

## 6. 画布架构要点（Home.js 心智模型）

> Home.js 体量 3631 行，是项目最大的"上帝组件"。改它之前先全文搜索 ref 名。

### 6.1 关键状态
- `images` / `imagesRef` — 画布上所有元素数组，**真正的单一来源**。
- `selectedId` / `selectedIds` — 单选 / 多选 ID 集合。
- `marqueeHoverIds` / `hoverElementIds` — 框选过程高亮 / 鼠标悬停高亮。
- `stageWidth` / `stageHeight` — 默认 1920×1080，受 `normalizeStageSize` 保护。
- `history` — 模块级数组（不是 state），用于撤销。
- 多拖 / 磁吸 / 剪贴板 都通过 `useRef` 管理避免重渲染。
- 剪贴板 key：`PAGE_DESIGNER_CLIPBOARD_KEY = 'page_designer_clipboard_v1'`（sessionStorage）。

### 6.2 已实现编辑器特性（F-系列）
出自 git 历史，可作排查/扩展参考：
- **F1** 磁吸对齐 + 参考线（画布主线 / 元素相邻边）
- **F2** 元素锁定（`draggable:false`，Ctrl+K / Ctrl+Shift+K）
- **F3** undo 重构（移除全局 historyStep）
- **F4** savePage 始终回写 imagesRef
- **F5** 模板/重置时清理多拖、磁吸、选中、hover
- **F6** 多选拖动跟随（精简）
- **F7** 组合 / 取消组合 + 按组扩展
- **F8** Ctrl+C/X/V 剪贴板
- **F9** 画布边界约束（`getBoundedDragPosition` / `getBoundedTransformerBox`）
- **F10** 顶栏 flex 拆分 topLeft / topCenter / topRight
- **F12** 切换页面 tab 闪烁动画
- **F13** 结构树（属性面板第三个 tab）+ hover 联动
- **F14** 柱状图自动排序（见 SetChart）
- **F15** 素材库 tab 拆分 基础/图表 + 缩略图悬停大图预览
- **F16** 图片选择弹窗悬停大图预览
- **F17** 二级弹窗可拖动 + 居中
- **F18** 鼠标悬停元素 / 组合显示边框
- **F19** 框选拖拽过程实时给相交元素绿色边框

### 6.3 多选拖动血泪史（修过 N 次）
- dragstart 必须用 **Konva 节点真实位置** 记录起点，不要读 imagesRef（可能未同步）。
- dragmove **用鼠标指针 delta 计算位移**（不用 react state，避免重渲染回拉）。
- 拖动期间禁用其它 setState；`useLayoutEffect` 仅对 `pendingPositions` 做 backstop。
- dragend **只 push 一次 history**。
- 操作前（复制/对齐/保存）必须先把 Konva 真实位置同步回 `imagesRef`，否则会错位。
- 复制组合时要**重新映射 groupId**，避免新旧成员留在同组。

如果你又在调多选/组合拖动 bug，先去看 `git log --oneline | grep '多选\|组合'`，几乎全是踩过的坑。

---

## 7. 图表（SetChart.js）

- 入口：`setChart.echart(images, selectedId, alarmData)`，遍历 DOM `.chart` 节点找匹配 image 并渲染。
- 渲染器：Firefox 用 `svg`，其它用 `canvas`（`isFirefox` 检测）。
- 所有 setOption 走 `safeSetOption`，强制 `animation: false`、`notMerge: true`、`silent: true`，避免抖动。
- 复用实例：`echarts.getInstanceByDom`，painter 类型不一致才 dispose 重建。
- 支持类型：`gauge / pie / bar / line / rose / alarm` 等，配置字段命名风格 `xxxSwitch === '2'` 表示开启。

---

## 8. Git 现状

- 当前分支：**`port-yf`**（远端：`origin/port-yf`，`origin/main`，`origin/your-feature`）。
- 未提交修改：`wwwroot/src/Page/ConElement.js`（M）以及一些副本/中文文件名的 D 项。
- 未跟踪：`localhost_8086/`（旧版本备份目录）。
- 提交规范（参考 `.claude/settings.json` 历史）：
  - 提交模板：`feat(F##): xxx` / `fix(模块): xxx` / `refactor(F##): xxx`
  - 提交时常用 `git -c core.hooksPath=/dev/null commit -m '...'` 绕过本地 hook（注意 hook 可能就是 check-no-cjk）。

---

## 9. 常见任务速查

| 任务 | 起点文件 |
|---|---|
| 加新组件类型 | `Page/Data/BasicComponents.json` + `ConElement.js` 渲染逻辑 |
| 加图表类型 | `Page/SetChart.js`（switch by `chartInfo.cat`） |
| 改属性面板 | `Page/ElementAttr.js`（tab 切换看 `divTab`） |
| 调多选/组合 | `Page/Home.js` 搜 `multiDragRef / groupId / dragOffset` |
| 加 i18n key | `src/i18n/dictionaries/zh-CN.js` + `en-US.js`，组件里 `t('your.key')` |
| 加本地 API | `server/local-api-routes.js`，记得 dev 走 setupProxy、prod 走 local-api.js |
| 新增端口/服务 | `runtime-endpoints.js` + `config/endpoints.js` + `.env` 三处 |
| 改顶部工具栏 | `Page/Data/tools.json` + `Page/ToolList.js` |

---

## 10. 已知坑 / 待办

1. **node_modules 已入库**：历史遗留。`.gitignore` 注释说"如果后续要清理，单独开分支用 `git rm -r --cached`"。短期别动。
2. **`localhost_8086/` 目录**：根目录下旧版本副本，untracked，不要误改。
3. **副本/* 中文目录**：已 `D` 标记待提交清理。
4. **react-scripts 2.x**：升级到 5.x 风险大（大量 webpack 5 适配），暂时维持。
5. **Home.js 3631 行**：拆分计划尚未启动。
6. **图片地址混用**：有 `mainApiBase` 拼接，也有 `Images/...` 相对路径，预览时注意拼装规则。
7. **`auto.js` 字典 5.5MB**：自动生成的翻译字典，不要手编辑，改 `zh-CN.js / en-US.js` 即可。
8. **导入页面 TXT 严禁含 UTF-8 BOM（`EF BB BF`）**：`Home.js` 双层 `JSON.parse` 遇首字符 `\uFEFF` 会抛异常并静默返回空画布；已在 `server/local-api-routes.js` 加入 `stripUtf8Bom()` 覆盖导入/读取/保存/导出，生成 ZIP 脚本仍须使用纯净无 BOM UTF-8。
9. **PreviewApp.js 双队列渲染遮挡红线**：`PreviewApp.js` 先渲染 `imagesstatic`（静态 `Text/Rect/Image`、`curTime`、按钮、全屏、未绑点徽章、`cabinetAssets`、`assetCapacityChart`、`doorAttendance`），后渲染 `imagesdata`（`headerBar`、`panelCard` 等工业组件）。严禁把 `headerBar` 放于时钟/按钮之下、或把 `panelCard` 放于 `cabinetAssets`/`assetCapacityChart`/`doorAttendance` 之下，否则预览态会被完全遮挡；外框须用静态 SVG `Image` 或 Konva `Rect` 置于数组最前。
10. **资产容量四色阶统一为 VIBuilder v2 标准**：`0–25% #44d560`（绿）/ `25–50% #17b8f4`（蓝）/ `50–75% #f3af2c`（黄）/ `75–100% #f42e2e`（红）/ `待核对 #64748b`，须显式写 `capacityScaleVersion: 2`，且主图例、弹窗图例、机柜卡、排行榜四处保持一致；`BasicComponents.json` 已扩容至 59 项（含工业组件 V5 6 件套），禁止硬编码下标，须按 `className + name/kind` 检索。
11. **离线 HTML 小屏适配、防内卡溢出 & 预览构建前缀**：离线 HTML `#stage` 必须 `position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) scale(s)`（避免 flex 压窄裁切）并实测 `1366×768` 截图；所有 `.panel-body` 须采用 `display: flex; flex-direction: column; min-height: 0;`，内部子卡区（如 `.r3-left-split`、`.alarm-list`）严禁写死固定像素高度，须用 `flex: 1; min-height: 0;` 自适应，保证与外框底边至少留 `12px` 安全内距且经 Chrome 边界框审计零溢出；工况切换条置于 `#stage` 内右下角（`right: 36px; bottom: 28px`）严禁跨压外框底边；当前 `wwwroot/build` 为 `PUBLIC_URL=/VIBuilder`，无头浏览器验收须剥离 `/^\/VIBuilder(\/|$)/` 前缀且按 `multipart/form-data` 解析 `httpsend.getData` 请求。
12. **大屏标准字号 & 超多参数用「数据详情」按钮承接（强制）**：
    - **后续所有界面统一执行大屏远距可读字号标准（禁止压到 10–11px）**：KPI 主值 `30~31px Bold`（标题 `14~14.5px`、副指标 `13~13.5px`）、卡片区块主标题 `16px Bold`（徽章 `12px`）、数据矩阵（`dataMatrix`）`15px`、分路/单体卡（`cellArray`）编号 `13.5px` / 主值 `20~21px Bold` / 副值 `13px`、拓扑与遥信（`topoNode` / `signalGrid`）`13~14px`、告警统计条与图表数值 `13~15px`。
    - **参数过多严禁缩字硬塞**：当设备参数过多无法以标准字号在一张界面内完整展示时，主屏只聚焦核心态势与高频关键指标，并在页眉或区块右上角放置原生按钮（如「全部数据」/「更多参数」），配置原生点击事件 **「数据详情」（`dataDetails`，展示模式：`选择设备` / `选择参数`）**，点击后通过设备选项卡弹窗查看该设备的全部实时数据。
13. **UPS 与精密空调界面必须优先呈现真实工艺运行拓扑图（强制）**：
    - 严禁把 UPS 或精密空调的核心态势区做成机械平铺的 2×3 卡片网格，必须给出充裕画布宽度（`w ≥ 960px`）并用原生 `topoNode` + `flowLine`（`horizontal` / `vertical` / `custom` 折线与双向箭头）呈现真实工艺链路：
      - **UPS 运行拓扑**：上支路 `市电 ↱ 静态旁路 ↴ 关键负载`（L 型折线动态切换）、中干线 `市电三相输入 → 整流单元 → [DC母线T点] → 逆变单元 → 关键负载输出`、下支路 `[DC母线T点] ⇅ 正负双极蓄电池组`（双向充放电动态能流）。
      - **精密空调运行拓扑**：横向气路 `热通道/回风（橙红热风）→ 换热盘管/蒸发器（核心热交换）→ 室内风机阵列（冰蓝冷风）→ 送风/冷通道（青绿精密送风）` 与纵向冷源水路/制冷剂回路（冷冻水机型：`冷冻水供水&水阀 ↓ 换热盘管 ↓ 冷冻水回水&冷凝泵`；直膨机型：`压缩机/冷凝器 ↔ 蒸发盘管`）正交交叉呈现。
    - **原生 `flowLine` & `topoNode` 实操避坑红线**：
      - `flowLine` 必须使用 `pathPreset`（`'horizontal' | 'vertical' | 'lRightDown' | 'lDownRight' | 'zHorizontal' | 'zVertical' | 'custom'`）与相对坐标 `customPoints: "x1,y1; x2,y2; ..."`，禁止写 `mode: 'straight'`（会退化为水平直线）；支持 `arrowMode: 'none' | 'end' | 'start' | 'both'` 与 `rules[].reverse` 双向流向切换。
      - 纵向 `flowLine` 高度须 **`h ≥ 46px`**（推荐 `48~50px`），水平连线宽须 **`w ≥ 44px`**，避免箭头过大吞掉流动虚线杆身。
      - `topoNode` 宽 `194~232px` 时标题须控制在 **6~7 个中文字符以内**（因顶栏并排渲染图标 + 标题 + 状态胶囊，过长会触发 `…` 省略号截断），指标标签用 2~4 字短名确保双指标单行齐平。
      - **数据详情弹窗（`DataDetailsDialog`）**已原生支持「智能卡片 / 专业表格」双视图与异常置顶，超多参数设备直接用按钮绑定 `dataDetails` 事件承接即可。
14. **全站统一指挥舱页眉（`1920 × 88` · `标准页眉_1920x88.svg` · 强制规则）**：
    - **所有 VIBuilder 工程包与离线 HTML 预览必须 100% 使用同一套标准指挥舱页眉**（禁止在离线 HTML 中另写普通扁平横条页眉），统一底图与结构见 `AI8081/标准页眉_1920x88.svg`：
      - **矢量底图（`1920×88`）**：深蓝斜角指挥舱轮廓（`M0,0 H1920 V66 H1410 L1375,84 H545 L510,66 H0 Z`）、青色发光地平线、中央 `x=740..1180, y=81, h=3` 亮青聚光条、左右对称三道 45° 折线箭羽（左 `482..528` / 右 `1392..1438`）。
      - **左翼（`x: 22..468`）**：`40×40` 圆角青框矢量图标 + 两行站点/型号文字 + 实时状态胶囊（严禁越过 `x=470` 压盖左侧箭羽）。
      - **中央主冠（`x: 560..1360` 居中）**：`26px Bold #F5FAFF` 主标题 + `11.5px #6DC4FF` 大写英文副标题。
      - **右翼（严格起于 `x=1448`，避开右侧箭羽 `1392..1438`）**：`全部数据 ▸` 按钮（`x=1448, w=102, h=34`，`#123A7A` 底 + `#34E5B8` 青绿框，绑定 `dataDetails`）+ 时钟胶囊（`x=1558, w=182, h=34`）+ `返回总览`（`x=1748, w=100, h=34`）+ `⛶` 全屏按钮（`x=1858, w=34, h=34`）。
      - **离线 HTML 工况切换条禁入页眉**：任何离线预览的工况切换条必须悬浮在右下角（`bottom: 20px; right: 24px`），严禁塞入页眉遮挡左右箭羽。
15. **界面严禁单独判定告警，所有告警状态仅由关联 DCIM 实时告警驱动（强制规则）**：
    - 严禁前端/界面通过本地数值阈值（如风机转速 `= 0` / `<= 100 rpm`、温度 `>= 27℃`、漏水距离 `> 0`）或本地表达式（`statusOperator`/`statusTriggerValue`、`primaryThresholds` 标红、`signalGrid` 告警模式本地判等）自行判定或伪造告警。
    - 所有组件的告警状态（`cellArray.activeAlarm`、`signalGrid` 非 `running` 模式的 `activeAlarm`、`envSensorStrip.zone.alarm`、`leakDetectorBar.leakDetected` / `auxItems[].activeAlarm`、`alarmSummaryBar`、`alarmList` 及原生 `Text`/`leakWater`/`paoHtml`）一律只以关联的 **DCIM 实时告警（`GetAlarmListKey` 返回的活动告警）** 为唯一依据，统一经 `alarmListScope.js` 的 `hasBindingLiveAlarm()` 精确匹配 `DevId` + 测点名/告警名/`NotifyModeID`。
    - 仅展示运行工况（开机/关机、开启/关闭、交流/直流、备机/待机）时，直接展示 DCIM 协议返回的实时状态文字，无 DCIM 实时告警时严禁标红闪烁或显示「异常告警」；后续生成任何 VIBuilder 工程包时，`cellArray` 禁止写把停机/待机值标红的本地告警规则，`signalGrid` 用于纯运行状态展示时显式标注 `semanticMode: 'running'`，用于保护/告警状态展示时只绑点位由 DCIM 实时告警触发。
16. **设计新界面前必须先核验代码库可用组件清单并优先选用最佳专属组件（强制规则）**：
    - 每次承接新的设备监控/大屏界面设计任务前，**必须先核验** `wwwroot/src/Page/Data/BasicComponents.json`（当前 63 项）及 `industrialWidgets.js` / `industrialWidgetsV5.js` / `industrialWidgetsV6.js` 中已落地的全量组件与属性结构，禁止凭惯性只套用旧组件组合。
    - 优先按业务场景择优选用专属高阶组件：
      - **V6 高阶可视化（4 项）**：`dualArcGauge`（双环弧形表）、`comboBarLine`（柱线组合图，如温度柱+湿度折线同图）、`envRadarCard`（多维环境雷达图）、`spatialZoneMap`（空间分区微环境图）；
      - **热力云图 & 3D**：`thermalMap` / `thermalFree`（机房温度场云图）、`microModule3D`（3D 微模块）；
      - **V5 AI-Native（6 项）**：`navBar`、`alarmSummaryBar`、`pueGaugeCard`、`envSensorStrip`、`leakDetectorBar`、`trendKpiCard`；
      - **V3/V4 工业核心（11 项）**：`kpiCard`（`avg/max/min/countEq` 容错聚合 + `max/min` 自动展示极值来源测点）、`progressBar`、`dataMatrix`、`signalGrid`、`flowLine`、`topoNode`、`cellArray`、`deviceCard`、`tabPanel`、`headerBar`、`panelCard`；
      - **专项组件**：`setpointRegulator`（温湿度远程设定）、`cabinetAssets` + `assetCapacityChart`（资产容量 9 种图表）+ `assetKpiStrip`、`doorAttendance/StatusCard/RemoteControl/StatsChart`（门禁考勤 4 件套）、`pageCarousel`、`alarmList`。
    - 选用每个组件前同步核对对应 `normalize*Config` 的真实字段名与运行时行为（如 `variant`、`pathPreset`、`showExtremeSource`、DCIM 告警联动口径），确保设计态与预览态 100% 一致。

---

## 11. 速访问命令

```bash
# 看最近提交（F-系列特性 / 修复）
git log --oneline -30

# 全文搜（用 Grep 工具，不要直接 grep）
# - 找 i18n key 用法
# - 找 ref 名（multiDragRef / clipboardRef / snapGuideRef）
# - 找路由（POST /imgData 等）

# 提交前自检
cd wwwroot && npm run check:no-cjk
```

---

> 📌 **下次会话从这里开始**：先 `git status`、`git log --oneline -10`、读这份 CLAUDE.md，
> 然后根据用户需求定位到对应章节（编辑器特性 → §6.2 / 图表 → §7 / API → §5）。
