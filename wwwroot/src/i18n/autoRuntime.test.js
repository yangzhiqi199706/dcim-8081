import original from './dictionaries/auto';
import extra from './dictionaries/auto-extra';
import { setLocale, t } from './index';

afterEach(() => localStorage.removeItem('app_locale'));

Object.keys(original).forEach(locale => {
  test('preserves every generated label and legacy template in ' + locale, () => {
    setLocale(locale);
    const expected = { ...original[locale], ...extra[locale] };
    Object.keys(expected).forEach(key => {
      const value = t('auto.' + key);
      if (value !== expected[key]) throw new Error('Dictionary mismatch for ' + key);
      expect(t('auto.' + key) === value).toBe(true);
    });
  });
});
