export function runWorker<T>(worker: Worker, message: unknown, transfer: Transferable[] = []) {
  return new Promise<T>((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data));
    worker.onerror = () => reject(Error('Could not start on-device processing.'));
    worker.postMessage(message, transfer);
  });
}
