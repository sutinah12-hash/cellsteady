import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { prepare } from '../src/dataset.mjs';
import { makeWorkbook } from '../src/xlsx.mjs';

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
try {
  const context = await browser.newContext({ offline: true, locale: 'en-US', viewport: { width: 1180, height: 760 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], network = [];
  page.on('pageerror', err => errors.push(err.message));
  context.on('request', req => { if (/^https?:/.test(req.url())) network.push(req.url()); });
  const ready = () => page.locator('#result:not([hidden])').waitFor();
  async function choose(name, bytes) {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#choose').click()]);
    await picker.setFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(bytes) });
    await page.locator('#file-name').filter({hasText:name}).waitFor();
  }
  await page.goto(new URL('../docs/index.html?lang=en',import.meta.url).href);
  await ready();
  assert.equal(await page.locator('#risk-count').textContent(),'12 values to check');
  assert.equal(await page.locator('[data-column="0"] option[value=number]').isDisabled(),true);
  await page.locator('[data-column="3"]').selectOption('number');
  await page.locator('[data-risk=precision]').click();
  await page.locator('#cell-address').filter({hasText:'A2'}).waitFor();
  if (process.argv.includes('--capture')) {
    const dest = new URL('../assets/', import.meta.url);
    await mkdir(dest, {recursive:true});
    await page.evaluate(() => document.activeElement.blur());
    await page.screenshot({path:fileURLToPath(new URL('preview.png', dest)),fullPage:true});
    await page.locator('#lang').click();
    await page.evaluate(() => document.activeElement.blur());
    await page.screenshot({path:fileURLToPath(new URL('preview.zh-CN.png', dest)),fullPage:true});
    await page.locator('#lang').click();
  }
  const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
  assert.equal(download.suggestedFilename(),'orders.cellsteady.xlsx');
  const sample = await readFile(new URL('../examples/orders.csv',import.meta.url));
  assert.deepEqual(await readFile(await download.path()), Buffer.from(makeWorkbook(prepare(sample),[3])));

  await page.locator('#paste').click();
  await page.locator('#paste-input').fill('ID\tAmount\n0001\t8.50');
  await page.locator('#use-paste').click(); await ready();
  assert.match(await page.locator('#source-meta').textContent(),/Tab/);
  assert.equal(await page.locator('#cell-value').textContent(),'0001');
  await page.locator('#settings summary').click();
  await page.locator('#header-row').uncheck(); await ready();
  assert.equal(await page.locator('.cell[data-row="0"][data-col="0"]').textContent(),'ID');

  const legacy = Buffer.concat([Buffer.from([0xb1,0xe0,0xba,0xc5]),Buffer.from(',Value\n00007,125.00')]);
  await choose('legacy.csv',legacy);
  await page.locator('#error').filter({hasText:'encoding'}).waitFor();
  assert.equal(await page.locator('#export').isDisabled(),true);
  await page.locator('#encoding').selectOption('gb18030'); await ready();
  assert.equal(await page.locator('.col-name').first().textContent(),'编号');
  assert.equal(await page.locator('#cell-value').textContent(),'00007');

  const uneven = ['a,b',...Array(8).fill('10,20'),'1,2,3,4,5,0009'].join('\n');
  await choose('uneven.csv',uneven); await ready();
  assert.equal(await page.locator('#uneven').isVisible(),true);
  await page.locator('[data-risk=zero]').click();
  await page.locator('#cell-address').filter({hasText:'F10'}).waitFor();
  assert.equal(await page.locator('#cell-value').textContent(),'0009');
  await page.locator('[data-page=prevRows]').click();
  await page.locator('#page-range').filter({hasText:'Rows 2–8'}).waitFor();

  await choose('ambiguous.tsv','one,two\tthree\nx,y\tz'); await ready();
  assert.match(await page.locator('#ambiguous').innerText(),/Using Tab/);
  await page.locator('#settings summary').click();
  await page.locator('#delimiter').selectOption('comma'); await ready();
  assert.equal(await page.locator('#ambiguous').isVisible(),false);
  await choose('mixed.csv',['sku,amount',...Array(9).fill('a,1.20'),'b,N/A'].join('\n')); await ready();
  await page.getByRole('button',{name:'See B11'}).click();
  await page.locator('#cell-address').filter({hasText:'B11'}).waitFor();
  assert.equal(await page.locator('#cell-value').textContent(),'N/A');
  assert.match(await page.locator('#cell-help').innerText(),/first value/);

  await choose('broken.csv','x,y\n"open,2');
  await page.locator('#error').filter({hasText:'A2'}).waitFor();
  assert.equal(await page.locator('#export').isDisabled(),true);
  await page.locator('#sample').click(); await ready();
  assert.equal(await page.locator('[data-column="3"]').inputValue(),'text');
  await page.locator('#lang').click();
  await page.setViewportSize({width:360,height:740});
  assert.equal(await page.locator('#export').textContent(),'下载 Excel 文件');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['code;rate\n0003;1.25'], 'drop.csv'));
    window.dispatchEvent(new DragEvent('drop',{ dataTransfer:transfer,bubbles:true,cancelable:true }));
  });
  await page.locator('#file-name').filter({hasText:'drop.csv'}).waitFor(); await ready();
  assert.match(await page.locator('#source-meta').textContent(),/分号/);
  assert.deepEqual(network,[]);
  assert.deepEqual(errors,[]);
  console.log('Offline Chrome passed: downloaded workbook equals CLI output; file picker, paste, drop, encoding recovery, date/ID review, page jumps, malformed inputs, language switch and mobile layout.');
} finally { await browser.close(); }
