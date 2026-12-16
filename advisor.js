(function () {
  'use strict';
  // Local bilingual nearest-example intent classifier. No room data leaves the browser.
  const examples = {
    shade: [
      'close blinds curtains add window shade exterior awning block sun install shades',
      'تظليل النافذة إغلاق الستائر مظلة حجب الشمس ظل النوافذ',
    ],
    glazing: ['swap glass windows double low e glazing', 'زجاج مزدوج عازل تغيير الزجاج النوافذ'],
    wall: ['improve insulate walls insulation', 'عزل الجدران اعزل جدار عازل حراري'],
    inverter: ['replace ac with efficient inverter', 'مكيف انفرتر عاكس كفاءة المكيف'],
    service: ['clean air conditioner filters service dusty filter', 'تنظيف فلتر صيانة المكيف المرشح'],
    coolRoof: ['white cool reflective roof paint', 'سقف أبيض طلاء السطح عاكس'],
    warmer: ['increase raise warmer higher thermostat one degree', 'ارفع درجة الحرارة أدفأ رفع'],
    cooler: ['decrease lower cooler colder thermostat', 'اخفض درجة الحرارة أبرد خفض'],
    precool: ['pre cool precooling peak demand', 'التبريد المسبق وقت الذروة'],
    combo: ['everything all upgrades package combined', 'كل التحسينات الحزمة جميع الاقتراحات'],
    best: [
      'recommend cheapest best option reduce cost saving save energy how suggestions',
      'نصيحة افضل اقتراح توفير استهلاك اقل تكلفة كيف اوفر الكهرباء',
    ],
    total: [
      'current bill cost power consumption electricity emissions',
      'فاتورة استهلاك الكهرباء انبعاثات تكلفة التكييف',
    ],
    size: ['what capacity size btu units need', 'حجم قدرة سعة وحدات كم مكيف'],
  };
  const tokens = (s) =>
    s
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/[ً-ْ]/g, '')
      .match(/[a-z]+|[\u0621-\u064a]+/g)
      ?.filter(
        (t) =>
          t.length > 1 &&
          !['what', 'if', 'my', 'the', 'is', 'with', 'how', 'لو', 'ما', 'اذا', 'في', 'من'].includes(t),
      ) || [];
  const train = Object.entries(examples).flatMap(([k, s]) => s.map((a) => [k, new Set(tokens(a))]));
  function classify(question) {
    const words = new Set(tokens(question));
    const neighbors = train.map(([k, v]) => {
      let score = 0;
      for (const w of words)
        if (v.has(w)) score += Math.log(1 + train.length / train.filter(([, v]) => v.has(w)).length);
      return [k, score / Math.sqrt(v.size)];
    });
    return neighbors.sort((a, b) => b[1] - a[1]);
  }
  function scenario(text, r, city, state) {
    const q = text.toLowerCase().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const hours = q.match(/(?:from|من)\s*(\d{1,2})(?::00)?\s*(?:to|until|الى|إلى|حتى|-)\s*(\d{1,2})/);
    const query = hours ? q.replace(hours[0], '') : q;
    const temp = query.match(/(?:^|[^\d])(1[89]|2\d|30)(?:\.(5))?(?=$|\D)/);
    const [intent, score] = classify(query)[0];
    let patch = {};
    if (hours && +hours[1] < 24 && +hours[2] < 24) patch = { start: +hours[1], end: +hours[2] };
    if (temp) patch.temp = +temp[1] + (temp[2] ? 0.5 : 0);
    const toggle = Planning.upgrades.find(([key]) => key === intent);
    if (toggle) Object.assign(patch, toggle[3]);
    if (intent === 'combo') patch = Planning.packageFor(r, city, state).plan;
    if (intent === 'best' && score > 0 && !temp && !hours)
      patch = Planning.options(r, city, state)[0]?.patch || {};
    if (intent === 'precool') patch.precool = true;
    if (['warmer', 'cooler'].includes(intent) && !temp)
      patch.temp = Math.min(30, Math.max(18, r.temp + (intent === 'warmer' ? 1 : -1)));
    if (/remove|without|disable|بدون|الغاء|إزالة/.test(query)) {
      if (['inverter', 'shade', 'coolRoof', 'precool'].includes(intent)) patch[intent] = false;
      if (intent === 'wall') patch.wall = 'standard';
      if (intent === 'glazing') patch.glazing = 'single';
    }
    return { patch, intent: score ? intent : null };
  }
  if (typeof module !== 'undefined') {
    module.exports = { classify };
    return;
  }
  window.RiwaqAdvisor = ({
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
   <form class="chat-box" id="ask"><input id="question" required maxlength="240" aria-label="${tr('Question', 'سؤال')}" placeholder="${quick[0]}"><button class="btn" type="button" id="speak">${tr('Speak', 'تحدث')}</button><button class="btn primary">${tr('Ask', 'اسأل')}</button></form><p role="status" id="speech"></p>`);
    const input = $('question'),
      thread = $('thread'),
      form = $('ask');
    form.onsubmit = (e) => {
      e.preventDefault();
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
})();
