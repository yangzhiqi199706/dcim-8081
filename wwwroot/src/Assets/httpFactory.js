import axios from 'axios';
import { message } from 'antd';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';
import { t } from '../i18n';

let needLoadingRequestCount = 0;

function showLoading() {
  if (needLoadingRequestCount === 0) {
    NProgress.start();
  }
  needLoadingRequestCount += 1;
}

function hideLoading() {
  needLoadingRequestCount -= 1;
  needLoadingRequestCount = Math.max(needLoadingRequestCount, 0);
  if (needLoadingRequestCount === 0) {
    NProgress.done();
  }
}

export function createHttpClient({
  baseURL,
  contentType,
  successCodes = [100],
  fallbackI18nKey = 'http.requestFailed',
  failReturn = 'data',
  withProgress = true,
}) {
  const http = axios.create({
    baseURL,
    timeout: 300000,
    crossDomain: true,
  });

  if (contentType) {
    http.defaults.headers.post['Content-Type'] = contentType;
  }

  if (withProgress) {
    http.interceptors.request.use(
      (config) => {
        if (config && typeof config.url === 'string') {
          config.url = decodeURI(encodeURI(config.url).replace('%E2%80%8B', ''));
        }
        if (!config || !config.headers || config.headers.showLoading !== false) {
          showLoading();
        }
        return config;
      },
      (err) => {
        const errConfig = err && err.config ? err.config : {};
        if (errConfig.headers && errConfig.headers.showLoading !== false) {
          hideLoading();
        }
        if (!errConfig.silentErrors) message.error(t('http.requestTimeout'));
        return Promise.reject(err);
      }
    );
  }

  http.interceptors.response.use(
    (response) => {
      if (withProgress && response.config && response.config.headers && response.config.headers.showLoading !== false) {
        hideLoading();
      }
      if (response.data && response.data.code === 300) {
        if (!response.config || !response.config.silentErrors) message.error(t('auth.sessionExpired'));
        if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'test') {
          const params = new URLSearchParams(window.location.search || '');
          if (params.get('type') === null) {
            try { localStorage.removeItem('wl'); } catch (storageErr) { /* ignore */ }
          }
        }
        return null;
      }
      if (response.data && successCodes.includes(response.data.code)) {
        return response.data;
      }
      if (!response.config || !response.config.silentErrors) message.error((response.data && response.data.msg) || t(fallbackI18nKey));
      return failReturn === 'null' ? null : response.data;
    },
    (error) => {
      if (withProgress) {
        hideLoading();
      }
      if (error && error.response && error.response.status) {
        return Promise.reject(error.response);
      }
      return Promise.reject(error || new Error(t(fallbackI18nKey)));
    }
  );

  return http;
}
