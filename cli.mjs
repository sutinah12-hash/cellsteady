#!/usr/bin/env node
import { open, readFile, stat, unlink } from 'node:fs/promises';
import { parse } from 'node:path';
import { parseArgs } from 'node:util';
import { address, InputError, MAX_BYTES } from './src/csv.mjs';
import { columnIndex, prepare } from './src/dataset.mjs';
import { makeWorkbook } from './src/xlsx.mjs';

const help = [
  'CellSteady · CSV to Excel with explicit cell types',
  '  node cli.mjs inspect INPUT [--json]',
  '  node cli.mjs convert INPUT [-o OUTPUT.xlsx] [--numbers D,F]',
  '  Both commands accept --no-header, --delimiter auto|comma|semicolon|tab|pipe',
  '  and --encoding auto|utf-8|utf-16le|utf-16be|gb18030|windows-1252.',
].join('\n');

async function writeNew(path, bytes) {
  const file = await open(path, 'wx');
  try { await file.writeFile(bytes); }
  catch (error) { await file.close(); await unlink(path); throw error; }
  await file.close();
}

async function main(args) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true,
    options: {
      output: { type: 'string', short: 'o' }, numbers: { type: 'string' }, encoding: { type: 'string' },
      delimiter: { type: 'string' }, 'no-header': { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) { console.log(help); return; }
  const [command, input] = positionals;
  if (positionals.length !== 2 || !['inspect', 'convert'].includes(command)) throw new Error(help);
  if ((command === 'inspect' && (values.output || values.numbers)) || (command === 'convert' && values.json)) throw new Error(help);
  if ((await stat(input)).size > MAX_BYTES) throw new InputError('size');
  const dataset = prepare(await readFile(input), { filename: input, encoding: values.encoding, delimiter: values.delimiter, header: !values['no-header'] });
  const { profile } = dataset;
  if (profile.alternatives.length) {
    console.error('Several separators fit. Using ' + profile.delimiter + '. Other candidates: ' + profile.alternatives.join(', ') + '. Override with --delimiter.');
  }
  if (command === 'inspect') {
    if (values.json) console.log(JSON.stringify(profile, null, 2));
    else {
      console.log(profile.rowCount + ' records · ' + profile.width + ' columns · ' + profile.encoding + ' · ' + profile.delimiter);
      for (const [kind, item] of Object.entries(profile.risks)) {
        if (item.count) console.log(kind + ': ' + item.count + ' · first at ' + address(item.row, item.col));
      }
      console.log('Numeric-eligible columns: ' + (profile.columns.filter(c => c.canNumber).map(c => c.letter).join(', ') || 'none'));
    }
    return;
  }
  const parts = parse(input);
  const output = values.output ?? (input.slice(0, input.length - parts.ext.length) + '.cellsteady.xlsx');
  if (!output.toLowerCase().endsWith('.xlsx')) throw new Error('Choose an output filename ending in .xlsx.');
  const numbers = values.numbers === undefined ? [] : values.numbers.split(',').map(label => columnIndex(label.trim()));
  await writeNew(output, makeWorkbook(dataset, numbers));
  console.log('Saved ' + output);
}

try { await main(process.argv.slice(2)); }
catch (error) {
  console.error(error.code === 'EEXIST' ? 'Output exists. Choose a new filename.' : error.message);
  process.exitCode = 2;
}
