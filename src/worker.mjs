import { InputError, MAX_BYTES } from './csv.mjs';
import { prepare } from './dataset.mjs';
import { windowOf } from './view.mjs';
import { makeWorkbook } from './xlsx.mjs';

let dataset;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'open') {
      if (data.file.size > MAX_BYTES) throw new InputError('size');
      dataset = prepare(new Uint8Array(await data.file.arrayBuffer()), data.options);
      self.postMessage({ type: 'ready', profile: dataset.profile, view: windowOf(dataset) });
    } else if (data.type === 'view' && dataset) {
      self.postMessage({ type: 'view', serial: data.serial, view: windowOf(dataset, data.rowPage, data.colPage) });
    } else if (data.type === 'export' && dataset) {
      const bytes = makeWorkbook(dataset, data.numbers);
      self.postMessage({ type: 'file', bytes }, [bytes.buffer]);
    }
  } catch (error) {
    self.postMessage({ type: 'error', code: error.code || 'unexpected', detail: error.detail || '', phase: data.type });
  }
};
