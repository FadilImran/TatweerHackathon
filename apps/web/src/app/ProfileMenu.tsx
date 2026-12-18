import * as Dialog from '@radix-ui/react-dialog';
import { ChevronDown, LogOut, Pencil } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, guestOnly, type User } from '../lib/api';
import { deleteAccount, signOut } from '../lib/sync';
import { AddEmail, SetPassword } from './AccountLinking';

/** Friendly label for an account: the chosen name, or the part of an email before the @. */
export function displayName(name?: string | null) {
  if (!name) return '';
  return name.includes('@') ? name.slice(0, name.indexOf('@')) : name;
}

function useText() {
  const { i18n } = useTranslation();
  const ar = i18n.language === 'ar';
  return { ar, tr: (en: string, arabic: string) => (ar ? arabic : en) };
}

/** Header chip for a signed-in user. Opens a panel with account details, name editing and sign-out. */
export function ProfileMenu() {
  const { tr } = useText();
  const [open, setOpen] = useState(false);
  const { data: user } = useQuery({
    queryKey: ['session'],
    queryFn: ({ signal }) => api<User>('/auth/me', 'GET', undefined, signal),
    enabled: !guestOnly,
  });
  const name = displayName(user?.name);
  if (!user || !name) return null;
  return (
    <Dialog.Root modal={false} open={open} onOpenChange={setOpen}>
      <div className="profile" translate="no">
        <Dialog.Trigger className="greeting" title={tr('Your profile', 'ملفك الشخصي')}>
          <span className="greeting-avatar" aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </span>
          <span className="greeting-text">
            <small>{tr('Welcome back', 'مرحبًا بعودتك')}</small>
            <b dir="auto">{name}</b>
          </span>
          <ChevronDown className="greeting-chevron" size={15} aria-hidden="true" />
        </Dialog.Trigger>
        <Dialog.Content className="profile-panel" aria-describedby="profile-subtitle">
          <ProfileDetails user={user} name={name} />
        </Dialog.Content>
      </div>
    </Dialog.Root>
  );
}

function ProfileDetails({ user, name }: { user: User; name: string }) {
  const { ar, tr } = useText();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<'' | 'save' | 'signout' | 'delete'>('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const method =
    user.authProvider === 'password'
      ? tr('Username and password', 'اسم المستخدم وكلمة المرور')
      : user.authProvider === 'uaepass'
        ? 'UAE PASS'
        : tr('Email code', 'رمز البريد الإلكتروني');
  const since = user.createdAt
    ? new Intl.DateTimeFormat(ar ? 'ar-AE' : 'en-GB', { month: 'long', year: 'numeric' }).format(
        new Date(user.createdAt),
      )
    : '';
  const role = user.role === 'admin' ? tr('Admin', 'مسؤول') : '';

  function startEditing() {
    setDraft(user.displayName ?? '');
    setError('');
    setEditing(true);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy('save');
    setError('');
    try {
      const updated = await api<User>('/auth/me', 'PATCH', { displayName: draft.trim() || null });
      queryClient.setQueryData(['session'], updated);
      setEditing(false);
    } catch {
      setError(tr('Could not save your name. Try again.', 'تعذر حفظ الاسم. حاول مرة أخرى.'));
    } finally {
      setBusy('');
    }
  }
  async function remove() {
    setBusy('delete');
    setError('');
    try {
      await deleteAccount(user.id);
    } catch {
      setBusy('');
      setError(
        tr('Could not delete your account. Check your connection.', 'تعذر حذف حسابك. تحقق من الاتصال.'),
      );
    }
  }
  async function leave() {
    setBusy('signout');
    setError('');
    try {
      await signOut(user.id);
    } catch {
      setBusy('');
      setError(tr('Could not sign out. Check your connection.', 'تعذر تسجيل الخروج. تحقق من الاتصال.'));
    }
  }

  return (
    <>
      <div className="profile-head">
        <span className="greeting-avatar large" aria-hidden="true">
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="profile-id">
          <Dialog.Title dir="auto">{name}</Dialog.Title>
          <p id="profile-subtitle" dir="auto">
            {user.email ?? (user.username ? '@' + user.username : '')}
          </p>
        </div>
        {role && <span className="profile-role">{role}</span>}
      </div>

      <dl className="profile-details">
        <div>
          <dt>{tr('Display name', 'الاسم المعروض')}</dt>
          {editing ? (
            <dd className="profile-edit">
              <form onSubmit={save}>
                <input
                  aria-label={tr('Display name', 'الاسم المعروض')}
                  value={draft}
                  maxLength={40}
                  autoFocus
                  dir="auto"
                  placeholder={displayName(user.username ?? user.email)}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <div>
                  <button type="button" className="profile-cancel" onClick={() => setEditing(false)}>
                    {tr('Cancel', 'إلغاء')}
                  </button>
                  <button type="submit" className="profile-save" disabled={busy === 'save'}>
                    {busy === 'save' ? tr('Saving…', 'جارٍ الحفظ…') : tr('Save', 'حفظ')}
                  </button>
                </div>
              </form>
            </dd>
          ) : (
            <dd>
              <span dir="auto" className={user.displayName ? undefined : 'profile-muted'}>
                {user.displayName ?? tr('Not set', 'غير محدد')}
              </span>
              <button
                type="button"
                className="profile-pencil"
                onClick={startEditing}
                aria-label={tr('Edit display name', 'تعديل الاسم المعروض')}
                title={tr('Edit display name', 'تعديل الاسم المعروض')}
              >
                <Pencil size={14} aria-hidden="true" />
              </button>
            </dd>
          )}
        </div>
        {user.email ? (
          <div>
            <dt>{tr('Email', 'البريد الإلكتروني')}</dt>
            <dd dir="ltr">{user.email}</dd>
          </div>
        ) : (
          <AddEmail tr={tr} onLinked={setNotice} />
        )}
        {user.username ? (
          <div>
            <dt>{tr('Username', 'اسم المستخدم')}</dt>
            <dd dir="ltr">{user.username}</dd>
          </div>
        ) : (
          <SetPassword tr={tr} onLinked={setNotice} />
        )}
        <div>
          <dt>{tr('Signed in with', 'طريقة الدخول')}</dt>
          <dd>{method}</dd>
        </div>
        {since && (
          <div>
            <dt>{tr('Member since', 'عضو منذ')}</dt>
            <dd>{since}</dd>
          </div>
        )}
      </dl>

      {notice && (
        <p className="profile-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="profile-error" role="alert">
          {error}
        </p>
      )}

      <button type="button" className="profile-signout" onClick={leave} disabled={busy === 'signout'}>
        <LogOut size={16} aria-hidden="true" />
        {busy === 'signout' ? tr('Signing out…', 'جارٍ تسجيل الخروج…') : tr('Sign out', 'تسجيل الخروج')}
      </button>
      {confirmDelete ? (
        <div className="profile-delete" role="group" aria-label={tr('Delete account', 'حذف الحساب')}>
          <p>
            {tr(
              'Delete your account? This permanently removes your projects, rooms, scans, chats and reports. It cannot be undone.',
              'هل تريد حذف حسابك؟ سيؤدي ذلك إلى إزالة مشاريعك وغرفك ومسوحاتك ومحادثاتك وتقاريرك نهائيًا. لا يمكن التراجع عن ذلك.',
            )}
          </p>
          <div className="profile-delete-actions">
            <button
              type="button"
              className="btn"
              onClick={() => setConfirmDelete(false)}
              disabled={busy === 'delete'}
            >
              {tr('Cancel', 'إلغاء')}
            </button>
            <button
              type="button"
              className="btn profile-delete-confirm"
              onClick={remove}
              disabled={busy === 'delete'}
            >
              {busy === 'delete' ? tr('Deleting…', 'جارٍ الحذف…') : tr('Delete account', 'حذف الحساب')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="profile-delete-link" onClick={() => setConfirmDelete(true)}>
          {tr('Delete account', 'حذف الحساب')}
        </button>
      )}
    </>
  );
}
