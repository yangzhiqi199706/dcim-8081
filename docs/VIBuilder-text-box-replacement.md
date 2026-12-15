# VIBuilder 50.61 整目录替换包使用说明

本包用于生产环境“把旧 VIBuilder 文件夹改名保留，再上传完整新 VIBuilder 文件夹”的更新方式。

**本次请使用 `VIBuilder_replace_20261015_text_box.tar.gz` 或同名 ZIP。解压后顶层直接是 `VIBuilder/`，上传这个文件夹即可。** 包内没有需要执行的增量安装脚本，也没有额外版本目录层级。旧的 `VIBuilder_full_50.61_20261015` 包是覆盖更新形式，请勿混用其安装说明。

## 包含内容

包含最新已验证前端、登录入口、本地 JS/CSS、65 个系统图标（包含补齐的 40 个组件 SVG）、112 张默认图库图片，以及默认 `runtime-endpoints.js`。默认通过当前浏览器所在服务器的 8086 端口访问，前端路径为 `/VIBuilder/`，未固定其它现场 IP。

按本次确认，包中只带系统资源。`Images/page/`、`Images/uploads/`、`Images/pagetpl/`、`Images/pagetplbackup/`、`Images/exports/`、`Images/master-controls/` 已建为空目录。现场页面、用户模板、上传图片、导出文件和全局控件必须从当前生产旧目录迁移。不要从其它服务器的备份复制这些内容。

## 使用文件管理器上传

1. 先在本地解压，确认 `VIBuilder/index.html` 和 `VIBuilder/Images/icon/palette/` 存在。上传工具需要包含 `.htaccess` 隐藏文件。
2. 在维护时段暂停编辑页面和上传图片，将生产目录中的 `VIBuilder` 改名，例如 `VIBuilder.bak_20261015_整目录更新前`，完整保留。
3. 将解压出来的新 `VIBuilder` 上传到同一父目录。部署后应为 `public/VIBuilder/index.html`，不能多出 `VIBuilder/VIBuilder/` 或版本目录层。
4. 把旧目录下 `Images/` 中的现场内容复制到新目录的 `Images/`。合并时选择**已有同名文件跳过、不覆盖**，这样新系统图标保留，空的页面、模板、上传图片等目录会补入现场数据；自定义图库也会补入。不要把旧目录中的 `static/`、`index.html` 等程序文件复制回来。
5. 如旧目录存在 `runtime-endpoints.js`，用其替换新包的同名文件，以保留现场地址配置。若现场使用自定义端口或路径，同时检查此配置。
6. 保持目录属主及权限符合现有 Web 服务要求，尤其确保后端可以写入现场页面、模板及上传目录。

## SSH 命令示例

下面是 50.61 使用 `/dcim/admin/localhost_8086/wwwroot/public/VIBuilder` 时的示例。先把压缩包上传到 `/tmp/`。如果现场父目录不同，请使用实际路径。每次更新请在同一个 shell 中执行，以保留 `previous` 变量。

```sh
cd /dcim/admin/localhost_8086/wwwroot/public || exit 1
previous="VIBuilder.bak_$(date +%Y%m%d-%H%M%S)"
test -d VIBuilder && test ! -e "$previous" || exit 1
mv -- VIBuilder "$previous" || exit 1
tar -xzf /tmp/VIBuilder_replace_20261015_text_box.tar.gz || exit 1

# 合并现场内容，不覆盖新版系统资源；cp -an 适用于常见 GNU/Linux cp。
if [ -d "$previous/Images" ]; then
  cp -an -- "$previous/Images/." VIBuilder/Images/ || exit 1
fi
if [ -f "$previous/runtime-endpoints.js" ]; then
  cp -p -- "$previous/runtime-endpoints.js" VIBuilder/runtime-endpoints.js || exit 1
fi
printf '更新前目录：%s\n' "$previous"
```

解压或上传失败时请先恢复旧目录名称，不要在文件不完整的状态下继续使用。归档 SHA256 文件用于核对下载完整性；旁边的 `.files.sha256` 用于在现场数据迁移前核对系统文件，执行位置为 `public/`。迁移后运行时配置可能与包内默认值不同，这是预期的配置保留行为。

## 验收

打开 `http://192.168.50.61:8086/VIBuilder/index.html`，按 Ctrl+F5，确认温湿度、气泡、PUE、参数组合、表格、告警统计、告警列表、运行天数和漏水绳图标均正常，再检查原有页面、模板、上传图片及保存功能。

直接打开 `http://192.168.50.61:8086/VIBuilder/Images/icon/palette/temperature-humidity-2.svg` 应能看到 SVG。现场页面或模板若原本绑定了其它服务器的绝对图片地址，需要在现场单独核对；本次迁移按原样保留这些文件。

## 回退

在维护时段暂停编辑，把本次新 `VIBuilder` 改名保留为另一个未使用的目录名，例如 `VIBuilder.failed_20261015_回退前`，再把更新前的 `VIBuilder.bak_...` 改回 `VIBuilder`，最后 Ctrl+F5 刷新。更新后新增或编辑的数据留在新目录中，若需要保留，请先备份并核对后再迁移，避免丢失。

实际部署结果见本版部署验收记录。

## 本版新增：弹出卡片背景色

选中告警列表、数据文本，或已配置“数据详情”点击事件的按钮，在“组件属性 → 弹出卡片外观 → 弹出卡片背景色”中选择颜色。点击“恢复默认配色”可撤销自定义颜色。

每个组件单独设置，随页面或模板保存：告警列表影响告警详情弹窗；数据文本影响历史趋势弹窗；按钮影响数据详情及其中打开的历史趋势弹窗。标题、卡片区域、表格、控件和图表坐标配色适配所选背景，未设置颜色的旧页面保留原主题。

保留上一版的快速搜索、严重告警置顶、自动滚动、悬停暂停、16px 筛选栏、自定义筛选栏及表头背景。

本包仅含系统资源。现场页面、模板、上传图片及运行时配置必须从本站旧目录迁移。校验依据为相关测试、生产构建、本地模拟接口下的浏览器交互和真实保存请求；线上业务登录后的数据需现场验收。

本版回归验证：15 个相关测试套件、85 项测试通过。

## 本版修复：调色板连续改色被打断

修复弹出卡片背景色每次变化都会卸载属性面板的问题。告警列表、数据文本和数据详情按钮均保留原调色控件和焦点，避免打断连续选色。保留颜色保存和恢复默认功能。

自动验证覆盖连续颜色事件、控件和焦点保留、页面保存；浏览器原生调色窗口中的实际鼠标拖动需在现场浏览器确认。

## 文本框设置

选中文本或数据文本，在组件属性的“文本框”中设置宽高、内边距、水平左中右、垂直上中下，以及外边框显示、颜色、粗细、实线/虚线/点线。修改文本框设置后采用固定框排版，画布拖动缩放会调整框大小并保留字号；较长内容自动换行，超出框高度部分不显示，可增大高度。

旧页面在未修改设置前保持原有自动文字尺寸。数据文本仍保留原数据绑定和点击历史趋势功能，外框不会作为新组件保存。颜色控件更新时保持挂载。
