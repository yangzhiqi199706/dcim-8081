# VIBuilder 50.60 完整更新包

本次修复组件列表图标破图：此前前端热更新包遗漏了新版依赖的 `Images/icon/palette/` 目录。本包提供完整前端、40 个组件 SVG 图标、原有系统图标、默认图库、登录页及本地 CSS/JS 资源，全部支持离线使用。适用于 `/VIBuilder/` 部署路径，包含当前已验证的告警详情等前端功能，无需 Node.js、npm 或重新编译。

## 安装

1. 将 `.tar.gz` 上传到 192.168.50.60 的 `/tmp/`，在维护时段执行。不要直接解压覆盖现场目录。
2. 解压后进入包目录，运行脚本。服务器默认目标目录如下；如现场不同，请传入实际的绝对路径，末尾必须为 `/public/VIBuilder`。

```sh
tar -xzf /tmp/VIBuilder_full_50.60_20261015.tar.gz -C /tmp
cd /tmp/VIBuilder_full_50.60_20261015
sh update.sh install /dcim/admin/localhost_8086/wwwroot/public/VIBuilder
```

脚本校验全包 SHA256，拒绝符号链接和路径越界，先备份再写入，最后替换 index.html。遇到安装失败自动恢复已备份文件。升级成功会输出 `Backup:` 备份路径，请保留整个解压目录及备份。升级过程中请暂停其它部署或资源编辑操作。

脚本只更新系统文件，不删除旧 static 文件及其它自定义文件。现场 `Images/page/`、`uploads/`、`pagetpl/`、`pagetplbackup/`、`exports/`、`master-controls/` 不包含在更新清单中，页面、用户模板及上传图片会保留；已有 `runtime-endpoints.js` 也会保留。只有目标缺少配置时才安装本包的 8086/VIBuilder 默认配置。

若服务器提示已有更新锁，请先确认没有安装进程运行，再处理 `.vibuilder-update.lock`，不要同时执行两次更新。

## 验收

打开 `http://192.168.50.60:8086/VIBuilder/index.html`，按 Ctrl+F5 强制刷新，确认组件栏中的温湿度、气泡、PUE、参数组合、表格、告警、运行天数及漏水绳图标正常。再检查原有页面、上传图片和自定义地址配置。

可以直接打开 `http://192.168.50.60:8086/VIBuilder/Images/icon/palette/temperature-humidity-2.svg`，应能显示 SVG。若有旧页面缓存，请关闭旧标签后重新打开。本包不包含业务后端升级或业务数据迁移。

## 回滚

使用安装时打印的完整备份路径替换下面的 `实际备份目录`。回滚会恢复更新前同名文件并移除本次新增的系统文件，因此请在下一次更新前使用，并暂停其它资源编辑。

```sh
sh update.sh rollback /dcim/admin/localhost_8086/wwwroot/public/.vibuilder-backups/实际备份目录 /dcim/admin/localhost_8086/wwwroot/public/VIBuilder
```

回滚后同样按 Ctrl+F5。请勿把当前机器的页面或模板目录用其它服务器的完整备份覆盖。

## 验证范围

包旁的 SHA256 文件用于核对下载是否完整。包内 `verification/` 提供本地旧包升级、数据保留、回滚及浏览器图标检查报告。本次没有向 50.60 写入文件；现场端口连接不可用，实际安装结果需按上述步骤验收。
