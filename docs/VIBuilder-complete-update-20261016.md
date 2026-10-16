# VIBuilder 完整更新包（2026-10-16）

使用 `VIBuilder_replace_20261016_105442.tar.gz` 或同名 ZIP，二选一。解压后顶层直接是 `VIBuilder/`，用于“旧目录改名保留、上传完整新目录”的生产更新方式。

## 本次版本

包含当前已部署至 192.168.50.61 的前端版本，打包前再次通过现场 HTTP 校验含首页在内共 25 个页面/静态资源的 SHA256。包含默认白色文本/数据文本字体、属性面板底部留白修复，以及此前已完成的文本框、样式复制、告警列表和弹出卡片等累计开发内容。

包内包含前端、登录页、本地 JS/CSS、默认图库、系统图标（包括 40 个组件 SVG）、`.htaccess` 和默认运行配置，可离线加载资源。默认端口为 8086，路径为 `/VIBuilder/`，未固定现场 IP。页面中绑定设备和业务数据仍需现场后端服务。

## 数据约定

只带系统资源。`Images/page/`、`uploads/`、`pagetpl/`、`pagetplbackup/`、`exports/`、`master-controls/` 均为空目录。现场数据必须从当前服务器旧目录迁移；不要混入其它服务器或本地示例数据。

## 更新步骤

1. 校验下载的归档：`sha256sum -c VIBuilder_replace_20261016_105442.sha256`（两个归档和校验文件均在当前目录时执行；只下载一个时只校验对应一行）。
2. 在维护时段暂停页面编辑和文件上传。保存旧目录名称，将原 `VIBuilder` 改名为唯一备份名称并完整保留。
3. 将新包解压出的 `VIBuilder` 上传至原父目录。上传时包含 `.htaccess` 隐藏文件，最终入口为 `public/VIBuilder/index.html`，不可形成 `VIBuilder/VIBuilder/`。
4. 在迁移前，在 `public/` 下执行 `sha256sum -c /实际路径/VIBuilder_replace_20261016_105442.files.sha256`，确认系统文件完整。
5. 合并旧目录下的 `Images/` 到新目录的 `Images/`，**已有同名文件跳过、不覆盖**。这样保留新系统图标，并补入现场页面、模板、上传图片、自定义图库等。不要迁回旧 `static/`、`index.html` 或其它旧程序文件。
6. 用旧目录的 `runtime-endpoints.js` 替换新包同名文件，保留现场地址配置。迁移后该文件与系统校验清单不一致属正常现象。
7. 按现有 Web 服务要求保留目录属主和权限，确认后端能写页面、模板、上传、导出和主控件目录；不要统一设置 777。

## SSH 示例

先把 TAR.GZ 和系统文件校验清单上传至 `/tmp/`。以下目录适用于已确认的 50.61；其它现场先确认实际部署父目录。在同一个 shell 中执行以保留 `previous` 变量。

```sh
cd /dcim/admin/localhost_8086/wwwroot/public || exit 1
previous="VIBuilder.bak_$(date +%Y%m%d-%H%M%S)"
test -d VIBuilder && test ! -e "$previous" || exit 1
mv -- VIBuilder "$previous" || exit 1
tar -xzf /tmp/VIBuilder_replace_20261016_105442.tar.gz || exit 1
sha256sum -c /tmp/VIBuilder_replace_20261016_105442.files.sha256 || exit 1
if [ -d "$previous/Images" ]; then
  cp -an -- "$previous/Images/." VIBuilder/Images/ || exit 1
fi
if [ -f "$previous/runtime-endpoints.js" ]; then
  cp -p -- "$previous/runtime-endpoints.js" VIBuilder/runtime-endpoints.js || exit 1
fi
printf '更新前目录：%s\n' "$previous"
```

若解压、校验或迁移失败，先按下文恢复旧目录，排查完成再更新。旧备份始终保留。

## 验收与回退

在目标服务器打开 `/VIBuilder/index.html` 并 Ctrl+F5。50.61 地址为 `http://192.168.50.61:8086/VIBuilder/index.html`，50.60 则替换为对应 IP。检查系统组件图标、现有页面和图片、设备数据、页面保存/重新打开。新增文本与数据文本确认默认白字；三个复选框应为紧凑样式；右侧面板滚动到底应无白色留白。直接访问 `Images/icon/palette/temperature-humidity-2.svg` 应返回 SVG。

回退前暂停编辑，把当前新 `VIBuilder` 改名为未使用的 `VIBuilder.failed_时间`，再将更新前备份改回 `VIBuilder`，Ctrl+F5。新版本期间新增/编辑的数据保留在 failed 目录中；需要时先备份并核对后再迁移，避免覆盖或丢失。

本次交付只制作本地完整更新包，没有再次写入生产环境。归档完整性及本地迁移/回退演练不代表已在其它现场完成安装验收。
