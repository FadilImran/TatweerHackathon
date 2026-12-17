import { api } from '../../lib/api';
import { useSync } from '../../lib/sync';
import { Thermal, Planning } from '@riwaq/model';
import { scenario } from '@riwaq/ai/offline';
import { cloudReply } from './stream';
export const RiwaqAdvisor = ({
  $,
  show,
  tr,
  city,
  r,
  state,
  now,
  esc,
  energy,
  amount,
  fmt,
  apply,
  arabic,
  modal,
}) => {
  const quick = [
    tr('What if I set 26°C?', 'ماذا لو ضبطت ٢٦ درجة؟'),
    tr('Add shading', 'تظليل النافذة'),
    tr('Best upgrade', 'أفضل تحسين'),
    tr('Cool from 12 to 22', 'تبريد من ١٢ إلى ٢٢'),
  ];
  show(`<p>${tr('Ask about temperature, hours, AC size, shading or upgrades. A small local classifier matches your question to a simulation. Voice input may use your browser’s online speech service.', 'اسأل عن الحرارة أو أوقات التبريد أو سعة المكيف أو التظليل والتحسينات. يحدد مصنّف محلي المحاكاة المناسبة. قد يستخدم المتصفح خدمة صوتية عبر الإنترنت.')}</p>
   <div id="thread" aria-live="polite"></div><div class="home-nav">${quick.map((v, i) => `<button class="btn" data-quick="${i}">${v}</button>`).join('')}</div>
   <label><input type="checkbox" id="online-advisor"> ${tr('Use online AI for this synced room. Your question goes to the configured provider. Leave out personal details.', 'استخدام الذكاء الاصطناعي للغرفة المتزامنة. يُرسل سؤالك إلى المزود. تجنب البيانات الشخصية.')}</label>
   <form class="chat-box" id="ask"><input id="question" required maxlength="240" aria-label="${tr('Question', 'سؤال')}" placeholder="${quick[0]}"><button class="btn" type="button" id="speak">${tr('Speak', 'تحدث')}</button><button class="btn primary">${tr('Ask', 'اسأل')}</button></form><p role="status" id="speech"></p>`);
  const input = $('question'),
    thread = $('thread'),
    form = $('ask');
  form.onsubmit = async (e) => {
    e.preventDefault();
    if ($('online-advisor').checked && (await cloudReply(thread, input, modal, r, state))) return;
    const { patch, intent } = scenario(input.value, r, city(), state);
    const next = { ...r, ...patch },
      test = Thermal.evaluate(next, city());
    const saved = now.energy - test.energy,
      cost = Planning.bill(now, state) - Planning.bill(test, state);
    const changes = Object.keys(patch).filter((k) => r[k] !== next[k]);
    const names = {
      temp: tr('Target', 'الحرارة'),
      start: tr('Start', 'بدء'),
      end: tr('End', 'نهاية'),
      precool: tr('Pre-cooling', 'التبريد المسبق'),
      filter: tr('Filter', 'المرشح'),
      ...Object.fromEntries(Planning.upgrades.map(([k, l]) => [k, l])),
    };
    const settings = changes
      .map(
        (k) =>
          (names[k] || k) +
          ' · ' +
          (typeof patch[k] === 'boolean' ? (patch[k] ? tr('On', 'مفعّل') : tr('Off', 'متوقف')) : patch[k]),
      )
      .join(' / ');
    const units = Thermal.equipment(now.peak);
    let answer =
      intent === 'size'
        ? `${units.count} × ${units.size} BTU/h`
        : intent === 'total'
          ? `${energy(now.energy)} · ${amount(Planning.bill(now, state))} · ${fmt(now.energy * state.carbon)} kg CO₂`
          : intent || Object.keys(patch).length
            ? tr(
                'This matches your current settings. Try another option.',
                'هذه إعداداتك الحالية. جرّب خياراً آخر.',
              )
            : tr(
                'Try a temperature from 18 to 30°C, a schedule in 24-hour time, or one upgrade.',
                'جرّب حرارة من ١٨ إلى ٣٠ أو جدولاً بنظام ٢٤ ساعة أو تحسيناً واحداً.',
              );
    if (changes.length)
      answer = `${esc(settings)}<br>${energy(now.energy)} → ${energy(test.energy)} / ${tr('year', 'سنة')}<br>${saved >= 0 ? tr('You save', 'توفر') : tr('Extra use', 'زيادة')} ${energy(Math.abs(saved))} · ${amount(Math.abs(cost))} · ${fmt(Math.abs(saved * state.carbon), 1)} kg CO₂`;
    const bubble = document.createElement('div');
    bubble.className = 'notice';
    bubble.innerHTML = `<b translate="no">${esc(input.value)}</b><p>${answer}</p>${changes.length ? `<button class="btn" type="button">${tr('Apply this scenario', 'تطبيق السيناريو')}</button>` : ''}`;
    if (changes.length) bubble.querySelector('button').onclick = () => apply(patch);
    thread.append(bubble);
    if (useSync.getState().user && input.value.trim()) {
      const content = bubble.querySelector('p').innerText;
      void api('/chat/history/local', 'POST', { question: input.value, answer: content }).catch(() => {
        bubble.append(
          tr('This answer could not be saved to your history.', 'تعذر حفظ هذه الإجابة في السجل.'),
        );
      });
    }
    input.value = '';
    thread.scrollTop = thread.scrollHeight;
  };
  modal.querySelectorAll('[data-quick]').forEach(
    (b) =>
      (b.onclick = () => {
        input.value = quick[b.dataset.quick];
        form.requestSubmit();
      }),
  );
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speech = $('speech');
  let mic;
  $('speak').onclick = () => {
    const fallback = () =>
      (speech.textContent = tr('Voice unavailable. Type your question.', 'الصوت غير متاح. اكتب سؤالك.'));
    try {
      mic = new Speech();
      mic.lang = arabic() ? 'ar-AE' : 'en-US';
      mic.onresult = (e) => {
        input.value = e.results[0][0].transcript;
        speech.textContent = '';
        form.requestSubmit();
      };
      mic.onerror = fallback;
      mic.start();
      speech.textContent = tr('Listening…', 'أستمع…');
    } catch {
      fallback();
    }
  };
  modal.addEventListener('replaceview', () => mic?.abort(), { once: true });
};
