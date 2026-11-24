import example from '../examples/orders.csv';
import { address, messageFor } from './csv.mjs';
import { riskOf } from './dataset.mjs';
import { label } from './labels.mjs';
import { PAGE_COLS, PAGE_ROWS } from './view.mjs';

const $ = selector => document.querySelector(selector);
const engineUrl = URL.createObjectURL(new Blob([$('#engine').textContent], { type: 'text/javascript' }));
let lang = (new URLSearchParams(location.search).get('lang') || navigator.language).toLowerCase().startsWith('zh') ? 'zh' : 'en';
const t = (key, values) => label(key, lang, values);
let source, worker, profile, view, cell, error, saved;
let phase = '';
let viewSerial = 0;
let requestedCell = null;
const numbers = new Set();

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function language() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  $('#lang').textContent = lang === 'zh' ? 'English' : '中文';
  for (const item of document.querySelectorAll('[data-t]')) item.textContent = t(item.dataset.t);
}

function fileName() { return source.pasted ? t('pasted') : source.file.name; }
function outputName() { return fileName().replace(/\.(csv|tsv|tab|txt)$/i, '') + '.cellsteady.xlsx'; }

function detail() {
  $('#inspection').hidden = !cell;
  if (!cell) return;
  const value = view.rows[cell.r - view.rowStart]?.[cell.c - view.colStart] ?? '';
  const kind = riskOf(value);
  $('#cell-address').textContent = address(cell.r, cell.c);
  $('#cell-value').textContent = value === '' ? t('emptyValue') : value;
  let help = numbers.has(cell.c) ? 'numberHelp' : 'textHelp';
  if (profile.columns[cell.c].blockedAt === address(cell.r, cell.c)) help = 'blockedHelp';
  if (kind) help = kind + 'Help';
  $('#cell-help').textContent = t(value === '' ? 'emptyHelp' : help);
}

function selectVisible(preferred) {
  const contains = pos => pos && pos.r >= view.rowStart && pos.r < view.rowStart + view.rows.length &&
    pos.c >= view.colStart && pos.c < Math.min(view.colStart + PAGE_COLS, profile.width);
  if (contains(preferred)) return preferred;
  for (const [r, row] of view.rows.entries()) {
    const c = row.findIndex(value => riskOf(value));
    if (c >= 0) return { r: view.rowStart + r, c: view.colStart + c };
  }
  return view.rows.length ? { r: view.rowStart, c: view.colStart } : null;
}

function renderGrid() {
  const cols = profile.columns.slice(view.colStart, view.colStart + PAGE_COLS);
  const grid = $('#grid');
  grid.style.minWidth = (39 + cols.length * 142) + 'px';
  const head = el('tr');
  const corner = el('th', 'gutter', '#');
  corner.setAttribute('aria-label', t('row'));
  head.append(corner);
  for (const [offset, col] of cols.entries()) {
    const c = view.colStart + offset;
    const th = el('th');
    th.scope = 'col';
    const name = el('span', 'col-name', col.title || col.letter);
    name.title = col.title;
    const selector = el('select', 'mode');
    selector.setAttribute('aria-label', t('typeFor', { c: col.letter }));
    selector.dataset.column = c;
    selector.append(new Option(t('text'), 'text'), new Option(t('number'), 'number'));
    selector.options[1].disabled = !col.canNumber;
    if (col.blockedAt) selector.title = t('blocked', { cell: col.blockedAt });
    selector.value = numbers.has(c) ? 'number' : 'text';
    th.append(el('span', 'col-letter', col.letter), name, selector);
    if (col.blockedAt) {
      const r = Number(col.blockedAt.slice(col.letter.length)) - 1;
      if (r < view.rowStart || r >= view.rowStart + view.rows.length) {
        const jump = el('button', 'link locate', t('seeCell', { cell: col.blockedAt }));
        jump.onclick = () => askView(Math.floor((r - Number(profile.header)) / PAGE_ROWS), view.colPage, { r, c });
        th.append(jump);
      }
    }
    head.append(th);
  }
  grid.tHead.replaceChildren(head);
  const body = document.createDocumentFragment();
  for (const [ri, row] of view.rows.entries()) {
    const r = view.rowStart + ri;
    const tr = el('tr');
    const gutter = el('th', 'gutter', r + 1);
    gutter.scope = 'row';
    tr.append(gutter);
    for (let offset = 0; offset < cols.length; offset++) {
      const c = view.colStart + offset;
      const val = row[offset] ?? '';
      const td = el('td');
      const button = el('button', 'cell', val);
      button.dataset.row = r;
      button.dataset.col = c;
      button.classList.toggle('has-risk', Boolean(riskOf(val)));
      button.classList.toggle('numeric', numbers.has(c) && val !== '');
      button.setAttribute('aria-pressed', String(cell?.r === r && cell.c === c));
      button.setAttribute('aria-label', t('previewCell', { cell: address(r, c) }) + ' · ' + val);
      td.append(button);
      tr.append(td);
    }
    body.append(tr);
  }
  grid.tBodies[0].replaceChildren(body);
  const ranges = [t('colRange', { a: cols[0].letter, b: cols.at(-1).letter })];
  if (view.rows.length) ranges.unshift(t('rowRange', { a: view.rowStart + 1, b: view.rowStart + view.rows.length }));
  $('#page-range').textContent = ranges.join(' · ');
  $('#no-body').hidden = view.rows.length > 0;
  const paging = $('#paging');
  paging.replaceChildren();
  function pageButton(key, rp, cp, disabled) {
    const button = el('button', '', t(key));
    button.disabled = disabled;
    button.dataset.page = key;
    button.onclick = () => askView(rp, cp);
    paging.append(button);
  }
  if (view.rowPages > 1) {
    pageButton('prevRows', view.rowPage - 1, view.colPage, view.rowPage === 0);
    pageButton('nextRows', view.rowPage + 1, view.colPage, view.rowPage === view.rowPages - 1);
  }
  if (view.colPages > 1) {
    pageButton('prevCols', view.rowPage, view.colPage - 1, view.colPage === 0);
    pageButton('nextCols', view.rowPage, view.colPage + 1, view.colPage === view.colPages - 1);
  }
  detail();
}

function render() {
  $('#file-name').textContent = fileName();
  $('#sample-tag').hidden = !source.example;
  $('#sample').hidden = Boolean(source.example);
  $('#export').disabled = !profile || phase !== '';
  $('#export').textContent = t(phase === 'export' ? 'exporting' : 'export');
  $('#source-meta').textContent = profile ? t('shape', { r: profile.rowCount - Number(profile.header), c: profile.width }) +
    ' · ' + profile.encoding.toUpperCase() + ' · ' + t(profile.delimiter) : phase === 'open' ? t('reading') : '';
  $('#error').hidden = !error;
  $('#error').textContent = error ? (['oneFile', 'unexpected'].includes(error.code) ? t(error.code) : messageFor(error.code, error.detail, lang)) : '';
  $('#status').hidden = !saved;
  $('#status').textContent = saved ? t('saved', { name: saved }) : '';
  $('#result').hidden = !profile;
  $('#result').inert = phase === 'export';
  if (!profile) return;
  $('#ambiguous').hidden = !profile.alternatives.length;
  $('#ambiguous').textContent = t('ambiguous', { used: t(profile.delimiter), others: profile.alternatives.map(key => t(key)).join(' / ') });
  $('#risk-count').textContent = profile.riskCount ? t('flags', { n: profile.riskCount }) : t('noFlags');
  const list = $('#risk-list');
  list.replaceChildren();
  for (const [key, issue] of Object.entries(profile.risks)) {
    if (!issue.count) continue;
    const button = el('button', 'risk', t(key) + ' · ' + issue.count);
    button.dataset.risk = key;
    button.title = address(issue.row, issue.col);
    button.onclick = () => askView(Math.floor((issue.row - Number(profile.header)) / PAGE_ROWS),
      Math.floor(issue.col / PAGE_COLS), { r: issue.row, c: issue.col });
    list.append(button);
  }
  $('#uneven').hidden = !profile.uneven;
  $('#uneven').textContent = t('uneven', { n: profile.uneven });
  renderGrid();
}

function askView(rowPage, colPage, preferred = null) {
  requestedCell = preferred;
  worker.postMessage({ type: 'view', serial: ++viewSerial, rowPage, colPage });
}

function save(bytes) {
  const link = el('a');
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  link.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
  link.download = outputName();
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 20000);
  saved = link.download;
}

function load(next, resetSettings = true) {
  worker?.terminate();
  source = next;
  if (resetSettings) {
    $('#encoding').value = 'auto'; $('#delimiter').value = 'auto'; $('#header-row').checked = true;
    $('#settings').open = false;
  }
  phase = 'open';
  profile = view = cell = requestedCell = error = saved = null;
  numbers.clear();
  render();
  let current;
  try { current = new Worker(engineUrl); }
  catch { phase = ''; error = { code: 'unexpected' }; render(); return; }
  worker = current;
  current.onmessage = ({ data }) => {
    if (worker !== current) return;
    if (data.type === 'ready') {
      profile = data.profile; view = data.view; cell = selectVisible(null); phase = '';
    } else if (data.type === 'view') {
      if (data.serial !== viewSerial) return;
      view = data.view; cell = selectVisible(requestedCell); requestedCell = null;
    } else if (data.type === 'file') { phase = ''; save(data.bytes); }
    else if (data.type === 'error') {
      phase = ''; error = data;
      if (data.phase === 'open') $('#settings').open = true;
    }
    render();
  };
  current.onerror = () => {
    if (worker !== current) return;
    phase = ''; error = { code: 'unexpected' }; profile = null; render();
  };
  current.postMessage({ type: 'open', file: source.file, options: {
    filename: source.file.name, header: $('#header-row').checked, encoding: $('#encoding').value, delimiter: $('#delimiter').value,
  } });
}

const demo = () => load({ file: new File([example], 'orders.csv', { type: 'text/csv' }), example: true });
$('#choose').onclick = () => $('#file').click();
$('#file').onchange = event => {
  const file = event.target.files[0]; event.target.value = '';
  if (file) load({ file });
};
$('#sample').onclick = demo;
$('#lang').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; language(); render(); };
for (const id of ['#encoding', '#delimiter', '#header-row']) $(id).onchange = () => load(source, false);
$('#export').onclick = () => {
  if (!profile || phase) return;
  phase = 'export'; saved = error = null;
  render();
  worker.postMessage({ type: 'export', numbers: [...numbers] });
};
$('#grid').onchange = event => {
  const select = event.target.closest('[data-column]');
  if (!select) return;
  const c = Number(select.dataset.column);
  if (select.value === 'number' && profile.columns[c].canNumber) numbers.add(c);
  else numbers.delete(c);
  saved = null; render();
  $('#grid select[data-column="' + c + '"]').focus();
};
$('#grid').onclick = event => {
  const button = event.target.closest('.cell');
  if (!button) return;
  $('#grid .cell[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  cell = { r: Number(button.dataset.row), c: Number(button.dataset.col) };
  button.setAttribute('aria-pressed', 'true'); detail();
};
$('#paste').onclick = () => { $('#paste-box').showModal(); $('#paste-input').focus(); };
$('#close-paste').onclick = () => $('#paste-box').close();
$('#use-paste').onclick = () => {
  const area = $('#paste-input');
  if (!area.value) { area.setCustomValidity(t('emptyPaste')); area.reportValidity(); return; }
  const file = new File([area.value], 'pasted-data.csv', { type: 'text/plain' });
  area.value = ''; $('#paste-box').close(); load({ file, pasted: true });
};
$('#paste-input').oninput = event => event.target.setCustomValidity('');
window.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
window.addEventListener('drop', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  if (event.dataTransfer.files.length === 1) load({ file: event.dataTransfer.files[0] });
  else { error = { code: 'oneFile' }; render(); }
});
language(); demo();
