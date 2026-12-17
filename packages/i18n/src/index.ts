import i18next from 'i18next';
import ar from '../locales/ar/translation.json';
import en from '../locales/en/translation.json';
export { ar, en };
export const i18n = i18next.createInstance();
void i18n.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en }, ar: { translation: ar } },
  initAsync: false,
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
});
export function formatNumber(value: number, digits = 0) {
  return value.toLocaleString(i18n.language === 'ar' ? 'ar-AE' : 'en-US', { maximumFractionDigits: digits });
}
