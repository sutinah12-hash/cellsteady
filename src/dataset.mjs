import { address, columnName, InputError, readCsv } from './csv.mjs';

export const RISK_TYPES = ['zero', 'precision', 'exponent', 'date', 'expression'];
const DATE_LIKE = /^(?:\d{1,4}[-/]\d{1,2}(?:[-/]\d{1,4})?(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,2}:\d{2}(?::\d{2})?|(?:jan|feb|mar(?:ch)?|apr|may|jun|jul|aug|sep(?:t)?|oct|nov|dec)[ -]?\d{1,4}|\d{1,2}[ -]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep(?:t)?|oct|nov|dec))$/i;

export function riskOf(value) {
  const v = value.trim();
  if (/^[+-]?0\d+(?:\.\d+)?$/.test(v)) return 'zero';
  if (/^[+-]?\d+(?:\.\d+)?$/.test(v)) {
    const digits = v.replace(/^[+-]/, '').replace('.', '').replace(/^0+/, '');
    if (digits.length > 15) return 'precision';
  }
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)e[+-]?\d+$/i.test(v)) return 'exponent';
  if (DATE_LIKE.test(v)) return 'date';
  if (/^[=+@-]/.test(v) && !/^-\d+(?:\.\d+)?$/.test(v)) return 'expression';
  return null;
}

export function decimalScale(value) {
  const parts = /^-?(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!parts) return null;
  const fraction = parts[2] ?? '';
  const digits = (parts[1] + fraction).replace(/^0+/, '');
  if (fraction.length > 15 || digits.length > 15 || (!digits && value.startsWith('-'))) return null;
  return fraction.length;
}

export function prepare(bytes, options = {}) {
  const { rows, encoding, delimiter, alternatives } = readCsv(bytes, options);
  const header = options.header !== false;
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const columns = Array.from({ length: width }, (_, c) => ({
    letter: columnName(c), title: header ? rows[0][c] ?? '' : '',
    canNumber: false, blockedAt: '', width: 10,
  }));
  const risks = Object.fromEntries(RISK_TYPES.map(key => [key, { count: 0 }]));
  let uneven = 0;
  let riskCount = 0;
  for (const [r, row] of rows.entries()) {
    if (row.length !== rows[0].length) uneven++;
    for (const [c, value] of row.entries()) {
      const column = columns[c];
      if (r < 100 && column.width < 48) {
        const visible = value.slice(0, 48).replace(/[^\u0000-\u007f]/gu, 'xx');
        column.width = Math.max(column.width, Math.min(48, visible.length + 3));
      }
      if ((r === 0 && header) || value === '') continue;
      if (!column.blockedAt) {
        if (decimalScale(value) === null) { column.blockedAt = address(r, c); column.canNumber = false; }
        else column.canNumber = true;
      }
      const kind = riskOf(value);
      if (kind) {
        riskCount++;
        const item = risks[kind];
        if (item.count === 0) { item.row = r; item.col = c; }
        item.count++;
      }
    }
  }
  return { rows, profile: { encoding, delimiter, alternatives, header, columns, risks, riskCount, uneven, rowCount: rows.length, width } };
}

export function checkNumericColumns(profile, selected) {
  const indices = new Set(selected);
  for (const index of indices) {
    const col = profile.columns[index];
    if (!Number.isInteger(index) || !col) throw new InputError('column', String(index));
    if (!col.canNumber) throw new InputError('number', col.blockedAt || col.letter);
  }
  return indices;
}

export function columnIndex(label) {
  const upper = label.toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(upper)) throw new InputError('column', label);
  let result = 0;
  for (const char of upper) result = result * 26 + char.charCodeAt(0) - 64;
  if (result > 16384) throw new InputError('column', label);
  return result - 1;
}
