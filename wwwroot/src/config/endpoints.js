const RUNTIME_ENDPOINTS = (typeof window !== 'undefined' && window.__RUNTIME_ENDPOINTS__) || {};

const DEV_MODE = process.env.NODE_ENV === 'development';
const PROTOCOL = typeof window !== 'undefined' ? window.location.protocol : 'http:';
const HOSTNAME = typeof window !== 'undefined' ? window.location.hostname : 'localhost';

const APP_PORT = process.env.REACT_APP_APP_PORT || RUNTIME_ENDPOINTS.appPort || '8081';
const MAIN_API_PORT = process.env.REACT_APP_MAIN_API_PORT || RUNTIME_ENDPOINTS.mainApiPort || '8086';
const VIDEO_API_PORT = process.env.REACT_APP_VIDEO_API_PORT || RUNTIME_ENDPOINTS.videoApiPort || '18080';
const DOOR_COLLECTOR_PORT = process.env.REACT_APP_DOOR_COLLECTOR_PORT || RUNTIME_ENDPOINTS.doorCollectorPort || '8089';

function normalizeHost(host) {
  return String(host || HOSTNAME)
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split(':')[0];
}

function buildOrigin(host, port) {
  return `${PROTOCOL}//${normalizeHost(host)}:${port}`;
}

function joinUrl(base, path) {
  const cleanBase = String(base || '').replace(/\/+$/, '');
  const cleanPath = String(path || '').replace(/^\/+/, '');
  if (!cleanPath) return `${cleanBase}/`;
  return `${cleanBase}/${cleanPath}`;
}

function resolveAppBasePath(pathnameOverride, publicUrlOverride, configuredOverride) {
  const configured = configuredOverride !== undefined ? configuredOverride : RUNTIME_ENDPOINTS.appBasePath;
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/^\/+|\/+$/g, '');
  }
  const pathnameSource = pathnameOverride !== undefined
    ? pathnameOverride
    : (typeof window !== 'undefined' && window.location ? window.location.pathname : '');
  if (pathnameSource) {
    const dirPath = String(pathnameSource).replace(/\/[^/]*\.html?$/i, '');
    const cleaned = dirPath.replace(/^\/+|\/+$/g, '');
    if (cleaned) return cleaned;
  }
  const publicUrl = String(
    publicUrlOverride !== undefined ? publicUrlOverride : (process.env.PUBLIC_URL || '')
  ).trim();
  if (publicUrl && publicUrl !== '.' && publicUrl !== './') {
    const withoutOrigin = publicUrl.replace(/^https?:\/\/[^/]+/i, '');
    const cleaned = withoutOrigin.replace(/^\/+|\/+$/g, '');
    if (cleaned) return cleaned;
  }
  return '';
}

export function resolveAppBase(options = {}) {
  const origin = options.origin || (
    !DEV_MODE
    && typeof window !== 'undefined'
    && window.location
    && /^https?:$/i.test(window.location.protocol)
    && window.location.origin
      ? window.location.origin
      : buildOrigin(HOSTNAME, APP_PORT)
  );
  const basePath = resolveAppBasePath(
    options.pathname,
    options.publicUrl,
    options.configuredBasePath
  );
  return basePath ? joinUrl(origin, basePath) : String(origin || '').replace(/\/+$/, '');
}

export const appBase = resolveAppBase();
export const mainApiBase = buildOrigin(HOSTNAME, MAIN_API_PORT);
export const videoApiBase = buildOrigin(HOSTNAME, VIDEO_API_PORT);
export const doorCollectorBase = process.env.REACT_APP_DOOR_COLLECTOR_BASE
  || RUNTIME_ENDPOINTS.doorCollectorBase
  || buildOrigin(HOSTNAME, DOOR_COLLECTOR_PORT);

export const localApiBase = process.env.REACT_APP_LOCAL_API_BASE
  || RUNTIME_ENDPOINTS.localApiBase
  || (DEV_MODE ? '/api/local/' : joinUrl(mainApiBase, 'api/local'));

export function buildMainApiUrl(path, host = HOSTNAME) {
  return joinUrl(buildOrigin(host, MAIN_API_PORT), path);
}

export function resolveExportDownloadUrl(
  fileUrl,
  baseUriInput = (typeof document !== 'undefined' ? document.baseURI : '')
) {
  const raw = String(fileUrl || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }
  const baseStr = String(baseUriInput || '').trim();
  if (!baseStr) {
    return raw.startsWith('/') ? raw : `./${raw}`;
  }
  try {
    const baseUrl = new URL(baseStr);
    const baseDirPath = baseUrl.pathname.replace(/[^/]*$/, '');
    const cleanNoLeadingSlash = raw.replace(/^\/+/, '');
    const cleanBasePrefix = baseDirPath.replace(/^\/+/, '');

    // Avoid duplicating subpath (e.g. "/VIBuilder/VIBuilder/Images/exports/...")
    if (cleanBasePrefix && cleanNoLeadingSlash.toLowerCase().startsWith(cleanBasePrefix.toLowerCase())) {
      return new URL(`/${cleanNoLeadingSlash}`, baseUrl.origin).href;
    }
    if (/^images\//i.test(cleanNoLeadingSlash)) {
      return new URL(cleanNoLeadingSlash, baseUrl).href;
    }
    return new URL(raw, baseUrl).href;
  } catch (err) {
    return raw;
  }
}

