export const MAX_BYTES = 16 * 1024 * 1024;
export const MAX_CELLS = 400_000;
export const DELIMITERS = { comma: ',', semicolon: ';', tab: '\t', pipe: '|' };
export const ENCODINGS = ['utf-8', 'utf-16le', 'utf-16be', 'gb18030', 'windows-1252'];

const messages = {
  empty: ['The source has no records.', '原始数据中没有记录。'],
  size: ['Choose a file up to 16 MiB.', '请选择不超过 16 MiB 的文件。'],
  fields: ['This file exceeds the 400,000-field limit.', '文件超过 400,000 个字段的处理上限。'],
  wide: ['A row exceeds the Excel limit of 16,384 columns.', '某行超过 Excel 的 16,384 列上限。'],
  length: ['A cell exceeds 32,767 UTF-16 code units.', '某个单元格超过 32,767 个 UTF-16 代码单元。'],
  breaks: ['A cell exceeds 253 line feeds.', '某个单元格超过 253 个换行符。'],
  control: ['A cell contains an unsupported control character. Check the source or encoding.', '单元格包含无法稳定保存的控制字符，请检查原文件或编码。'],
  encoding: ['Choose the source encoding under Import settings, then check the preview.', '请在「导入设置」中选择原文件的编码，并核对预览。'],
  encodingName: ['Unsupported encoding.', '不支持该编码。'],
  delimiter: ['Unsupported separator.', '不支持该分隔符。'],
  quotes: ['Invalid CSV quoting. Check the separator and the quoted field at', '引号结构有误，请检查分隔符以及这个单元格的引号'],
  workbook: ['Choose an original CSV or TSV file.', '请选择原始 CSV 或 TSV 文件。'],
  number: ['This column cannot be exported as numbers. Check', '此列包含不适合转为数值的内容，请检查'],
  column: ['Unknown column.', '找不到该列。'],
};

export function messageFor(code, detail = '', lang = 'en') {
  const text = messages[code]?.[lang === 'zh' ? 1 : 0] ?? code;
  return detail ? text + ' ' + detail : text;
}

export class InputError extends Error {
  constructor(code, detail = '') {
    super(messageFor(code, detail));
    this.code = code;
    this.detail = detail;
  }
}

export function columnName(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
}

export function address(row, col) { return columnName(col) + (row + 1); }

function decode(bytes, requested) {
  if (bytes.length > MAX_BYTES) throw new InputError('size');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4) throw new InputError('workbook');
  let encoding = requested;
  if (encoding === 'auto') {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
    else {
      if (bytes.subarray(0, 4096).includes(0)) throw new InputError('encoding');
      encoding = 'utf-8';
    }
  }
  if (!ENCODINGS.includes(encoding)) throw new InputError('encodingName', requested);
  try {
    return { text: new TextDecoder(encoding, { fatal: true }).decode(bytes), encoding };
  } catch { throw new InputError('encoding'); }
}

// Yield whole logical records, including newlines inside quoted fields.
function* records(text, separator) {
  if (!text.length) return;
  let pos = 0;
  let record = 0;
  let row = [];
  while (true) {
    let value;
    const badQuote = () => new InputError('quotes', address(record, row.length));
    if (text[pos] === '"') {
      const parts = [];
      let start = ++pos;
      let length = 0;
      while (true) {
        const end = text.indexOf('"', start);
        if (end < 0) throw badQuote();
        length += end - start;
        if (length > 32767) throw new InputError('length', address(record, row.length));
        parts.push(text.slice(start, end));
        pos = end + 1;
        if (text[pos] !== '"') break;
        parts.push('"');
        length++;
        start = ++pos;
      }
      value = parts.join('');
      if (pos < text.length && ![separator, '\r', '\n'].includes(text[pos])) throw badQuote();
    } else {
      const start = pos;
      while (pos < text.length && text[pos] !== separator && text[pos] !== '\r' && text[pos] !== '\n') {
        if (text[pos] === '"') throw badQuote();
        pos++;
      }
      value = text.slice(start, pos);
    }
    row.push(value);
    if (row.length > 16384) throw new InputError('wide', String(record + 1));
    if (text[pos] === separator) { pos++; continue; }
    yield row;
    if (pos === text.length) return;
    pos += text[pos] === '\r' && text[pos + 1] === '\n' ? 2 : 1;
    if (pos === text.length) return;
    row = [];
    record++;
  }
}

function detectDelimiter(text, preferred) {
  let candidates = [];
  const tooWide = [];
  let bestScore = 0;
  for (const [key, separator] of Object.entries(DELIMITERS)) {
    const frequencies = new Map();
    let considered = 0;
    let split = 0;
    let seen = 0;
    let valid = true;
    try {
      for (const row of records(text, separator)) {
        seen++;
        if (row.length > 1 || row[0] !== '') {
          considered++;
          if (row.length > 1) {
            split++;
            frequencies.set(row.length, (frequencies.get(row.length) ?? 0) + 1);
          }
        }
        if (considered >= 24 || seen >= 128) break;
      }
    } catch (error) {
      if (error.code === 'wide') tooWide.push(key);
      valid = false;
    }
    if (!split) continue;
    const mode = Math.max(...frequencies.values());
    const score = (split + mode) / considered + (valid ? 0.25 : 0);
    if (score > bestScore) { bestScore = score; candidates = [key]; }
    else if (score === bestScore) candidates.push(key);
  }
  const delimiter = candidates.includes(preferred) ? preferred : candidates[0] ?? tooWide[0] ?? preferred;
  return { delimiter, alternatives: candidates.filter(key => key !== delimiter) };
}

function validateField(value, row, col) {
  if (value.length > 32767) throw new InputError('length', address(row, col));
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(value)) {
    throw new InputError('control', address(row, col));
  }
  if (value.includes('\n') && value.split('\n').length > 254) throw new InputError('breaks', address(row, col));
}

export function readCsv(bytes, { encoding = 'auto', delimiter = 'auto', filename = '' } = {}) {
  const decoded = decode(bytes, encoding);
  if (!decoded.text.length) throw new InputError('empty');
  let alternatives = [];
  if (delimiter === 'auto') {
    const preferred = /\.(tsv|tab)$/i.test(filename) ? 'tab' : 'comma';
    ({ delimiter, alternatives } = detectDelimiter(decoded.text, preferred));
  }
  if (!Object.hasOwn(DELIMITERS, delimiter)) throw new InputError('delimiter', delimiter);
  const rows = [];
  let fieldCount = 0;
  for (const row of records(decoded.text, DELIMITERS[delimiter])) {
    fieldCount += row.length;
    if (fieldCount > MAX_CELLS) throw new InputError('fields');
    for (let c = 0; c < row.length; c++) validateField(row[c], rows.length, c);
    rows.push(row);
  }
  return { rows, encoding: decoded.encoding, delimiter, alternatives };
}
