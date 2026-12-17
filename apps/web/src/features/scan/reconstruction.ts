import { runWorker } from '../../workers/run';
import type { Reconstruction, RoomExtent, StitchFrame } from './types';
export { sample } from './geometry';
export async function build(frames: StitchFrame[], turn = 0, room: RoomExtent = {}) {
  const worker = new Worker(new URL('../../workers/reconstruction.worker.ts', import.meta.url), {
    type: 'module',
  });
  try {
    return await runWorker<Reconstruction>(worker, { frames, turn, room });
  } finally {
    worker.terminate();
  }
}
