import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { useSync } from '../../lib/sync';

type Exchange = {
  id: string;
  provider: string;
  createdAt: string;
  messages: { role: string; content: string }[];
};

export function ChatHistory() {
  const { i18n } = useTranslation();
  const tr = (en: string, ar: string) => (i18n.language === 'ar' ? ar : en);
  const user = useSync((state) => state.user);
  const history = useQuery({
    queryKey: ['chat-history', user?.id],
    queryFn: () => api<Exchange[]>('/chat/history'),
    enabled: !!user,
  });
  const [selection, setSelection] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove(all: boolean) {
    if (
      !confirm(
        all
          ? tr('Clear all chat history?', 'هل تريد مسح سجل المحادثات؟')
          : tr('Delete selected chats?', 'هل تريد حذف المحادثات المحددة؟'),
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      if (all) await api('/chat/history', 'DELETE');
      else await api('/chat/history/delete-selected', 'POST', { ids: selection });
      setSelection([]);
      await history.refetch();
    } catch {
      setError(tr('Could not delete chat history.', 'تعذر حذف سجل المحادثات.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details>
      <summary>{tr('Chat history', 'سجل المحادثات')}</summary>
      <p>
        {tr(
          'Your latest 100 saved advisor exchanges appear here.',
          'تظهر هنا آخر ١٠٠ إجابة محفوظة من المستشار.',
        )}
      </p>
      {history.data?.map((item) => (
        <article className="chat-card" key={item.id}>
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={selection.includes(item.id)}
              onChange={(event) =>
                setSelection(
                  event.target.checked ? [...selection, item.id] : selection.filter((id) => id !== item.id),
                )
              }
            />
            {tr('Select chat', 'اختيار المحادثة')} · {new Date(item.createdAt).toLocaleString()}
          </label>
          <strong>{item.messages.find((m) => m.role === 'user')?.content}</strong>
          <p>{item.messages.find((m) => m.role === 'assistant')?.content}</p>
        </article>
      ))}
      {history.data?.length === 0 && <p>{tr('No saved chats yet.', 'لا توجد محادثات محفوظة بعد.')}</p>}
      {history.isError && <p role="alert">{tr('Could not load chat history.', 'تعذر جلب سجل المحادثات.')}</p>}
      {history.data?.length ? (
        <div className="actions">
          <button className="btn" disabled={busy || !selection.length} onClick={() => void remove(false)}>
            {tr('Delete selected chats', 'حذف المحادثات المحددة')}
          </button>
          <button className="btn" disabled={busy} onClick={() => void remove(true)}>
            {tr('Clear chat history', 'مسح سجل المحادثات')}
          </button>
        </div>
      ) : null}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
