# 数据详情细节补齐

目标：当前值增加历史趋势入口；详情与历史 CSV 增加独立导出时间列，所有记录及文件名使用同一次点击的时间。

- [x] 添加失败测试：零值可点击打开正确参数趋势；详情与历史 CSV 的采集时间保持原值、导出时间各行相同。
- [x] 修改两个弹窗的导出操作与 dataDetailsExport.js，添加中英文标签及当前值可点击样式。
- [x] 运行相关和全量测试、中文检查、生产构建。
- [x] 用本地测试数据点击当前值、下载两类 CSV，核对字段与文件名，保存截图。
- [x] 备份并部署到 0.22 唯一 VIBuilder 目标，校验文件与 HTTP 内容，记录部署结果。

相关验证：7 个套件、58 项测试通过。导出时创建一次 Date，同时传入文件名和 CSV 生成器；导出时间按文件整批生成一次，采集时间与空值保持原有语义。当前值入口直接使用该行 history 元数据，保留数据源、设备 ID、命令与参数身份；原来的名称入口仍可使用。

全量验证：76 个测试套件、341 项测试通过；中文检查、diff 检查和生产构建通过。浏览器点击零值成功打开 UPS 输入电流 A1 趋势；实际下载 CSV 确认详情 4 项、历史 144 项（3 个缺失值），导出时间各行一致并匹配文件名，采集时间保持原值。截图使用本地测试数据。

部署完成：http://192.168.0.22:8086/VIBuilder/index.html；42 个文件 SHA256 与 25 个 HTTP 入口/资源核验通过。

备份目录：`/dcim/admin/localhost_8086/wwwroot/deploy-backups/VIBuilder/20261011-130001-data-details-polish`。运行配置及 Images 资源保留。实际下载测试样本：output/data-details-polish/details-example.csv、history-example.csv；截图 current-value.png 与 value-trend.png。
