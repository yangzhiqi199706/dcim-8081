import axios from 'axios';
import request from '../Assets/httpload';
import requestnode from '../Assets/httploadnode';
import httploadvideo from '../Assets/httploadvideo';
import { appBase, mainApiBase } from '../config/endpoints';
import { buildDataSourceApiUrl, normalizeDataSourceHost, tagDataSourceResponse } from './dataSource';
import { t } from '../i18n';

const VIDEO_TOKEN_KEY = 'videoToken';
const VIDEO_LOGIN_PATH = 'api/user/login';
let videoTokenCache = '';

function readRuntimeEndpoints() {
  return (typeof window !== 'undefined' && window.__RUNTIME_ENDPOINTS__) || {};
}

function readAuthToken() {
  if (typeof window === 'undefined') return '';
  const pick = (store) => {
    if (!store) return '';
    return String(store.getItem('token') || store.getItem('wl') || '').trim().slice(0, 2048);
  };
  try {
    const own = pick(window.localStorage);
    if (own) return own;
  } catch (err) {
    // Ignore storage access errors.
  }
  try {
    if (window.parent && window.parent !== window) {
      const parentTok = pick(window.parent.localStorage);
      if (parentTok) return parentTok;
    }
  } catch (err) {
    // Ignore cross-origin parent errors.
  }
  return '';
}

function getStoredVideoToken() {
  if (videoTokenCache) return videoTokenCache;
  const token = sessionStorage.getItem(VIDEO_TOKEN_KEY) || localStorage.getItem(VIDEO_TOKEN_KEY) || '';
  videoTokenCache = token;
  return token;
}

function setStoredVideoToken(token) {
  const val = String(token || '').trim();
  if (!val) return;
  videoTokenCache = val;
  sessionStorage.setItem(VIDEO_TOKEN_KEY, val);
}

function extractVideoToken(res) {
  var data = (res && res.data) ? res.data : null;
  var candidates = [
    res && res.videoToken,
    res && res.token,
    res && res.accessToken,
    res && res['access-token'],
    data && data.videoToken,
    data && data.token,
    data && data.accessToken,
    data && data['access-token'],
  ];

  for (var i = 0; i < candidates.length; i++) {
    var v = candidates[i];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return '';
}

export default {
  mainURL() {
    return `${appBase}/`;
  },
  viewURL() {
    return `${mainApiBase}/`;
  },
  getData(url, data, options = {}) {
    return request({
      ...options,
      url,
      method: 'post',
      data,
    });
  },
  getDataFrom(sourceHost, url, data, options = {}) {
    const normalizedHost = normalizeDataSourceHost(sourceHost);
    if (!normalizedHost) return this.getData(url, data, options).then(res => tagDataSourceResponse(res, ''));
    return axios.post(buildDataSourceApiUrl(normalizedHost, url), data, {
      timeout: options.timeout || 300000,
      headers: {
        'Content-Type': 'multipart/form-data;application/json;charset=UTF-8;',
      },
    }).then(res => {
      const payload = res && res.data ? res.data : null;
      if (!payload || payload.code !== 100) {
        throw new Error((payload && payload.msg) || t('http.requestFailed'));
      }
      return tagDataSourceResponse(payload, normalizedHost);
    });
  },
  getDataLocal(url, data) {
    return requestnode({
      url,
      method: 'post',
      data,
    }).then((res) => {
      if (!res || url !== 'imgData') return res;
      const action = data && data.action;
      if (action !== 'upload' && action !== 'system') return res;
      if (!Array.isArray(res.data)) return res;
      return {
        ...res,
        data: res.data.filter((item) => item && typeof item.imgUrl === 'string' && item.imgUrl.trim() !== ''),
      };
    });
  },
  getLegacyVideoAuthQuery() {
    const endpoints = readRuntimeEndpoints();
    const user = typeof endpoints.legacyVideoUser === 'string' ? endpoints.legacyVideoUser.trim() : '';
    const password = typeof endpoints.legacyVideoPassword === 'string' ? endpoints.legacyVideoPassword.trim() : '';
    if (!user || !password) return '';
    return `username=${encodeURIComponent(user)}&password=${encodeURIComponent(password)}`;
  },
  getVideoCatalog(queryString, options = {}) {
    const token = readAuthToken();
    const base = mainApiBase ? (mainApiBase.endsWith('/') ? mainApiBase.slice(0, -1) : mainApiBase) : '';
    const url = `${base}/api/v1/video/catalog?${queryString}`;
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }
    return axios.get(url, {
      timeout: options.timeout || 15000,
      withCredentials: true,
      headers,
    }).then((res) => (res && res.data ? res.data : null)).catch(() => null);
  },
  getDataVideo(url, data, config = {}) {
    const isLogin = String(url || '').includes(VIDEO_LOGIN_PATH);
    const headers = { ...(config.headers || {}) };

    if (!isLogin) {
      const token = getStoredVideoToken();
      if (token) headers['access-token'] = token;
    }

    return httploadvideo({
      url,
      method: 'get',
      data,
      ...config,
      headers,
    }).then((res) => {
      if (isLogin) {
        const token = extractVideoToken(res);
        if (token) setStoredVideoToken(token);
      }
      return res;
    });
  },
  async handlePostSubmit(url, formData, options = {}) {
    try {
      const result = await axios.post(url, formData, {
        timeout: options.timeout || 30000,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      });
      return result.data;
    } catch (err) {
      console.error(t('http.postError'), err);
      return false;
    }
  },
};

