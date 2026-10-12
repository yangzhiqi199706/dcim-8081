# 数据详情关注与导出实现计划

**Goal:** 参数按完整身份持久关注；可筛选关注项并导出当前详情和本次历史查询的全部明细。

**Architecture:** 在独立的关注与 CSV 工具模块中处理身份、浏览器存储和安全转义。现有两个弹窗只负责触发操作、展示状态，继续使用原有数据与国际化出口。

**Tech Stack:** React 18、antd、原生 Blob / localStorage、UTF-8 CSV、Jest。

- [x] 先写失败测试：不同源/设备/命令、自定义参数改名、损坏存储、写入失败、CSV 引号/换行/公式注入、负数与零、历史缺失样本。
- [x] 实现 dataDetailsFavorites.js 与 dataDetailsExport.js，无新增依赖。
- [x] 先写弹窗失败测试：关注重开、关注筛选组合搜索、导出当前筛选结果、历史分页导出全部样本、失败提示。
- [x] 接入 DataDetailsDialog.js 与 DataDetailsHistoryDialog.js，添加双语文案与响应式样式。
- [x] 运行相关测试、全量测试、check:no-cjk、diff 检查和生产构建。
- [x] 使用本地测试数据进行桌面/窄屏交互、下载内容验证，并保存截图。
- [x] 备份 0.22 指定 VIBuilder 目录替换文件，部署、核验 SHA256 和 HTTP 内容，记录部署报告。

导出范围：详情使用当前搜索、状态和关注筛选后的排序结果；历史使用已查询样本全集，缺失值为空，记录来源、设备、命令、时间和单位。CSV 加 BOM 并防止文本公式执行；真实负数保留数值。关注只保存参数身份，不保存凭据或设备原始对象。

验证记录：76 个套件、339 项测试通过；生产构建、源码中文检查和差异检查通过。桌面 1440×900、窄屏 520×740 实测关注重开保留、设备模式与参数组共享关注；详情 CSV 导出筛选后的 2 项，历史 CSV 导出跨分页全部 144 项（包括 3 个空值），零值与告警状态保留。截图均使用本地测试数据。

部署地址：http://192.168.0.22:8086/VIBuilder/index.html

备份目录：`/dcim/admin/localhost_8086/wwwroot/deploy-backups/VIBuilder/20261011-123845-data-details-export`；42 个文件 SHA256 核验、25 个入口/静态资源 HTTP 内容核验通过，运行配置与 Images 资源保留。

代码审查：关注只保存身份字符串，存储失败不显示保存成功；CSV 公式文本及引号/换行均转义，下载 URL 延迟回收。本次未变更依赖；npm audit 记录了旧依赖已有的 197 项漏洞（22 项 critical），详见 output/data-details-export/dependency-audit.json，依赖升级单独处理。
