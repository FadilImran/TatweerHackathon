// Tesseract creates its own dedicated worker. Keep the worker script, core and both languages same-origin.
import { createWorker } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
export function createBillWorker() {
  return createWorker(['eng', 'ara'], 1, {
    workerPath: new URL(workerPath, location.href).href,
    corePath: new URL(corePath, location.href).href,
    langPath: new URL(import.meta.env.BASE_URL + 'ocr', location.href).href,
    workerBlobURL: false,
    cacheMethod: 'none',
  });
}
