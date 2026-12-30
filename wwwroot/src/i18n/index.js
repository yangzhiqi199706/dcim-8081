import zhCN from './dictionaries/zh-CN';
import enUS from './dictionaries/en-US';
import { inflateRaw } from 'pako/lib/inflate';
import auto from './dictionaries/autoRuntime.json';
import autoExtra from './dictionaries/auto-extra';
import { zhBulk, enBulk } from './dictionaries/bulk';
import { zhHost, enHost } from './dictionaries/bulkHost';
import { zhScene, enScene } from './dictionaries/bulkScene';
import { paletteSearchZh, paletteSearchEn } from './dictionaries/paletteSearch';
import { textSeriesZh, textSeriesEn } from './dictionaries/textSeries';
import { searchSelectionZh, searchSelectionEn } from './dictionaries/searchSelection';

const dictionaries = {
  'zh-CN': { ...zhCN, paletteSearch: paletteSearchZh, textSeries: textSeriesZh, searchSelection: searchSelectionZh,
    bulk: zhBulk, bulkHost: zhHost, bulkScene: zhScene, auto: { ...auto.common, ...auto['zh-CN'], ...(autoExtra['zh-CN'] || {}) } },
  'en-US': { ...enUS, paletteSearch: paletteSearchEn, textSeries: textSeriesEn, searchSelection: searchSelectionEn,
    bulk: enBulk, bulkHost: enHost, bulkScene: enScene, auto: { ...auto.common, ...auto['en-US'], ...(autoExtra['en-US'] || {}) } },
};

const DEFAULT_LOCALE = 'zh-CN';

const isObject = (value) => value !== null && typeof value === 'object';

const getByPath = (source, path) => {
  if (!path) return undefined;
  // Legacy page templates must remain available to synchronous token lookups.
  if (path.startsWith('auto.')) {
    const key = path.slice(5);
    const entry = source.auto[key];
    if (entry && entry.deflated) {
      const bytes = Uint8Array.from(atob(entry.deflated), ch => ch.charCodeAt(0));
      source.auto[key] = inflateRaw(bytes, { to: 'string' });
    }
    return source.auto[key];
  }
  return path.split('.').reduce((current, segment) => {
    if (!isObject(current)) return undefined;
    return current[segment];
  }, source);
};

const resolveLocale = () => {
  const saved = localStorage.getItem('app_locale');
  if (saved && dictionaries[saved]) {
    return saved;
  }
  return DEFAULT_LOCALE;
};

export const getLocale = () => resolveLocale();

export const setLocale = (locale) => {
  if (dictionaries[locale]) {
    localStorage.setItem('app_locale', locale);
  }
};

export const t = (key, fallback = '') => {
  const locale = resolveLocale();
  const active = dictionaries[locale] || dictionaries[DEFAULT_LOCALE];
  const value = getByPath(active, key);
  if (typeof value === 'string') return value;
  const defaultValue = getByPath(dictionaries[DEFAULT_LOCALE], key);
  if (typeof defaultValue === 'string') return defaultValue;
  return fallback || key;
};

const I18N_TOKEN_PREFIX = '__i18n__.';

export const resolveI18nToken = (value) => {
  if (typeof value !== 'string') return value;
  if (!value.startsWith(I18N_TOKEN_PREFIX)) return value;
  return t(value.slice(I18N_TOKEN_PREFIX.length), value);
};

export const localizeDeep = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => localizeDeep(item));
  }
  if (isObject(value)) {
    const output = {};
    Object.keys(value).forEach((key) => {
      output[key] = localizeDeep(value[key]);
    });
    return output;
  }
  return resolveI18nToken(value);
};

export default t;
