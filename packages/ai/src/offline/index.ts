import { Planning } from '@riwaq/model';
import type { Room, Climate, Settings } from '@riwaq/shared';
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
const tokens = (s: string) =>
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
const train = Object.entries(examples).flatMap(([k, s]) => s.map((a) => [k, new Set(tokens(a))] as const));
export function classify(question: string) {
  const words = new Set(tokens(question));
  const neighbors = train.map(([k, v]) => {
    let score = 0;
    for (const w of words)
      if (v.has(w)) score += Math.log(1 + train.length / train.filter(([, v]) => v.has(w)).length);
    return [k, score / Math.sqrt(v.size)] as const;
  });
  return neighbors.sort((a, b) => b[1] - a[1]);
}
export function scenario(text: string, r: Room, city: Climate, state: Settings) {
  const q = text.toLowerCase().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const hours = q.match(/(?:from|من)\s*(\d{1,2})(?::00)?\s*(?:to|until|الى|إلى|حتى|-)\s*(\d{1,2})/);
  const query = hours ? q.replace(hours[0], '') : q;
  const temp = query.match(/(?:^|[^\d])(1[89]|2\d|30)(?:\.(5))?(?=$|\D)/);
  const [intent, score] = classify(query)[0];
  let patch: Partial<Room> = {};
  if (hours && +hours[1] < 24 && +hours[2] < 24) patch = { start: +hours[1], end: +hours[2] };
  if (temp) patch.temp = Math.min(30, +temp[1] + (temp[2] ? 0.5 : 0));
  const toggle = Planning.upgrades.find(([key]) => key === intent);
  if (score && toggle) Object.assign(patch, toggle[3]);
  if (intent === 'combo') patch = Planning.packageFor(r, city, state).plan;
  if (intent === 'best' && score > 0 && !temp && !hours)
    patch = Planning.options(r, city, state)[0]?.patch || {};
  if (intent === 'precool') patch.precool = true;
  if (['warmer', 'cooler'].includes(intent) && !temp)
    patch.temp = Math.min(30, Math.max(18, r.temp + (intent === 'warmer' ? 1 : -1)));
  if (/remove|without|disable|بدون|الغاء|إزالة/.test(query)) {
    if (['inverter', 'shade', 'coolRoof', 'precool'].includes(intent))
      Object.assign(patch, { [intent]: false });
    if (intent === 'wall') patch.wall = 'standard';
    if (intent === 'glazing') patch.glazing = 'single';
  }
  return { patch, intent: score ? intent : null };
}
