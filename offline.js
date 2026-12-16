(function () {
  'use strict';
  let task = Promise.resolve(),
    db,
    installPrompt,
    ready = false;
  function open() {
    if (db) return db;
    db = new Promise((resolve, reject) => {
      const job = indexedDB.open('riwaq-scans', 1);
      job.onupgradeneeded = () => job.result.createObjectStore('rooms');
      job.onsuccess = () => resolve(job.result);
      job.onerror = () => reject(job.error);
    });
    return db;
  }
  async function transaction(items) {
    const conn = await open();
    return new Promise((resolve, reject) => {
      const tx = conn.transaction('rooms', items ? 'readwrite' : 'readonly');
      const store = tx.objectStore('rooms');
      const job = items ? (items.length ? store.put(items, 'saved') : store.clear()) : store.get('saved');
      tx.oncomplete = () => resolve(job.result || []);
      tx.onabort = () => reject(tx.error);
    });
  }
  let timer;
  const vault = (window.ScanVault = {
    enabled: false,
    async read() {
      if (!window.indexedDB) return [];
      const items = await transaction();
      items.forEach((e) => {
        Rooms.validateRoom(e.plan);
        Rooms.validateRoom(e.base);
      });
      vault.enabled = items.length > 0;
      return items;
    },
    write(items) {
      clearTimeout(timer);
      task = task
        .catch(() => {})
        .then(() => transaction(items))
        .then(() => {
          vault.enabled = items.length > 0;
        });
      return task;
    },
    queue(items, notify) {
      clearTimeout(timer);
      const sync = () => vault.write(items).catch(() => notify('Unable to update saved scans.'));
      if (!items.length) sync();
      else timer = setTimeout(sync, 350);
    },
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
  });
  if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
    navigator.serviceWorker
      .register('sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then(() => (ready = true))
      .catch(() => {
        ready = false;
      });
  }
  window.RiwaqInstall = async (dialog, ar) => {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      await prompt.prompt();
      return;
    }
    dialog(
      ar() ? 'تثبيت رواق' : 'Install Riwaq',
      `<div class="modal-body advice"><h3>${ready ? (ar() ? 'جاهز للاستخدام دون اتصال' : 'Available offline') : ar() ? 'بانتظار التخزين دون اتصال' : 'Offline cache pending'}</h3>
   <p>${ar() ? 'افتح الموقع عبر HTTPS وانتظر تحميل نموذج الرؤية والملفات. اختر «إضافة إلى الشاشة الرئيسية» من قائمة المشاركة في سفاري أو تثبيت التطبيق من قائمة المتصفح. تتطلب الخرائط والتنبؤات والاتصال بالأجهزة الإنترنت.' : 'Open the HTTPS site and let the app download its local vision and bill models. Use Share → Add to Home Screen in Safari or Install app in your browser menu. Live weather, new locations, map tiles and connected devices require a network.'}</p></div>`,
    );
  };
})();
