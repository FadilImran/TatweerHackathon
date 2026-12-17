let installPrompt;
let ready = false;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
});
if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(() => (ready = true));
export const RiwaqInstall = async (dialog, ar) => {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
    return;
  }
  dialog(
    ar() ? 'تثبيت رواق' : 'Install Riwaq',
    `<div class="modal-body advice"><h3>${ready ? (ar() ? 'جاهز للاستخدام دون اتصال' : 'Available offline') : ar() ? 'بانتظار التخزين دون اتصال' : 'Offline cache pending'}</h3>
   <p>${ar() ? 'افتح الموقع عبر HTTPS وانتظر تحميل نموذج الرؤية والملفات. اختر «إضافة إلى الشاشة الرئيسية» من قائمة المشاركة في سفاري أو تثبيت التطبيق من قائمة المتصفح. تتطلب الخرائط والتنبؤات والاتصال بالأجهزة الإنترنت.' : 'Open the HTTPS site and use scanning and bill reading once online to cache their models. Use Share → Add to Home Screen in Safari or Install app in your browser menu. Live weather, new locations, map tiles and connected devices require a network.'}</p></div>`,
  );
};
