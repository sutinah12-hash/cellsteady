import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { prepare } from '../src/dataset.mjs';
import { makeWorkbook } from '../src/xlsx.mjs';

const sample = await readFile(new URL('../examples/orders.csv',import.meta.url));
const cli = fileURLToPath(new URL('../cli.mjs',import.meta.url));
const run = promisify(execFile);
const part = (zip,path) => strFromU8(zip[path]);

test('a real XLSX package uses string cells for identifiers and formula-like text; selected amounts are numeric', () => {
  const data = prepare(sample);
  const zip = unzipSync(makeWorkbook(data,[3]));
  assert.ok(zip['[Content_Types].xml'] && zip['xl/_rels/workbook.xml.rels']);
  const sheet = part(zip,'xl/worksheets/sheet1.xml');
  const sst = part(zip,'xl/sharedStrings.xml');
  assert.match(sheet,/<c r="A2" t="s"/);
  assert.match(sheet,/<c r="D2" t="n" s="5"><v>19\.90<\/v>/);
  assert.match(sheet,/<c r="E4" t="s"/);
  assert.doesNotMatch(sheet,/<f(?:\s|>)/);
  for (const original of ['781409235670001234','00123','03-04','12E5','=1+1','杭州']) assert.ok(sst.includes('>'+original+'</t>'));
  const allText = part(unzipSync(makeWorkbook(data)),'xl/worksheets/sheet1.xml');
  assert.doesNotMatch(allText,/ t="n"/);
});

test('Open XML escapes literal token spellings, markup, carriage returns and surrounding whitespace', () => {
  const input = 'text\n" <&>_x0041_ \r\n "';
  const zip = unzipSync(makeWorkbook(prepare(Buffer.from(input))));
  assert.ok(part(zip,'xl/sharedStrings.xml').includes('<t xml:space="preserve"> &lt;&amp;&gt;_x005F_x0041_ &#13;\n </t>'));
});

test('CLI inspect, conversion, unsafe-number rejection and output collision work at the normal entry point', async t => {
  const dir = await mkdtemp(join(tmpdir(),'cellsteady-cli-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const src = join(dir,'orders.csv');
  const out = join(dir,'orders.cellsteady.xlsx');
  await writeFile(src,sample);
  const inspect = await run(process.execPath,[cli,'inspect',src,'--json']);
  assert.equal(JSON.parse(inspect.stdout).columns[3].canNumber,true);
  await assert.rejects(run(process.execPath,[cli,'convert',src,'--numbers','A']), e => e.code === 2 && /A2/.test(e.stderr));
  await run(process.execPath,[cli,'convert',src,'--numbers','D']);
  const bytes = await readFile(out);
  assert.deepEqual(bytes,Buffer.from(makeWorkbook(prepare(sample),[3])));
  await assert.rejects(run(process.execPath,[cli,'convert',src]), e => e.code === 2 && /exists/.test(e.stderr));
  assert.deepEqual(await readFile(out),bytes);
});
