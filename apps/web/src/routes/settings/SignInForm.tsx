import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { accountEmail, passwordCredentials, verifyCode } from '@riwaq/shared';
import { useTranslation } from 'react-i18next';
import { api, endpoint, type User } from '../../lib/api';

export function SignInForm({ onSignIn }: { onSignIn: (user: User) => void }) {
  const { i18n } = useTranslation();
  const tr = (en: string, ar: string) => (i18n.language === 'ar' ? ar : en);
  const [method, setMethod] = useState<'email' | 'password' | 'register'>('email');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const options = useQuery({
    queryKey: ['auth-options'],
    queryFn: ({ signal }) =>
      api<{ uaepass: boolean; localCodes?: boolean }>('/auth/options', 'GET', undefined, signal),
  });
  const form = useForm<{ email: string; code?: string }>({
    resolver: zodResolver(accountEmail.extend({ code: verifyCode.shape.code.optional() })),
  });
  const credentials = useForm<{ username: string; password: string }>({
    resolver: zodResolver(passwordCredentials),
  });
  const submitPassword = credentials.handleSubmit(async (values) => {
    setError('');
    try {
      onSignIn(await api<User>(method === 'register' ? '/auth/register' : '/auth/password', 'POST', values));
    } catch {
      setError(
        method === 'register'
          ? tr(
              'Could not create this account. Try another username.',
              'تعذر إنشاء الحساب. جرّب اسم مستخدم آخر.',
            )
          : tr(
              'Could not sign in. Check your username and password.',
              'تعذر تسجيل الدخول. تحقق من اسم المستخدم وكلمة المرور.',
            ),
      );
    }
  });
  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      if (!sent) {
        await api('/auth/otp', 'POST', values);
        setSent(true);
        return;
      }
      onSignIn(await api<User>('/auth/verify', 'POST', values));
    } catch {
      setError(
        tr(
          'Unable to complete this request. Check the details and your connection.',
          'تعذر إتمام الطلب. تحقق من التفاصيل والاتصال.',
        ),
      );
    }
  });

  return (
    <div>
      <div className="actions" aria-label={tr('Sign-in method', 'طريقة الدخول')}>
        {(['email', 'password', 'register'] as const).map((option) => (
          <button
            type="button"
            key={option}
            className="btn"
            aria-pressed={method === option}
            disabled={form.formState.isSubmitting || credentials.formState.isSubmitting}
            onClick={() => {
              setMethod(option);
              setError('');
              credentials.reset();
            }}
          >
            {option === 'email'
              ? tr('Email code', 'رمز البريد')
              : option === 'password'
                ? tr('Username and password', 'اسم المستخدم وكلمة المرور')
                : tr('Create account', 'إنشاء حساب')}
          </button>
        ))}
      </div>
      {method === 'email' ? (
        <form onSubmit={submit}>
          {options.data?.uaepass && !sent && (
            <a className="btn" href={endpoint('/auth/uaepass')}>
              UAE PASS
            </a>
          )}
          <label>
            {tr('Email', 'البريد الإلكتروني')}
            <input type="email" required readOnly={sent} autoComplete="email" {...form.register('email')} />
          </label>
          {sent && (
            <label>
              {tr('Six-digit code', 'رمز الدخول')}
              <input
                inputMode="numeric"
                required
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
                {...form.register('code')}
              />
            </label>
          )}
          {sent && options.data?.localCodes && (
            <p className="sub" role="status">
              {tr(
                'No email server is set up, so no email is sent. The six-digit code appears in the window where Riwaq is running, on the line “Local Riwaq sign-in code”.',
                'لم يتم إعداد خادم بريد، لذلك لا يُرسل بريد إلكتروني. يظهر الرمز المكون من ستة أرقام في النافذة التي يعمل فيها رواق، في السطر “Local Riwaq sign-in code”.',
              )}
            </p>
          )}
          <button className="btn primary" disabled={form.formState.isSubmitting}>
            {sent ? tr('Sign in', 'تسجيل الدخول') : tr('Send code', 'إرسال الرمز')}
          </button>
          {sent && (
            <button
              type="button"
              className="btn"
              disabled={form.formState.isSubmitting}
              onClick={() => {
                form.reset();
                setSent(false);
                setError('');
              }}
            >
              {tr('Start over', 'البدء من جديد')}
            </button>
          )}
        </form>
      ) : (
        <form onSubmit={submitPassword}>
          {method === 'register' && (
            <p className="sub">
              {tr(
                'Signed in with an email code before? Sign in with your email, then set a username and password in your profile to keep your projects.',
                'هل سجّلت الدخول برمز البريد الإلكتروني من قبل؟ سجّل الدخول ببريدك، ثم عيّن اسم مستخدم وكلمة مرور في ملفك الشخصي لتحتفظ بمشاريعك.',
              )}
            </p>
          )}
          <label>
            {tr('Username', 'اسم المستخدم')}{' '}
            <input
              required
              minLength={3}
              maxLength={32}
              autoComplete="username"
              {...credentials.register('username')}
            />
          </label>
          <label>
            {tr('Password', 'كلمة المرور')}{' '}
            <input
              type="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete={method === 'register' ? 'new-password' : 'current-password'}
              {...credentials.register('password')}
            />
          </label>
          {(credentials.formState.errors.username || credentials.formState.errors.password) && (
            <p role="alert">
              {tr(
                'Use a username of 3–32 letters, digits, dots, hyphens or underscores, and a password of at least 10 characters.',
                'استخدم اسم مستخدم من ٣ إلى ٣٢ رمزاً وكلمة مرور من ١٠ رموز على الأقل.',
              )}
            </p>
          )}
          <button className="btn primary" disabled={credentials.formState.isSubmitting}>
            {method === 'register' ? tr('Create account', 'إنشاء حساب') : tr('Sign in', 'تسجيل الدخول')}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
