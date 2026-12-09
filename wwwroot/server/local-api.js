const express = require('express');
const { attachLocalApiRoutes } = require('./local-api-routes');

const app = express();
const port = Number(process.env.LOCAL_API_PORT || 8086);
const configuredOrigins = new Set(
  String(process.env.LOCAL_API_ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
);
const requireAuthToken = process.env.LOCAL_API_REQUIRE_AUTH === '1';

const isOriginAllowed = (origin, reqHost) => {
  if (!origin) return true;
  if (configuredOrigins.has('*') || configuredOrigins.has(origin)) return true;
  try {
    const parsedOrigin = new URL(origin);
    const originHost = parsedOrigin.hostname.toLowerCase();
    const requestHostname = String(reqHost || '').split(':')[0].toLowerCase();
    if (originHost === 'localhost' || originHost === '127.0.0.1' || originHost === '::1') {
      return true;
    }
    return Boolean(requestHostname && originHost === requestHostname);
  } catch (error) {
    return false;
  }
};

const isReadOnlyLocalRequest = (req) => {
  const pathname = String(req.path || '').replace(/^\/api\/local/, '');
  if (pathname !== '/imgData') return false;
  const action = String((req.body && req.body.action) || '').trim();
  return ['page', 'tpl', 'system', 'upload', 'master-control'].includes(action);
};

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Restrict cross-origin access to same-host / localhost / explicitly configured origins.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    if (!isOriginAllowed(origin, req.headers.host)) {
      return res.status(403).json({ code: 400, msg: 'origin not allowed', data: [] });
    }
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Vary', 'Origin');
  }
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  if (requireAuthToken && !isReadOnlyLocalRequest(req)) {
    const authHeader = String(req.headers.authorization || '').trim();
    const bodyToken = String((req.body && req.body.token) || '').trim();
    const hasBearer = /^Bearer\s+\S+/i.test(authHeader);
    if (!hasBearer && !bodyToken) {
      return res.status(401).json({ code: 300, msg: 'authentication required', data: [] });
    }
  }
  return next();
});

attachLocalApiRoutes(app, '/api/local');
// Compatibility route for old clients still posting to /imgData on port 8068.
attachLocalApiRoutes(app, '');

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`[local-api] listening on http://0.0.0.0:${port}`);
});
