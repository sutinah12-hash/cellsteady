import assert from 'node:assert/strict';
import test from 'node:test';
import { address, columnName, MAX_BYTES, readCsv } from '../src/csv.mjs';
import { checkNumericColumns, columnIndex, decimalScale, prepare, riskOf } from '../src/dataset.mjs';
import { windowOf } from '../src/view.mjs';

const utf8 = value => new TextEncoder().encode(value);
const parse = (value, options) => readCsv(utf8(value), options);

test('CSV records preserve quoted separators, literal quotes, CRLF, spaces and final empty fields', () => {
  const text = 'first,second,third\r\n" a ","b,b","line 1\r\nline ""2"""\r\n,,\r\n\r\nlast,x,';
  assert.deepEqual(parse(text).rows, [
    ['first','second','third'], [' a ','b,b','line 1\r\nline "2"'], ['','',''], [''], ['last','x',''],
  ]);
});

test('separator detection counts logical records, including European decimal commas and embedded newlines', () => {
  assert.equal(parse('id;amount;note\n001;12,50;"a,b\nand,c"\n002;1,20;end').delimiter,'semicolon');
  assert.equal(parse('a\tb\n1\t2').delimiter,'tab');
  assert.equal(parse('a|b\n1|2').delimiter,'pipe');
  assert.deepEqual(parse('"one, column"\n"1,2"').rows,[['one, column'],['1,2']]);
  assert.deepEqual(parse('a|b\n1|2',{ delimiter:'comma' }).rows,[['a|b'],['1|2']]);
});

test('ambiguous separators are visible and a TSV filename breaks a structural tie', () => {
  const text = 'one,two\tthree\nx,y\tz';
  const guessed = parse(text, { filename: 'example.tsv' });
  assert.equal(guessed.delimiter, 'tab');
  assert.deepEqual(guessed.alternatives, ['comma']);
  assert.deepEqual(guessed.rows[1], ['x,y', 'z']);
  assert.deepEqual(parse(text, { delimiter: 'comma' }).alternatives, []);
});

test('UTF-8 and UTF-16 BOMs decode automatically; ambiguous legacy input needs an explicit choice', () => {
  assert.equal(parse('\ufeff编号,金额\n001,2').rows[0][0], '编号');
  const le = Buffer.from('\ufeff编号,金额\n001,2','utf16le');
  assert.equal(readCsv(le).encoding,'utf-16le');
  const be = Buffer.from(le).swap16();
  assert.equal(readCsv(be).rows[0][0],'编号');
  const gb = Uint8Array.of(0xb1,0xe0,0xba,0xc5,0x2c,0x78,0x0a,0x30,0x31,0x2c,0x32);
  assert.throws(() => readCsv(gb), e => e.code === 'encoding');
  assert.equal(readCsv(gb,{encoding:'gb18030'}).rows[0][0],'编号');
  assert.equal(readCsv(Uint8Array.of(0x63,0x61,0x66,0xe9),{encoding:'windows-1252'}).rows[0][0],'café');
});

test('malformed quotes, unsupported cells, and oversized inputs fail without truncating rows', () => {
  assert.throws(() => parse('a,b\n1,"oops'), e => e.code === 'quotes' && e.detail === 'B2');
  assert.throws(() => parse('a,b\n"x"z,2'));
  assert.throws(() => parse(''), e => e.code === 'empty');
  assert.throws(() => parse('a\n' + 'x'.repeat(32768)), e => e.code === 'length' && e.detail === 'A2');
  assert.throws(() => parse('a\nx\u0007y'), e => e.code === 'control');
  assert.throws(() => parse('a\n"' + '\n'.repeat(254) + '"'), e => e.code === 'breaks');
  assert.throws(() => parse(','.repeat(16384)), e => e.code === 'wide');
  assert.throws(() => readCsv(new Uint8Array(MAX_BYTES + 1)), e => e.code === 'size');
  assert.throws(() => readCsv(Uint8Array.of(0x50,0x4b,3,4)), e => e.code === 'workbook');
});

test('risk flags identify source addresses and conservative numeric eligibility across the full file', () => {
  const rows = ['id,amount','0001,12.00',...Array(20).fill('ok,2.50'),'123456789012345678,7x','DEC-01,'];
  const { profile } = prepare(utf8(rows.join('\n')));
  assert.equal(profile.riskCount,3);
  assert.deepEqual(profile.risks.precision,{count:1,row:22,col:0});
  assert.equal(profile.columns[1].blockedAt, 'B23');
  assert.throws(() => checkNumericColumns(profile,[1]), e => e.code === 'number' && e.detail === 'B23');
  assert.equal(riskOf('12E+5'),'exponent');
  assert.equal(riskOf('=1+1'),'expression');
  assert.equal(riskOf('-7.25'),null);
});

test('numbers are opt-in and limited to ordinary, representable decimals', () => {
  for (const value of ['-0','-0.00','001','+2',' 2','2 ','1e6','1,50','1234567890123456','0.0000000000000001']) assert.equal(decimalScale(value),null,value);
  assert.equal(decimalScale('-7.25'),2);
  assert.equal(decimalScale('0.000000000000001'),15);
  assert.equal(decimalScale('999999999999999'),0);
  assert.equal(decimalScale('0.00'),2);
  const data = prepare(utf8('type,amount\nid,12.50\nother,\nx,0'));
  assert.deepEqual([...checkNumericColumns(data.profile,[1])],[1]);
  assert.throws(() => checkNumericColumns(data.profile,[2]), e => e.code === 'column');
  assert.equal(prepare(utf8('001\n2'),{header:false}).profile.risks.zero.row,0);
});

test('uneven rows keep later columns; paged previews keep absolute worksheet coordinates', () => {
  const text = ['a,b',...Array(8).fill('10,20'),'1,2,3,4,5,0009'].join('\n');
  const data = prepare(utf8(text));
  assert.equal(data.profile.width,6);
  assert.equal(data.profile.uneven,1);
  const view = windowOf(data,1,1);
  assert.equal(view.rowStart,8);
  assert.deepEqual(view.rows,[[],['0009']]);
  assert.equal(address(9,5),'F10');
  assert.equal(columnName(16383),'XFD');
  assert.equal(columnIndex('xFd'),16383);
  assert.throws(() => columnIndex('XFE'));
});
