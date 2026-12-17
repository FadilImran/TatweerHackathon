import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Camera, Upload, Video } from 'lucide-react';
import { Action } from '../../app/Action';
import { Icon } from '../../app/Icon';
import { scan, startScan } from '../../app/commands';
import { modal, openDialog } from '../../app/dialog';
import { QrCode, recorderHref } from '../../routes/studio/QrCode';

/** The large phone QR code. It carries the public camera route only, never project data. */
export function openLargeCode() {
  openDialog('Record on your phone', <LargeCodeDialog />);
}
/** The in-app recorder. Opening it again (for example Retake) starts a fresh recorder. */
export function openRecorder() {
  openDialog('Record a room', <RecorderDialog />, 'recorder');
}

function LargeCodeDialog() {
  const href = recorderHref();
  return (
    <div className="modal-body phone-link">
      <div>
        <QrCode text={href} />
      </div>
      <h3>Scan with your phone camera</h3>
      <p>
        Open the link, allow camera access and tap Record. You’ll see the model and cooling suggestions on
        your phone. Nothing transfers to this desktop automatically.
      </p>
      <a className="btn primary" href={href}>
        {'Open recorder '}
        <Icon icon={ArrowUpRight} />
      </a>
    </div>
  );
}

type Phase = 'start' | 'opening' | 'ready' | 'recording' | 'finishing' | 'preview' | 'fallback';
const lensClass: Partial<Record<Phase, string>> = {
  ready: 'ready',
  recording: 'recording',
  preview: 'preview',
};
const fallbackText =
  'The browser couldn’t open the recorder. Use Phone camera or upload a saved video. You can also check camera permissions and reopen the recorder.';

function RecorderDialog() {
  const supported =
    typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.MediaRecorder === 'function';
  const [phase, setPhase] = useState<Phase>('start');
  const [status, setStatus] = useState(
    supported
      ? 'The camera records video only. Your footage stays on this device.'
      : 'Use your phone camera or choose a saved video below.',
  );
  const [timer, setTimer] = useState('00:00');
  const video = useRef<HTMLVideoElement>(null);
  // Live resources. `dead` is set once the recorder is closed or replaced.
  const live = useRef({
    stream: undefined as MediaStream | undefined,
    media: undefined as MediaRecorder | undefined,
    interval: undefined as ReturnType<typeof setInterval> | undefined,
    url: undefined as string | undefined,
    clip: undefined as File | undefined,
    dead: false,
  });

  function release() {
    const r = live.current;
    clearInterval(r.interval);
    if (r.media && r.media.state !== 'inactive') r.media.stop();
    r.stream?.getTracks().forEach((track) => track.stop());
    if (video.current) video.current.srcObject = null;
  }
  function fallback() {
    if (live.current.dead) return;
    release();
    setPhase('fallback');
    setStatus(fallbackText);
  }
  function finish() {
    const r = live.current;
    if (r.dead || r.media?.state !== 'recording') return;
    setPhase('finishing');
    setStatus('Preparing your preview…');
    release();
  }

  useEffect(() => {
    const r = live.current;
    function dispose() {
      r.dead = true;
      release();
      if (r.url) {
        video.current?.removeAttribute('src');
        video.current?.load();
        URL.revokeObjectURL(r.url);
        r.url = undefined;
      }
    }
    window.addEventListener('pagehide', dispose);
    return () => {
      window.removeEventListener('pagehide', dispose);
      dispose();
    };
    // Runs once per recorder: release() only reads refs.
  }, []);

  function launch(file?: File) {
    if (file) startScan(file);
  }

  async function openCamera() {
    const r = live.current;
    setPhase('opening');
    try {
      const camera = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (r.dead || !modal().open) {
        camera.getTracks().forEach((t) => t.stop());
        return;
      }
      r.stream = camera;
      const el = video.current!;
      el.srcObject = camera;
      await el.play();
      if (r.dead) return;
      el.style.objectFit = 'contain';
      setPhase('ready');
      setStatus('Keep the camera level. Tap Record when you’re ready.');
      camera.getVideoTracks()[0].onended = () => {
        if (r.media?.state === 'recording') finish();
        else if (!r.clip) fallback();
      };
    } catch {
      fallback();
    }
  }

  function record() {
    const r = live.current;
    try {
      const types = ['video/webm;codecs=vp8', 'video/mp4', 'video/webm'];
      const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t));
      const media = new MediaRecorder(r.stream!, mimeType ? { mimeType, videoBitsPerSecond: 2500000 } : {});
      r.media = media;
      const chunks: Blob[] = [];
      media.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      media.onerror = () => {
        media.onstop = null;
        fallback();
      };
      media.onstop = () => {
        if (r.dead) return;
        if (!chunks.length) {
          fallback();
          return;
        }
        release();
        const type = chunks[0].type || media.mimeType;
        r.clip = new File(chunks, ['room', type.includes('mp4') ? 'mp4' : 'webm'].join('.'), { type });
        r.url = URL.createObjectURL(r.clip);
        const el = video.current!;
        el.src = r.url;
        el.controls = true;
        el.muted = true;
        setPhase('preview');
        setStatus('Review the video. After analysis you can adjust the dimensions and layout.');
      };
      media.start();
      const t = performance.now();
      setPhase('recording');
      setStatus('Turn slowly and keep the centre line level. Recording stops after 60 seconds.');
      r.interval = setInterval(() => {
        const elapsed = Math.floor((performance.now() - t) / 1000);
        setTimer('00:' + String(elapsed).padStart(2, '0'));
        if (elapsed >= 60) finish();
      }, 250);
    } catch {
      fallback();
    }
  }

  const started = phase === 'start' || phase === 'opening';
  return (
    <div className="modal-body camera-body">
      <div id="lens" className={lensClass[phase] ?? ''} hidden={phase === 'fallback'}>
        <video playsInline muted id="live" ref={video} />
        <div className="reticle" />
        <span id="timer">{timer}</span>
        <div id="start-lens" hidden={!started}>
          <Icon icon={Video} />
          <strong>Stand near the centre</strong>
          <p>
            Hold your phone level. Turn slowly in one direction, including every wall. Aim for 15–25 seconds.
          </p>
          {supported && (
            <button
              type="button"
              className="btn primary"
              data-action="enable-camera"
              disabled={phase === 'opening'}
              onClick={() => void openCamera()}
            >
              {phase === 'opening' ? (
                'Waiting for camera…'
              ) : (
                <>
                  <Icon icon={Camera} />
                  Open camera
                </>
              )}
            </button>
          )}
        </div>
      </div>
      <p id="capture-status" role="status">
        {status}
      </p>
      <div id="capture-actions">
        {phase === 'ready' && (
          <button type="button" className="record-btn" id="record-clip" onClick={record}>
            <i />
            Record
          </button>
        )}
        {phase === 'recording' && (
          <button type="button" className="record-btn" id="stop-clip" onClick={finish}>
            <i />
            Stop recording
          </button>
        )}
        {phase === 'preview' && (
          <>
            <button type="button" id="retake" className="btn" onClick={openRecorder}>
              Retake
            </button>
            <button
              type="button"
              id="analyse-clip"
              className="btn primary"
              onClick={() => launch(live.current.clip)}
            >
              Build my room
            </button>
          </>
        )}
      </div>
      <div className="camera-options" id="capture-alternatives" hidden={!started && phase !== 'fallback'}>
        <label className="btn">
          <Icon icon={Video} />
          Phone camera
          <input
            id="native-video"
            type="file"
            accept="video/*"
            capture="environment"
            onChange={(e) => launch(e.currentTarget.files?.[0])}
          />
        </label>
        <Action id="file-scan" label="Upload a file" icon={Upload} onClick={scan} />
      </div>
    </div>
  );
}
