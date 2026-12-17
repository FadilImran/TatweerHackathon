import { runWorker } from '../../workers/run';
export { sample } from './geometry';
export async function build(frames, turn = 0, room = {}) {
  const worker = new Worker(new URL('../../workers/reconstruction.worker.ts', import.meta.url), {
    type: 'module',
  });
  try {
    return await runWorker(worker, { frames, turn, room });
  } finally {
    worker.terminate();
  }
}
