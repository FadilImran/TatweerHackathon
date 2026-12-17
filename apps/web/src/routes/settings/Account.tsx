import * as Dialog from '@radix-ui/react-dialog';
import { Cloud, X } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, guestOnly, type User } from '../../lib/api';
import { activate, signOut, useSync } from '../../lib/sync';
import { Projects } from './Projects';
import { ChatHistory } from './ChatHistory';
import { Admin } from '../admin/Admin';
import { Dashboard } from '../dashboard/Dashboard';
import { Connected } from '../connect/Connected';
import { SignInForm } from './SignInForm';

function Settings() {
  const { i18n } = useTranslation();
  const tr = (en: string, ar: string) => (i18n.language === 'ar' ? ar : en);
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => api<User>('/auth/me'),
    gcTime: 0,
    enabled: !guestOnly,
  });
  const user = session.data;
  const binding = useSync((state) => state.binding);
  const [error, setError] = useState('');
  async function run(fn: () => Promise<unknown>) {
    setError('');
    try {
      await fn();
    } catch {
      setError(
        tr(
          'Unable to complete this request. Check the details and your connection.',
          'تعذر إتمام الطلب. تحقق من التفاصيل والاتصال.',
        ),
      );
    }
  }
  if (guestOnly)
    return (
      <p>
        {tr(
          'This online demo runs in guest mode. To sign in, sync projects across devices and use the online advisor, run the full Riwaq system with the start script described in the project README.',
          'يعمل هذا العرض عبر الإنترنت في وضع الضيف. لتسجيل الدخول ومزامنة المشاريع واستخدام المستشار عبر الإنترنت، شغّل نظام رواق الكامل باستخدام ملف التشغيل الموضح في ملف README للمشروع.',
        )}
      </p>
    );
  if (session.isPending) return <p>…</p>;
  return (
    <>
      {!user ? (
        <SignInForm
          onSignIn={(user) => {
            queryClient.setQueryData(['session'], user);
            void activate(user);
          }}
        />
      ) : (
        <section>
          {user.role !== 'analyst' && (
            <>
              <Projects />
              <ChatHistory />
              {binding?.owner === user.id && binding.version > 0 && <Connected homeId={binding.id} />}
            </>
          )}
          {user.role === 'admin' && <Admin />}
          {['admin', 'analyst'].includes(user.role) && <Dashboard />}
          <button
            className="btn"
            onClick={() =>
              run(async () => {
                const exportData = await api('/account/export');
                const file = URL.createObjectURL(
                  new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' }),
                );
                const link = document.createElement('a');
                link.href = file;
                link.download = 'riwaq-account.json';
                link.click();
                setTimeout(() => URL.revokeObjectURL(file), 1000);
              })
            }
          >
            {tr('Export account data', 'تصدير بيانات الحساب')}
          </button>
          <button className="btn" onClick={() => run(() => signOut(user.id))}>
            {tr('Sign out', 'تسجيل الخروج')}
          </button>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function Account() {
  const { i18n } = useTranslation();
  const ar = i18n.language === 'ar';
  const conflict = useSync((s) => s.conflict);
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <Cloud size={16} /> {ar ? 'الحساب والمزامنة' : 'Account & sync'}
        {conflict && ' (!)'}{' '}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="account-overlay" />
        <Dialog.Content className="account-panel">
          <div className="flex items-center justify-between">
            <Dialog.Title>{ar ? 'الحساب والمزامنة' : 'Account & sync'}</Dialog.Title>
            <Dialog.Close aria-label="Close">
              <X />
            </Dialog.Close>
          </div>
          <Dialog.Description>
            {ar ? 'تعمل أدوات التبريد دون حساب.' : 'All local cooling tools work without an account.'}
          </Dialog.Description>
          <Settings />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
