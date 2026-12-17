import { build } from './stitch';
self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await build(data.frames, data.turn, data.room));
  } catch {
    self.postMessage({ error: 'Unable to reconstruct these frames.' });
  }
};
