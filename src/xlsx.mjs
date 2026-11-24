import { strToU8, zipSync } from 'fflate';
import { address } from './csv.mjs';
import { checkNumericColumns, decimalScale } from './dataset.mjs';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function stringXml(text) {
  // Excel gives _xHHHH_ a special meaning. Escape literal spellings first.
  return text.replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_').replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\r', '&#13;');
}

function styles() {
  const formats = [];
  const numberStyles = [];
  for (let scale = 0; scale <= 15; scale++) {
    const id = scale === 0 ? 1 : 163 + scale;
    if (scale) formats.push('<numFmt numFmtId="' + id + '" formatCode="0.' + '0'.repeat(scale) + '"/>');
    numberStyles.push('<xf numFmtId="' + id + '" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>');
  }
  return '<styleSheet xmlns="' + MAIN + '">' +
    '<numFmts count="15">' + formats.join('') + '</numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF243C52"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="19"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>' +
    numberStyles.join('') + '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

function relationships(entries) {
  return '<Relationships xmlns="' + PACKAGE + '">' + entries.map(([id, type, target]) =>
    '<Relationship Id="' + id + '" Type="' + OFFICE + '/' + type + '" Target="' + target + '"/>'
  ).join('') + '</Relationships>';
}

const contentTypes = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  [['workbook', 'sheet.main'], ['worksheets/sheet1', 'worksheet'], ['sharedStrings', 'sharedStrings'], ['styles', 'styles']].map(
    ([part, type]) => '<Override PartName="/xl/' + part + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' + type + '+xml"/>'
  ).join('') + '</Types>';

export function makeWorkbook({ rows, profile }, selected = []) {
  const numbers = checkNumericColumns(profile, selected);
  const strings = new Map();
  let references = 0;
  const sheetRows = rows.map((row, r) => {
    const isHeader = r === 0 && profile.header;
    const cells = row.map((value, c) => {
      const start = '<c r="' + profile.columns[c].letter + (r + 1) + '"';
      if (value === '') return start + (isHeader ? ' s="2"' : '') + '/>';
      if (!isHeader && numbers.has(c)) {
        const style = 3 + decimalScale(value);
        return start + ' t="n" s="' + style + '"><v>' + value + '</v></c>';
      }
      if (!strings.has(value)) strings.set(value, strings.size);
      references++;
      return start + ' t="s" s="' + (isHeader ? 2 : 1) + '"><v>' + strings.get(value) + '</v></c>';
    });
    return '<row r="' + (r + 1) + '">' + cells.join('') + '</row>';
  });
  const area = 'A1:' + address(rows.length - 1, profile.width - 1);
  const cols = profile.columns.map((col, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) +
    '" width="' + col.width + '" customWidth="1"/>').join('');
  const sheet = '<worksheet xmlns="' + MAIN + '"><dimension ref="' + area + '"/>' +
    '<sheetViews><sheetView workbookViewId="0">' + (profile.header ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '') +
    '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>' + cols + '</cols><sheetData>' +
    sheetRows.join('') + '</sheetData>' + (profile.header && rows.length > 1 ? '<autoFilter ref="' + area + '"/>' : '') + '</worksheet>';
  const sst = '<sst xmlns="' + MAIN + '" count="' + references + '" uniqueCount="' + strings.size + '">' +
    Array.from(strings.keys(), value => '<si><t xml:space="preserve">' + stringXml(value) + '</t></si>').join('') + '</sst>';
  const parts = {
    '[Content_Types].xml': contentTypes,
    '_rels/.rels': relationships([['rId1', 'officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': '<workbook xmlns="' + MAIN + '" xmlns:r="' + OFFICE + '"><bookViews><workbookView/></bookViews><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relationships([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'sharedStrings', 'sharedStrings.xml'], ['rId3', 'styles', 'styles.xml']]),
    'xl/worksheets/sheet1.xml': sheet, 'xl/sharedStrings.xml': sst, 'xl/styles.xml': styles(),
  };
  return zipSync(Object.fromEntries(Object.entries(parts).map(([name, xml]) => [name, strToU8(XML + xml)])),
    { level: 6, mtime: new Date(2000, 0, 1) });
}
