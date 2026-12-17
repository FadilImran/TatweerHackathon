import qrcode from 'qrcode-generator';

// The QR contains the public camera route only. Never include the current
// project's hash, query parameters, media or coordinates.
export const RoomCamera = ({ modal, $, dialog, icon, action, scan, startScan }) => {
  const href =
    (location.protocol === 'https:'
      ? new URL(import.meta.env.BASE_URL, location.href).href
      : 'https://fadilimran.github.io/TatweerHackathon/') + '#record';
  const qr = qrcode(0, 'M');
  qr.addData(href);
  qr.make();
  const code = qr.createSvgTag({ scalable: true, margin: 8, cellSize: 2 });
  function largeCode() {
    dialog(
      'Record on your phone',
      `<div class="modal-body phone-link"><div>${code}</div><h3>Scan with your phone camera</h3><p>Open the link, allow camera access and tap Record. You’ll see the model and cooling suggestions on your phone. Nothing transfers to this desktop automatically.</p><a class="btn primary" href="${href}">Open recorder ${icon('arrow-up-right')}</a></div>`,
    );
  }
  let dispose = null;
  function stop() {
    dispose?.();
    dispose = null;
  }
  modal.addEventListener('close', () => {
    if (!modal.open) stop();
  });
  window.addEventListener('pagehide', stop);
  function recorder() {
    stop();
    const supported = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    dialog(
      'Record a room',
      `<div class="modal-body camera-body">
     <div id="lens"><video playsinline muted id="live"></video><div class="reticle"></div><span id="timer">00:00</span><div id="start-lens">${icon('video')}<strong>Stand near the centre</strong><p>Hold your phone level. Turn slowly in one direction, including every wall. Aim for 15–25 seconds.</p>${supported ? action('enable-camera', 'Open camera', 'camera', 'btn primary') : ''}</div></div>
     <p id="capture-status" role="status">${supported ? 'The camera records video only. Your footage stays on this device.' : 'Use your phone camera or choose a saved video below.'}</p>
     <div id="capture-actions"></div>
     <div class="camera-options" id="capture-alternatives"><label class="btn">${icon('video')}Phone camera<input id="native-video" type="file" accept="video/*" capture="environment"></label>${action('file-scan', 'Upload a file', 'upload')}</div>
   </div>`,
      'recorder',
    );
    let stream,
      media,
      interval,
      url,
      dead = false,
      clip;
    const video = $('live'),
      status = $('capture-status'),
      buttons = $('capture-actions');
    function release() {
      clearInterval(interval);
      if (media && media.state !== 'inactive') media.stop();
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    dispose = () => {
      dead = true;
      release();
      if (url) {
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(url);
      }
    };
    const launch = (file) => {
      if (!file) return;
      stop();
      startScan(file);
    };
    $('native-video').onchange = (e) => launch(e.target.files[0]);
    modal.querySelector('[data-action=file-scan]').onclick = () => {
      stop();
      scan();
    };
    function fallback() {
      if (dead) return;
      release();
      $('lens').hidden = true;
      buttons.replaceChildren();
      $('capture-alternatives').hidden = false;
      status.textContent =
        'The browser couldn’t open the recorder. Use Phone camera or upload a saved video. You can also check camera permissions and reopen the recorder.';
    }
    function finish() {
      if (dead || media?.state !== 'recording') return;
      buttons.replaceChildren();
      status.textContent = 'Preparing your preview…';
      release();
    }
    function record() {
      try {
        const types = ['video/webm;codecs=vp8', 'video/mp4', 'video/webm'];
        const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t));
        media = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 2500000 } : {});
        const chunks = [];
        media.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        media.onerror = () => {
          media.onstop = null;
          fallback();
        };
        media.onstop = () => {
          if (dead) return;
          if (!chunks.length) {
            fallback();
            return;
          }
          release();
          const type = chunks[0].type || media.mimeType;
          clip = new File(chunks, ['room', type.includes('mp4') ? 'mp4' : 'webm'].join('.'), { type });
          url = URL.createObjectURL(clip);
          video.src = url;
          video.controls = true;
          video.muted = true;
          $('lens').className = 'preview';
          status.textContent = 'Review the video. After analysis you can adjust the dimensions and layout.';
          buttons.innerHTML =
            '<button type="button" id="retake" class="btn">Retake</button><button type="button" id="analyse-clip" class="btn primary">Build my room</button>';
          $('retake').onclick = recorder;
          $('analyse-clip').onclick = () => launch(clip);
        };
        media.start();
        const t = performance.now();
        $('lens').className = 'recording';
        buttons.innerHTML = '<button class="record-btn" id="stop-clip"><i></i>Stop recording</button>';
        $('stop-clip').onclick = finish;
        status.textContent = 'Turn slowly and keep the centre line level. Recording stops after 60 seconds.';
        interval = setInterval(() => {
          const elapsed = Math.floor((performance.now() - t) / 1000);
          $('timer').textContent = '00:' + String(elapsed).padStart(2, '0');
          if (elapsed >= 60) finish();
        }, 250);
      } catch {
        fallback();
      }
    }
    const open = modal.querySelector('[data-action=enable-camera]');
    if (open)
      open.onclick = async () => {
        open.disabled = true;
        open.textContent = 'Waiting for camera…';
        try {
          const camera = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          });
          if (dead || !modal.open) {
            camera.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = camera;
          video.srcObject = stream;
          await video.play();
          if (dead) return;
          $('start-lens').hidden = true;
          $('capture-alternatives').hidden = true;
          video.style.objectFit = 'contain';
          $('lens').className = 'ready';
          status.textContent = 'Keep the camera level. Tap Record when you’re ready.';
          buttons.innerHTML =
            '<button type="button" class="record-btn" id="record-clip"><i></i>Record</button>';
          $('record-clip').onclick = record;
          stream.getVideoTracks()[0].onended = () => {
            if (media?.state === 'recording') finish();
            else if (!clip) fallback();
          };
        } catch {
          fallback();
        }
      };
  }
  return { code, largeCode, recorder, stop };
};
