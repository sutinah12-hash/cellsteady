# CellSteady

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Runs offline](https://img.shields.io/badge/network-offline-success)
![Node 20.19+](https://img.shields.io/badge/node-%E2%89%A520.19-informational)

Open a CSV in Excel with `00123` still spelled `00123` and every digit of a long order ID intact. CellSteady shows the source values, explains likely conversions, and lets you make an amount column numeric before exporting a real `.xlsx` workbook. Files are processed on your device.

## Quick start

```sh
git clone https://github.com/sutinah12-hash/cellsteady.git && cd cellsteady && npm ci --omit=dev   # install
node cli.mjs inspect examples/orders.csv                                                          # run
# → 5 records · 5 columns · zero: 4 (first at B2) · Numeric-eligible columns: D
```

Then write the workbook, with column D as numbers and everything else as text:

```sh
node cli.mjs convert examples/orders.csv --numbers D -o orders.xlsx
```

No terminal? The live sample below runs in the browser and never uploads the file.

**[Try the live sample](https://sutinah12-hash.github.io/cellsteady/?lang=en)** · [Download the offline app](https://github.com/sutinah12-hash/cellsteady/releases/download/v0.1.0/cellsteady.html) · [Open the example workbook](https://github.com/sutinah12-hash/cellsteady/releases/download/v0.1.0/example-orders.xlsx) · [简体中文](README.zh-CN.md)

![CellSteady inspecting a sample order export, with an 18-digit ID preserved as text and Amount selected as a number](assets/preview.png)

## Try a delivery in one minute

1. Open the app. The built-in orders example contains `781409235670001234`, postal code `00123` and product code `12E5`. Choose **Long numbers** to jump to the first affected cell and read the explanation.
2. Above column D (**Amount**), select **Number**. Leave the identifiers as **Text**. Download the Excel file.
3. Open the workbook. A2 still has all 18 digits, B2 retains both leading zeros, and `=SUM(D2:D5)` gives **146.15**. The note `=1+1` in E4 is literal text.

For your own data, drop a CSV or TSV into the page, use the file picker, or paste tabular text. The downloadable HTML works offline in a modern desktop browser. [Original sample CSV](examples/orders.csv)

## Why write a workbook?

Excel supports up to 15 significant digits in numeric cells. Import settings let a reader keep an ID column as text. A typed workbook carries that decision to the next person who opens the file. An earlier save that removed digits or leading zeros requires an intact source to recover them. [Microsoft on leading zeros and large numbers](https://support.microsoft.com/en-us/excel/keeping-leading-zeros-and-large-numbers)

## What it preserves

- By default, every nonempty field is a text cell. Leading zeros, long identifiers, date-like strings, E notation and formula-like prefixes receive review prompts. Unflagged text gets the same protection. Blank fields become blank cells.
- Number is available when every nonempty data value in the column is an ordinary decimal with up to 15 significant digits and 15 decimal places. Padded IDs, plus signs, surrounding whitespace, grouping separators and exponent notation keep the column in text mode. Numeric cells retain the displayed decimal scale, including `19.90`.
- The reader handles comma, semicolon, tab and pipe separators, escaped quotes, quoted newlines and uneven row widths. If multiple separators fit, it shows the alternatives. The preview is paged. Export includes all fields. A column with an incompatible numeric value outside the current page links to that cell.
- Automatic encoding accepts valid UTF-8 and byte-order-marked UTF-16. For other input, select GB18030/GBK, Windows-1252 or the appropriate UTF-16 byte order under **Import settings** and check the preview.
- The in-memory reader accepts files up to 16 MiB and 400,000 fields. A cell can contain up to 32,767 UTF-16 code units and 253 line feeds. Invalid quotes, unrepresentable control characters and over-limit data stop export with an error.

## Command line

With Node.js 20.19 or later, install the runtime dependency from the checkout.

```sh
git clone https://github.com/sutinah12-hash/cellsteady.git
cd cellsteady
npm ci --omit=dev
node cli.mjs inspect examples/orders.csv
node cli.mjs convert examples/orders.csv --numbers D -o orders.xlsx
```

Use `inspect --json` for column eligibility and the first cell address of each warning. Both commands accept `--no-header`, `--encoding` and `--delimiter`. Column choices use Excel letters, e.g. `--numbers D,F`. Each conversion creates a new file and protects existing files with the same name.

## Development

```sh
npm ci
npm run build
npm test
npm run test:browser
```

The build embeds the worker, ZIP encoder and sample in `docs/index.html`. The browser test runs offline using local Chrome, downloads a workbook, and compares it byte-for-byte with the command-line export. Set `CHROME_PATH` for a different Chromium executable.

CellSteady is released under the MIT license. The single-file build includes the license for its ZIP encoder. [fflate](https://github.com/101arrowz/fflate) · [License](LICENSE)

---

If CellSteady saves you a spreadsheet cleanup, a ⭐ helps the next person who searches for this problem. Bug reports and pull requests are welcome in [Issues](https://github.com/sutinah12-hash/cellsteady/issues).
