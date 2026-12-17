import { openDialog } from '../app/dialog';
import { arabic } from '../app/store';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

let installPrompt: InstallPrompt | undefined;
let ready = false;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event as InstallPrompt;
});
if ('serviceWorker' in navigator)
  void navigator.serviceWorker.ready.then(() => {
    ready = true;
  });

export async function installApp() {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = undefined;
    await prompt.prompt();
    return;
  }
  const ar = arabic();
  openDialog(
    ar ? 'تثبيت رواق' : 'Install Riwaq',
    <div className="modal-body advice">
      <h3>
        {ready
          ? ar
            ? 'جاهز للاستخدام دون اتصال'
            : 'Available offline'
          : ar
            ? 'بانتظار التخزين دون اتصال'
            : 'Offline cache pending'}
      </h3>
      <p>
        {ar
          ? 'افتح الموقع عبر HTTPS وانتظر تحميل نموذج الرؤية والملفات. اختر «إضافة إلى الشاشة الرئيسية» من قائمة المشاركة في سفاري أو تثبيت التطبيق من قائمة المتصفح. تتطلب الخرائط والتنبؤات والاتصال بالأجهزة الإنترنت.'
          : 'Open the HTTPS site and use scanning and bill reading once online to cache their models. Use Share → Add to Home Screen in Safari or Install app in your browser menu. Live weather, new locations, map tiles and connected devices require a network.'}
      </p>
    </div>,
  );
}
