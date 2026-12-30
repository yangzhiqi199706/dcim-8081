import { createHttpClient } from './httpFactory';
import { localApiBase } from '../config/endpoints';

const baseURL = localApiBase;

const http = createHttpClient({
  baseURL,
  contentType: 'application/json;charset=UTF-8',
  successCodes: [100, 400],
  fallbackI18nKey: 'http.requestFailed',
  failReturn: 'data',
  withProgress: false,
});

http.interceptors.request.use((config) => {
  try {
    const token = typeof window !== 'undefined' && window.localStorage
      ? (window.localStorage.getItem('wl') || '').trim()
      : '';
    if (config.url === 'savePage' && config.data && typeof config.data === 'object') {
      const session = window.localStorage.getItem('token') || token;
      if (session) config.data = { ...config.data, token: session };
    }
    if (token) {
      config.headers = config.headers || {};
      if (!config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch (error) {
    // Ignore storage access errors in restricted contexts.
  }
  return config;
});

export default http;
