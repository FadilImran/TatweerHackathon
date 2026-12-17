import qrcode from 'qrcode-generator';
import * as Rooms from '../../routes/rooms/data';

export const createSharing = function ({
  fmt,
  directions,
  current,
  state,
  dialog,
  action,
  $,
  modal,
  esc,
  cities,
  city,
  addRooms,
}) {
  function share() {
    const file = location.protocol === 'file:';
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const payload = Rooms.shareData(current(), state);
    const page = location.href.split('#')[0];
    const url = page + '#share=' + encodeURIComponent(JSON.stringify(payload));
    dialog(
      'Share a room',
      `<div class="modal-body"><p>Share the current design and baseline. Photos and videos stay on this device.</p>
      ${
        file || local
          ? '<p class="notice">Use the project file to move a room between devices. When you open Riwaq at a network address, this panel also shows a QR code.</p>'
          : `<div id="qr"></div><p class="sub" id="qr-caption">Scan with your phone to open Riwaq. A local network link requires both devices on the same Wi-Fi.</p>
         <label class="check"><input id="transfer" type="checkbox">Include this room’s settings in the code</label>`
      }
      <div class="modal-actions">${action('import', 'Import file', 'upload')}${action('download', 'Save room', 'download', 'btn primary')}</div>
      <input type="file" id="import-file" accept=".json,application/json" hidden><p id="import-error" class="error"></p></div>`,
    );
    if ($('qr')) {
      const drawCode = () => {
        const qr = qrcode(0, 'L');
        qr.addData($('transfer').checked ? url : page);
        try {
          qr.make();
          $('qr').innerHTML = qr.createSvgTag({ scalable: true, margin: 12 });
        } catch {
          $('qr').textContent = 'Use Save room for this larger plan.';
        }
      };
      $('transfer').onchange = drawCode;
      drawCode();
    }
    modal.querySelector('[data-action="download"]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      );
      a.download = 'riwaq-room.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    $('import-file').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        if (file.size > 50000) throw new Error('Too large');
        previewImport(JSON.parse(await file.text()));
      } catch {
        $('import-error').textContent = 'Choose a valid Riwaq room file.';
      }
    };
  }
  function previewImport(data) {
    data = Rooms.importData(data);
    const localWeather =
      Object.hasOwn(cities, data.place) && !['cityDevice', 'cityPinHome', 'cityPinLab'].includes(data.place);
    dialog(
      'Import room',
      `<div class="modal-body"><h3>${esc(data.plan.name)}</h3>
      <p>${fmt(data.plan.width * data.plan.depth, 2)} m² · ${data.plan.temp}°C · ${directions[data.plan.facing]} facing</p>
      <p class="sub">Importing adds this room and uses ${esc(localWeather ? cities[data.place].name : city().name)} for the project. ${localWeather ? '' : 'The original custom location is unavailable here.'}</p>
      <div class="modal-actions">${action('close', 'Cancel')}<button class="btn primary" id="accept-room">Import room</button></div></div>`,
    );
    $('accept-room').onclick = () => {
      if (localWeather) {
        state.place = data.place;
        state.locationMode = 'manual';
      }
      if (Number.isFinite(data.tariff) && data.tariff >= 0 && data.tariff <= 99) state.tariff = data.tariff;
      if (Number.isFinite(data.carbon) && data.carbon >= 0 && data.carbon <= 10) state.carbon = data.carbon;
      addRooms([{ plan: data.plan, base: data.base }]);
    };
  }
  return { share, previewImport };
};
