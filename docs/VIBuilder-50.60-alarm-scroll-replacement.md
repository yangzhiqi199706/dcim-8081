# VIBuilder 50.60 整目录替换包使用说明

本包用于生产环境“把旧 VIBuilder 文件夹改名保留，再上传完整新 VIBuilder 文件夹”的更新方式。

**本次请使用 `VIBuilder_50.60_replace_20261015_alarm_scroll.tar.gz` 或同名 ZIP。解压后顶层直接是 `VIBuilder/`，上传这个文件夹即可。** 包内没有需要执行的增量安装脚本，也没有额外版本目录层级。旧的 `VIBuilder_full_50.60_20261015` 包是覆盖更新形式，请勿混用其安装说明。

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

下面是 50.60 使用 `/dcim/admin/localhost_8086/wwwroot/public/VIBuilder` 时的示例。先把压缩包上传到 `/tmp/`。如果现场父目录不同，请使用实际路径。每次更新请在同一个 shell 中执行，以保留 `previous` 变量。

```sh
cd /dcim/admin/localhost_8086/wwwroot/public || exit 1
previous="VIBuilder.bak_$(date +%Y%m%d-%H%M%S)"
test -d VIBuilder && test ! -e "$previous" || exit 1
mv -- VIBuilder "$previous" || exit 1
tar -xzf /tmp/VIBuilder_50.60_replace_20261015_alarm_scroll.tar.gz || exit 1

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

打开 `http://192.168.50.60:8086/VIBuilder/index.html`，按 Ctrl+F5，确认温湿度、气泡、PUE、参数组合、表格、告警统计、告警列表、运行天数和漏水绳图标均正常，再检查原有页面、模板、上传图片及保存功能。

直接打开 `http://192.168.50.60:8086/VIBuilder/Images/icon/palette/temperature-humidity-2.svg` 应能看到 SVG。现场页面或模板若原本绑定了其它服务器的绝对图片地址，需要在现场单独核对；本次迁移按原样保留这些文件。

## 回退

在维护时段暂停编辑，把本次新 `VIBuilder` 改名保留为另一个未使用的目录名，例如 `VIBuilder.failed_20261015_回退前`，再把更新前的 `VIBuilder.bak_...` 改回 `VIBuilder`，最后 Ctrl+F5 刷新。更新后新增或编辑的数据留在新目录中，若需要保留，请先备份并核对后再迁移，避免丢失。

本次只整理本地交付包，没有实际写入 192.168.50.60。

## 本版新增：报警列表自动滚动

选中报警列表组件，在右侧“组件属性 → 告警滚动播放”中设置：

- **自动滚动**：默认关闭，兼容已有页面。开启后在预览及生产展示时生效，设计画布保持静止，方便选中编辑。
- **滚动间隔（秒）**：默认 3 秒，可设置 1–60 秒。每次向上移动一行，滚动到底后回到顶部；不足一屏时不滚动。
- **悬停暂停**：默认开启。鼠标移入列表时暂停滚动并保留当前告警行，移出后继续。

暂停期间仍接收页面轮询的告警数据；有新告警时显示“新增 N 条告警”，恢复后应用最新数据。这个数量按当前组件区域和设备筛选范围计算，不是累计告警总数。打开详情、键盘聚焦列表及浏览器标签页在后台时也会暂停。切换组件数据源或筛选范围后重置到列表顶部。

设置随页面或模板保存，不需要新增后端接口。已有告警筛选、详情、刷新和导出功能保留。

生产部署采用整目录替换：旧 `VIBuilder` 改名备份，上传新 `VIBuilder`，再从旧目录迁移现场页面、模板、上传图片和运行时配置。新更新包只含系统资源，具体操作见随包的使用说明。

验证：7 个测试套件共 38 项测试通过；本地真实浏览器预览和设计器保存请求核验通过；生产构建成功。浏览器使用本地模拟业务接口，现场效果仍需按上述验收步骤检查。
