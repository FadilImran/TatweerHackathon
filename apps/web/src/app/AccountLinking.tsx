import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { accountEmail, passwordCredentials, verifyCode } from '@riwaq/shared';
import { api, type User } from '../lib/api';
import { useSync } from '../lib/sync';

type Tr = (en: string, arabic: string) => string;
type Props = { tr: Tr; onLinked: (notice: string) => void };

/** HTTP status of a failed `api()` call, which throws "Request failed (<status>)". */
function statusOf(error: unknown) {
  const match = error instanceof Error ? /\((\d{3})\)/.exec(error.message) : null;
  return match ? Number(match[1]) : 0;
}

/** Stores the updated account wherever the signed-in user is cached, so details refresh at once. */
function useStoreUser() {
  const queryClient = useQueryClient();
  return (user: User) => {
    queryClient.setQueryData(['session'], user);
    if (useSync.getState().user?.id === user.id) useSync.setState({ user });
  };
}

function tooMany(tr: Tr) {
  return tr(
    'Too many attempts. Try again in a few minutes.',
    'محاولات كثيرة جدًا. حاول مرة أخرى بعد بضع دقائق.',
  );
}

function retry(tr: Tr) {
  return tr(
    'Unable to complete this request. Check the details and your connection.',
    'تعذر إتمام الطلب. تحقق من التفاصيل والاتصال.',
  );
}

/** Profile row for an account without an email: adds one after confirming a six-digit code. */
export function AddEmail({ tr, onLinked }: Props) {
  const storeUser = useStoreUser();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const options = useQuery({
    queryKey: ['auth-options'],
    queryFn: ({ signal }) =>
      api<{ uaepass: boolean; localCodes?: boolean }>('/auth/options', 'GET', undefined, signal),
    enabled: sent,
  });
  const form = useForm<{ email: string; code?: string }>({
    resolver: zodResolver(accountEmail.extend({ code: verifyCode.shape.code.optional() })),
  });
  const close = () => {
    form.reset();
    setSent(false);
    setError('');
    setOpen(false);
  };
  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      if (!sent) {
        await api('/account/email/code', 'POST', { email: values.email });
        setSent(true);
        return;
      }
      const user = await api<User>('/account/email', 'POST', { email: values.email, code: values.code });
      close();
      storeUser(user);
      onLinked(
        tr(
          'Email added. You can now sign in with a code sent to this email.',
          'تمت إضافة البريد الإلكتروني. يمكنك الآن تسجيل الدخول برمز يُرسل إلى هذا البريد.',
        ),
      );
    } catch (failure) {
      const status = statusOf(failure);
      setError(
        status === 409
          ? tr("This email can't be added to your account.", 'لا يمكن إضافة هذا البريد الإلكتروني إلى حسابك.')
          : status === 401
            ? tr('That code is wrong or has expired.', 'الرمز غير صحيح أو انتهت صلاحيته.')
            : status === 503
              ? tr(
                  'Email delivery is unavailable. Try again later.',
                  'إرسال البريد الإلكتروني غير متاح حاليًا. حاول لاحقًا.',
                )
              : status === 429
                ? tooMany(tr)
                : status === 400
                  ? tr('Enter a valid email address.', 'أدخل عنوان بريد إلكتروني صحيحًا.')
                  : retry(tr),
      );
    }
  });
  const busy = form.formState.isSubmitting;
  const invalid = form.formState.errors.email || form.formState.errors.code;

  return (
    <div>
      <dt>{tr('Email', 'البريد الإلكتروني')}</dt>
      {open ? (
        <dd className="profile-edit">
          <form onSubmit={submit} noValidate>
            <input
              type="email"
              aria-label={tr('Email', 'البريد الإلكتروني')}
              autoComplete="email"
              autoFocus
              dir="ltr"
              readOnly={sent}
              {...form.register('email')}
            />
            {sent && (
              <>
                <p className="profile-hint">
                  {tr(
                    'Enter the 6-digit code we sent to your email.',
                    'أدخل الرمز المكون من ٦ أرقام الذي أرسلناه إلى بريدك الإلكتروني.',
                  )}
                </p>
                {options.data?.localCodes && (
                  <p className="profile-hint" role="status">
                    {tr(
                      'No email server is set up, so no email is sent. The six-digit code appears in the window where Riwaq is running, on the line “Local Riwaq sign-in code”.',
                      'لم يتم إعداد خادم بريد، لذلك لا يُرسل بريد إلكتروني. يظهر الرمز المكون من ستة أرقام في النافذة التي يعمل فيها رواق، في السطر “Local Riwaq sign-in code”.',
                    )}
                  </p>
                )}
                <input
                  aria-label={tr('Six-digit code', 'رمز التحقق')}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  dir="ltr"
                  maxLength={6}
                  {...form.register('code')}
                />
              </>
            )}
            {invalid && !error && (
              <p className="profile-error" role="alert">
                {form.formState.errors.email
                  ? tr('Enter a valid email address.', 'أدخل عنوان بريد إلكتروني صحيحًا.')
                  : tr('That code is wrong or has expired.', 'الرمز غير صحيح أو انتهت صلاحيته.')}
              </p>
            )}
            {error && (
              <p className="profile-error" role="alert">
                {error}
              </p>
            )}
            <div>
              <button type="button" className="profile-cancel" onClick={close} disabled={busy}>
                {tr('Cancel', 'إلغاء')}
              </button>
              <button type="submit" className="profile-save" disabled={busy}>
                {busy
                  ? tr('Saving…', 'جارٍ الحفظ…')
                  : sent
                    ? tr('Add email', 'إضافة بريد إلكتروني')
                    : tr('Send code', 'إرسال الرمز')}
              </button>
            </div>
          </form>
        </dd>
      ) : (
        <dd>
          <button type="button" className="profile-link" onClick={() => setOpen(true)}>
            {tr('Add email', 'إضافة بريد إلكتروني')}
          </button>
        </dd>
      )}
    </div>
  );
}

/** Profile row for an account without a username: sets a username and password for it. */
export function SetPassword({ tr, onLinked }: Props) {
  const storeUser = useStoreUser();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const form = useForm<{ username: string; password: string }>({
    resolver: zodResolver(passwordCredentials),
  });
  const close = () => {
    form.reset();
    setError('');
    setOpen(false);
  };
  const rules = tr(
    'Use a username of 3–32 letters, digits, dots, hyphens or underscores, and a password of at least 10 characters.',
    'استخدم اسم مستخدم من ٣ إلى ٣٢ رمزاً وكلمة مرور من ١٠ رموز على الأقل.',
  );
  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      const user = await api<User>('/account/password', 'POST', values);
      close();
      storeUser(user);
      onLinked(
        tr(
          'Username and password saved. You can now sign in with either method.',
          'تم حفظ اسم المستخدم وكلمة المرور. يمكنك الآن تسجيل الدخول بأي من الطريقتين.',
        ),
      );
    } catch (failure) {
      const status = statusOf(failure);
      setError(
        status === 409
          ? tr("This username can't be used. Try another.", 'لا يمكن استخدام اسم المستخدم هذا. جرّب اسمًا آخر.')
          : status === 429
            ? tooMany(tr)
            : status === 400
              ? rules
              : retry(tr),
      );
    }
  });
  const busy = form.formState.isSubmitting;
  const invalid = form.formState.errors.username || form.formState.errors.password;

  return (
    <div>
      <dt>{tr('Username', 'اسم المستخدم')}</dt>
      {open ? (
        <dd className="profile-edit">
          <form onSubmit={submit} noValidate>
            <input
              aria-label={tr('Username', 'اسم المستخدم')}
              autoComplete="username"
              autoFocus
              dir="ltr"
              maxLength={32}
              {...form.register('username')}
            />
            <input
              type="password"
              aria-label={tr('Password', 'كلمة المرور')}
              autoComplete="new-password"
              dir="ltr"
              maxLength={128}
              {...form.register('password')}
            />
            {(error || invalid) && (
              <p className="profile-error" role="alert">
                {error || rules}
              </p>
            )}
            <div>
              <button type="button" className="profile-cancel" onClick={close} disabled={busy}>
                {tr('Cancel', 'إلغاء')}
              </button>
              <button type="submit" className="profile-save" disabled={busy}>
                {busy ? tr('Saving…', 'جارٍ الحفظ…') : tr('Save', 'حفظ')}
              </button>
            </div>
          </form>
        </dd>
      ) : (
        <dd>
          <button type="button" className="profile-link" onClick={() => setOpen(true)}>
            {tr('Set username and password', 'تعيين اسم المستخدم وكلمة المرور')}
          </button>
        </dd>
      )}
    </div>
  );
}
