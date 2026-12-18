import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, guestOnly, type User } from '../../lib/api';
import { SignInForm } from './SignInForm';
import { startTour } from '../../features/tour/Tour';
import './welcome.css';

export function Welcome({ onEnter }: { onEnter: () => void }) {
  const { i18n } = useTranslation();
  const ar = i18n.language === 'ar';
  const { data: user } = useQuery({
    queryKey: ['session'],
    queryFn: ({ signal }) => api<User>('/auth/me', 'GET', undefined, signal),
    gcTime: 0,
    enabled: !guestOnly,
  });

  useEffect(() => {
    if (user) onEnter();
  }, [user, onEnter]);

  useEffect(() => {
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
  }, [ar]);

  function toggleLanguage() {
    const language = ar ? 'en' : 'ar';
    void i18n.changeLanguage(language);
  }

  return (
    <main className="welcome-page">
      <section className="panel welcome-card" aria-labelledby="welcome-title">
        <div className="row">
          <img src="icons/riwaq.svg" width="48" height="48" alt="Riwaq" />
          <button className="textbtn" type="button" onClick={toggleLanguage} lang={ar ? 'en' : 'ar'}>
            {ar ? 'English' : 'العربية'}
          </button>
        </div>
        {guestOnly ? (
          <>
            <h1 id="welcome-title">{ar ? 'مرحبًا بك في رواق' : 'Welcome to Riwaq'}</h1>
            <p>
              {ar
                ? 'هذا العرض يعمل بالكامل في متصفحك كضيف. جميع أدوات التبريد والمسح والتصميم متاحة. الحسابات والمزامنة والمستشار عبر الإنترنت تتطلب تشغيل النظام الكامل.'
                : 'This demo runs entirely in your browser as a guest. Every cooling, scanning and design tool is available. Accounts, sync and the online advisor need the full Riwaq system.'}
            </p>
          </>
        ) : (
          <>
            <h1 id="welcome-title">{ar ? 'تسجيل الدخول إلى رواق' : 'Sign in to Riwaq'}</h1>
            <p>{ar ? 'اختر طريقة تسجيل الدخول.' : 'Choose a sign-in method.'}</p>
            <SignInForm onSignIn={onEnter} />
          </>
        )}
        {/* The demo tour runs as a guest, here and in the GitHub Pages demo. */}
        <button
          className={guestOnly ? 'btn primary' : 'btn'}
          type="button"
          onClick={() => {
            startTour();
            onEnter();
          }}
        >
          {ar ? 'ابدأ الجولة الإرشادية' : 'Take the guided tour'}
        </button>
        <button className="btn" type="button" onClick={onEnter}>
          {ar ? 'المتابعة كضيف' : 'Continue as guest'}
        </button>
      </section>
    </main>
  );
}
