import { useEffect, useRef, useState } from 'react';
import { scenario } from '@riwaq/ai/offline';
import { Thermal, Planning } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { api } from '../../lib/api';
import { useSync } from '../../lib/sync';
import { arabic, evaluate, project } from '../../app/store';
import { fmt } from '../../app/format';
import { amount, energy, tr, type ToolContext } from '../../features/impact/shared';
import { cloudReply, type CloudReply } from './stream';

type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
interface Recognizer {
  lang: string;
  onresult: (event: SpeechResult) => void;
  onerror: () => void;
  start(): void;
  abort(): void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognizer;
  webkitSpeechRecognition?: new () => Recognizer;
};
type Reply = {
  id: number;
  question: string;
  cloud?: CloudReply;
  lines?: string[];
  patch?: Partial<Room>;
  historyError?: boolean;
};

export function Advisor({ room, place, now, apply }: ToolContext) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(false);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [speech, setSpeech] = useState('');
  const sequence = useRef(0);
  const request = useRef<AbortController | null>(null);
  const mic = useRef<Recognizer | null>(null);
  const thread = useRef<HTMLDivElement | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      mic.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [replies]);

  async function ask(text: string) {
    if (!text.trim() || request.current) return;
    const ctrl = new AbortController();
    request.current = ctrl;
    const id = ++sequence.current;
    const setReply = (reply: Reply) =>
      setReplies((all) =>
        all.some((r) => r.id === id) ? all.map((r) => (r.id === id ? reply : r)) : [...all, reply],
      );
    setBusy(true);
    try {
      if (
        online &&
        (await cloudReply(text, room, project, ctrl.signal, (cloud) =>
          setReply({ id, question: text, cloud }),
        ))
      ) {
        setQuestion('');
        return;
      }
      if (ctrl.signal.aborted) return;
      const { patch, intent } = scenario(text, room, place, project);
      const next = { ...room, ...patch };
      const simulated = evaluate(next, place);
      const saved = now.energy - simulated.energy;
      const cost = Planning.bill(now, project) - Planning.bill(simulated, project);
      const changes = (Object.keys(patch) as (keyof Room)[]).filter((key) => room[key] !== next[key]);
      const names: Record<string, string> = {
        temp: tr('Target', 'الحرارة'),
        start: tr('Start', 'بدء'),
        end: tr('End', 'نهاية'),
        precool: tr('Pre-cooling', 'التبريد المسبق'),
        filter: tr('Filter', 'المرشح'),
        ...Object.fromEntries(Planning.upgrades.map(([k, l]) => [k, l])),
      };
      const units = Thermal.equipment(now.peak);
      let lines: string[];
      if (changes.length) {
        const settings = changes
          .map((key) => {
            const value = patch[key];
            return (
              (names[key] || key) +
              ' · ' +
              (typeof value === 'boolean' ? (value ? tr('On', 'مفعّل') : tr('Off', 'متوقف')) : String(value))
            );
          })
          .join(' / ');
        lines = [
          settings,
          energy(now.energy) + ' → ' + energy(simulated.energy) + ' / ' + tr('year', 'سنة'),
          (saved >= 0 ? tr('You save', 'توفر') : tr('Extra use', 'زيادة')) +
            ' ' +
            energy(Math.abs(saved)) +
            ' · ' +
            amount(Math.abs(cost)) +
            ' · ' +
            fmt(Math.abs(saved * (project.carbon ?? 0.3)), 1) +
            ' kg CO₂',
        ];
      } else if (intent === 'size') lines = [units.count + ' × ' + units.size + ' BTU/h'];
      else if (intent === 'total')
        lines = [
          energy(now.energy) +
            ' · ' +
            amount(Planning.bill(now, project)) +
            ' · ' +
            fmt(now.energy * (project.carbon ?? 0.3)) +
            ' kg CO₂',
        ];
      else if (intent || Object.keys(patch).length)
        lines = [
          tr(
            'This matches your current settings. Try another option.',
            'هذه إعداداتك الحالية. جرّب خياراً آخر.',
          ),
        ];
      else
        lines = [
          tr(
            'Try a temperature from 18 to 30°C, a schedule in 24-hour time, or one upgrade.',
            'جرّب حرارة من ١٨ إلى ٣٠ أو جدولاً بنظام ٢٤ ساعة أو تحسيناً واحداً.',
          ),
        ];
      const reply = { id, question: text, lines, patch: changes.length ? patch : undefined };
      setReply(reply);
      if (useSync.getState().user)
        void api('/chat/history/local', 'POST', { question: text, answer: lines.join('\n') }).catch(() => {
          if (!ctrl.signal.aborted) setReply({ ...reply, historyError: true });
        });
      setQuestion('');
    } finally {
      request.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  function speak() {
    const capabilities = window as SpeechWindow;
    const Speech = capabilities.SpeechRecognition || capabilities.webkitSpeechRecognition;
    const fallback = () =>
      setSpeech(tr('Voice unavailable. Type your question.', 'الصوت غير متاح. اكتب سؤالك.'));
    try {
      if (!Speech) throw Error();
      mic.current?.abort();
      const recognizer = new Speech();
      mic.current = recognizer;
      recognizer.lang = arabic() ? 'ar-AE' : 'en-US';
      recognizer.onresult = (event) => {
        setSpeech('');
        void ask(event.results[0][0].transcript);
      };
      recognizer.onerror = fallback;
      recognizer.start();
      setSpeech(tr('Listening…', 'أستمع…'));
    } catch {
      fallback();
    }
  }
  const quick = [
    tr('What if I set 26°C?', 'ماذا لو ضبطت ٢٦ درجة؟'),
    tr('Add shading', 'تظليل النافذة'),
    tr('Best upgrade', 'أفضل تحسين'),
    tr('Cool from 12 to 22', 'تبريد من ١٢ إلى ٢٢'),
  ];
  return (
    <>
      <p>
        {tr(
          'Ask about temperature, hours, AC size, shading or upgrades. A small local classifier matches your question to a simulation. Voice input may use your browser’s online speech service.',
          'اسأل عن الحرارة أو أوقات التبريد أو سعة المكيف أو التظليل والتحسينات. يحدد مصنّف محلي المحاكاة المناسبة. قد يستخدم المتصفح خدمة صوتية عبر الإنترنت.',
        )}
      </p>
      <div id="thread" aria-live="polite" ref={thread}>
        {replies.map((reply) =>
          reply.cloud ? (
            <article className="chat-card" key={reply.id}>
              <span translate="no">{reply.question}</span>
              <p>{reply.cloud.text}</p>
              {reply.cloud.tools.map((tool, i) => (
                <details key={i}>
                  <summary>Simulation · {tool.name.replaceAll('_', ' ')}</summary>
                  {JSON.stringify(tool.result, null, 2)}
                </details>
              ))}
              {reply.cloud.provider && ' · ' + reply.cloud.provider}
            </article>
          ) : (
            <div className="notice" key={reply.id}>
              <b translate="no">{reply.question}</b>
              <p>
                {reply.lines?.map((line, i) => (
                  <span key={i}>
                    {i > 0 && <br />}
                    {line}
                  </span>
                ))}
              </p>
              {reply.patch && (
                <button className="btn" type="button" onClick={() => apply(reply.patch!)}>
                  {tr('Apply this scenario', 'تطبيق السيناريو')}
                </button>
              )}
              {reply.historyError &&
                tr('This answer could not be saved to your history.', 'تعذر حفظ هذه الإجابة في السجل.')}
            </div>
          ),
        )}
      </div>
      <div className="home-nav">
        {quick.map((text, index) => (
          <button
            key={index}
            className="btn"
            data-quick={index}
            disabled={busy}
            onClick={() => {
              setQuestion(text);
              void ask(text);
            }}
          >
            {text}
          </button>
        ))}
      </div>
      <label>
        <input
          type="checkbox"
          id="online-advisor"
          checked={online}
          onChange={(e) => setOnline(e.currentTarget.checked)}
        />{' '}
        {tr(
          'Use online AI for this synced room. Your question goes to the configured provider. Leave out personal details.',
          'استخدام الذكاء الاصطناعي للغرفة المتزامنة. يُرسل سؤالك إلى المزود. تجنب البيانات الشخصية.',
        )}
      </label>
      <form
        className="chat-box"
        id="ask"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <input
          id="question"
          required
          maxLength={240}
          disabled={busy}
          aria-label={tr('Question', 'سؤال')}
          placeholder={quick[0]}
          value={question}
          onChange={(e) => setQuestion(e.currentTarget.value)}
        />
        <button className="btn" type="button" id="speak" disabled={busy} onClick={speak}>
          {tr('Speak', 'تحدث')}
        </button>
        <button className="btn primary" disabled={busy}>
          {tr('Ask', 'اسأل')}
        </button>
      </form>
      <p role="status" id="speech">
        {speech}
      </p>
    </>
  );
}
