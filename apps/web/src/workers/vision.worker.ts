import * as ort from 'onnxruntime-web/wasm';

let session: Promise<ort.InferenceSession> | undefined;
self.onmessage = async ({
  data: { data, size, base },
}: MessageEvent<{ data: Float32Array; size: number; base: string }>) => {
  try {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.wasmPaths = base;
    session ??= ort.InferenceSession.create(base + 'mobile-seg.onnx', { executionProviders: ['wasm'] });
    const network = await session;
    const input = new ort.Tensor('float32', data, [1, 3, size, size]);
    const result = await network.run({ [network.inputNames[0]]: input });
    const logits = result[network.outputNames[0]];
    const [, count, h, w] = logits.dims;
    const pixels = w * h;
    const best = new Float32Array(pixels).fill(-Infinity);
    const ids = new Uint8Array(pixels);
    for (let c = 0; c < count; c++) {
      for (let i = 0; i < pixels; i++) {
        const score = (logits.data as Float32Array)[c * pixels + i];
        if (score > best[i]) {
          best[i] = score;
          ids[i] = c;
        }
      }
    }

    self.postMessage({ ids, w, h, count }, { transfer: [ids.buffer] });
  } catch {
    session = undefined;
    self.postMessage({ error: 'Unable to load or run the local vision model.' });
  }
};
