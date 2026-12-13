# CellSteady

[![MIT 许可证](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![离线运行](https://img.shields.io/badge/network-offline-success)
![Node 20.19+](https://img.shields.io/badge/node-%E2%89%A520.19-informational)

原始 CSV 中的邮编是 `00123`，交给同事用 Excel 打开，仍然应该是 `00123`。CellSteady 会指出哪些编号容易被改写，让你逐列选择文本或数值，然后直接生成 `.xlsx`。文件始终在本机处理。

## 三步上手

```sh
git clone https://github.com/sutinah12-hash/cellsteady.git && cd cellsteady && npm ci --omit=dev   # 安装
node cli.mjs inspect examples/orders.csv                                                          # 运行
# → 5 records · 5 columns · zero: 4 (first at B2) · Numeric-eligible columns: D
```

再生成工作簿：D 列按数值写入，其余各列按文本写入。

```sh
node cli.mjs convert examples/orders.csv --numbers D -o orders.xlsx
```

不想用终端？直接打开下面的中文示例，文件不会上传。

**[打开中文示例](https://sutinah12-hash.github.io/cellsteady/?lang=zh)** · [下载离线工具](https://github.com/sutinah12-hash/cellsteady/releases/download/v0.1.0/cellsteady.html) · [下载示例工作簿](https://github.com/sutinah12-hash/cellsteady/releases/download/v0.1.0/example-orders.xlsx) · [English](README.md)

![中文界面定位到一个 18 位订单号，金额列已选为可计算的数值](assets/preview.zh-CN.png)

## 一分钟验证

1. 打开示例，点击「长数字」。工具会定位到 A2 的 `781409235670001234` 并解释为什么要用文本保存。
2. 把 D 列 `Amount` 下方的「文本」改成「数值」，点击「下载 Excel 文件」。
3. 用 Excel 打开结果。A2 的 18 位订单号和 B2 的邮编 `00123` 都完整保留，C3 的产品号仍为 `12E5`，输入 `=SUM(D2:D5)` 会得到 **146.15**。E4 中的备注 `=1+1` 显示为原文。

处理自己的数据时，可选择文件、拖入文件或直接粘贴表格。下载的单文件 HTML 可以在桌面浏览器中断网使用。[示例原始 CSV](examples/orders.csv)

## 为什么导出 XLSX

Excel 数值最多保留 15 位有效数字。导入 CSV 时可以手动指定某列为文本，CellSteady 则把列类型直接保存在工作簿中，收件人可以直接打开。请使用原始导出文件，已经被覆盖保存而丢失的数字需要回到原始来源取回。[微软对前导零和长数字的说明](https://support.microsoft.com/en-us/excel/keeping-leading-zeros-and-large-numbers)

## 能处理哪些数据

- 默认将每个非空值写为文本，空字段写为空白单元格。对前导零、长数字、可能被解释为日期或科学计数的编号、公式样式的文本提供定位提示。未命中提示的文本也会原样写入。
- 只有整列非空数据都是普通十进制数，且每个值不超过 15 位有效数字和 15 位小数时，才能选择「数值」。带前导零、前置加号、首尾空格或分组符的列保留为文本。像 `19.90` 这样的金额在数值模式下仍显示两位小数。
- 支持逗号、制表符、分号和竖线分隔，支持带引号的分隔符、换行和双引号转义。多种分隔符都合理时会提示候选项。行宽不齐时会保留额外字段。预览按页显示，导出包含所有行列。阻止某列转成数值的内容位于其他页时，点列标题下的「定位」可直接查看。
- 自动识别有效 UTF-8 和带 BOM 的 UTF-16。在「导入设置」中还可指定 GB18030/GBK、Windows-1252 或 UTF-16 字节序，并修改分隔符和标题行设置。
- 单次最多 16 MiB、400,000 个字段。单元格最多 32,767 个 UTF-16 代码单元、253 个换行符。引号错误、有无法稳定保存的控制字符或数据超限时，会提示错误并停止导出。

## 命令行

克隆仓库后，使用 Node.js 20.19 或更高版本运行。

```sh
git clone https://github.com/sutinah12-hash/cellsteady.git
cd cellsteady
npm ci --omit=dev
node cli.mjs inspect examples/orders.csv
node cli.mjs convert examples/orders.csv --numbers D -o orders.xlsx
```

`inspect --json` 可输出列类型判断与提示位置。`--no-header` 表示第一行也属于数据。可以用 `--encoding gb18030` 或 `--delimiter tab` 显式指定编码和分隔符，用 `--numbers D,F` 选择数值列。导出时会保护现有同名文件。

## 开发与测试

```sh
npm ci
npm run build
npm test
npm run test:browser
```

单文件产物在 `docs/index.html`。浏览器测试会在本机 Chrome 断网时完成一次下载，并与命令行生成的文件逐字节比对。可用 `CHROME_PATH` 指定其他 Chromium 浏览器。项目使用 MIT 许可证，ZIP 编码来自 [fflate](https://github.com/101arrowz/fflate)。[许可证](LICENSE)

---

如果 CellSteady 帮你省下了一次整理表格的时间，欢迎点一个 ⭐，让更多遇到同样问题的人找到它。问题反馈和 PR 请提到 [Issues](https://github.com/sutinah12-hash/cellsteady/issues)。
