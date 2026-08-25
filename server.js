const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

let webpush = null;
try { webpush = require('web-push'); } catch (_) { webpush = null; }

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const SUB_FILE = path.join(DATA_DIR, 'push-subscriptions.json');
const ENV_FILE = path.join(__dirname, '.env');
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const [key, ...rest] = trimmed.split('=');
    if (!process.env[key]) process.env[key] = rest.join('=').replace(/^['\"]|['\"]$/g, '');
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

const allowedSections = new Set(['user', 'faction', 'company', 'market', 'torn', 'key']);
const allowedExtras = new Set(['from', 'to', 'limit', 'sort', 'stat', 'timestamp', 'cat', 'offset']);

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(SUB_FILE)) fs.writeFileSync(SUB_FILE, '[]');
}

function readSubs() {
  try { ensureDataDir(); return JSON.parse(fs.readFileSync(SUB_FILE, 'utf8') || '[]'); }
  catch { return []; }
}

function writeSubs(subs) {
  ensureDataDir();
  fs.writeFileSync(SUB_FILE, JSON.stringify(subs, null, 2));
}

function pushConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY || '';
  const subject = process.env.VAPID_SUBJECT || 'mailto:lumbercorp@example.local';
  const configured = Boolean(webpush && publicKey && privateKey);
  if (configured) webpush.setVapidDetails(subject, publicKey, privateKey);
  return { configured, publicKey, privateKey: privateKey ? 'set' : '', subject, webPushAvailable: Boolean(webpush), subscriptions: readSubs().length };
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': type.includes('html') ? 'no-store' : 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Torn-Key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(body);
}

function sendJson(res, status, obj) { send(res, status, JSON.stringify(obj)); }

function readJsonBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', chunk => {
      data += chunk;
      if (data.length > limit) reject(new Error('Request body too large'));
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function proxyTorn(req, res, parsed) {
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (req.method !== 'GET') return sendJson(res, 405, { error: { code: 405, error: 'GET only' } });

  const section = (parsed.searchParams.get('section') || 'user').toLowerCase();
  const id = (parsed.searchParams.get('id') || '').replace(/[^0-9a-zA-Z_-]/g, '');
  const selections = (parsed.searchParams.get('selections') || '').replace(/[^a-zA-Z0-9_,]/g, '');
  const key = String(req.headers['x-torn-key'] || parsed.searchParams.get('key') || '').trim();

  if (!allowedSections.has(section)) return sendJson(res, 400, { error: { code: 400, error: 'Unsupported Torn API section' } });
  if (!key || key.length < 8) return sendJson(res, 400, { error: { code: 400, error: 'Missing Torn API key' } });

  const params = new URLSearchParams();
  if (selections) params.set('selections', selections);
  params.set('key', key);
  params.set('comment', 'LumberCorp');
  for (const [name, value] of parsed.searchParams.entries()) {
    if (allowedExtras.has(name) && value) params.set(name, value);
  }

  const apiPath = `/${section}/${id ? `${encodeURIComponent(id)}` : ''}?${params.toString()}`;
  const upstream = https.request({
    hostname: 'api.torn.com',
    method: 'GET',
    path: apiPath,
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'LumberCorp/0.2 Torn companion app'
    },
    timeout: 12000
  }, (apiRes) => {
    let data = '';
    apiRes.setEncoding('utf8');
    apiRes.on('data', chunk => { data += chunk; });
    apiRes.on('end', () => {
      const status = apiRes.statusCode >= 200 && apiRes.statusCode < 500 ? apiRes.statusCode : 502;
      send(res, status, data || '{}');
    });
  });

  upstream.on('timeout', () => upstream.destroy(new Error('Torn API request timed out')));
  upstream.on('error', err => sendJson(res, 502, { error: { code: 502, error: `Torn API proxy failed: ${err.message}` } }));
  upstream.end();
}

async function pushApi(req, res, parsed) {
  if (req.method === 'OPTIONS') return send(res, 204, '');
  const cfg = pushConfig();

  if (parsed.pathname === '/api/push/status' && req.method === 'GET') {
    return sendJson(res, 200, { configured: cfg.configured, publicKey: cfg.publicKey, subject: cfg.subject, webPushAvailable: cfg.webPushAvailable, subscriptions: cfg.subscriptions });
  }

  if (parsed.pathname === '/api/push/subscribe' && req.method === 'POST') {
    try {
      const sub = await readJsonBody(req);
      if (!sub || !sub.endpoint) return sendJson(res, 400, { ok: false, message: 'Missing PushSubscription endpoint' });
      const subs = readSubs().filter(existing => existing.endpoint !== sub.endpoint);
      subs.push({ ...sub, createdAt: new Date().toISOString(), userAgent: req.headers['user-agent'] || '' });
      writeSubs(subs);
      return sendJson(res, 200, { ok: true, message: 'Subscription saved', status: { ...cfg, subscriptions: subs.length } });
    } catch (err) {
      return sendJson(res, 400, { ok: false, message: err.message });
    }
  }

  if (parsed.pathname === '/api/push/test' && req.method === 'POST') {
    let payload = { title: 'LumberCorp', body: 'Push backend test.' };
    try { payload = { ...payload, ...(await readJsonBody(req)) }; } catch (_) {}
    if (!cfg.webPushAvailable) return sendJson(res, 501, { ok: false, message: 'Install optional dependency: npm install web-push', status: cfg });
    if (!cfg.configured) return sendJson(res, 200, { ok: false, message: 'Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to enable remote pushes.', status: cfg });
    const subs = readSubs();
    const results = await Promise.allSettled(subs.map(sub => webpush.sendNotification(sub, JSON.stringify(payload))));
    const stale = new Set();
    results.forEach((r, i) => {
      if (r.status === 'rejected' && [404, 410].includes(r.reason && r.reason.statusCode)) stale.add(subs[i].endpoint);
    });
    if (stale.size) writeSubs(subs.filter(s => !stale.has(s.endpoint)));
    return sendJson(res, 200, { ok: true, message: `Push attempted for ${subs.length} subscription(s); removed ${stale.size} stale.`, sent: results.filter(r => r.status === 'fulfilled').length, failed: results.filter(r => r.status === 'rejected').length, status: pushConfig() });
  }

  return sendJson(res, 404, { ok: false, message: 'Unknown push endpoint' });
}

function serveStatic(req, res, parsed) {
  let pathname = decodeURIComponent(parsed.pathname);
  if (pathname === '/') pathname = '/index.html';
  const normalized = path.normalize(pathname).replace(/^([/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, normalized);
  if (!filePath.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (fallbackErr, fallback) => {
        if (fallbackErr) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
        send(res, 200, fallback, 'text/html; charset=utf-8');
      });
      return;
    }
    const type = MIME[path.extname(filePath)] || 'application/octet-stream';
    send(res, 200, data, type);
  });
}

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (parsed.pathname === '/health') return sendJson(res, 200, { ok: true, app: 'LumberCorp', version: '0.2-upgraded' });
  if (parsed.pathname === '/api/torn') return proxyTorn(req, res, parsed);
  if (parsed.pathname.startsWith('/api/push/')) return pushApi(req, res, parsed).catch(err => sendJson(res, 500, { ok: false, message: err.message }));
  return serveStatic(req, res, parsed);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`LumberCorp upgraded app listening on http://0.0.0.0:${PORT}`);
  const cfg = pushConfig();
  console.log(`Push backend: ${cfg.configured ? 'VAPID configured' : 'scaffold/local mode'}; web-push ${cfg.webPushAvailable ? 'available' : 'not installed'}`);
});
