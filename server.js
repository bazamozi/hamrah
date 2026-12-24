const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const PARENT_PASSWORD = process.env.PARENT_PASSWORD || '1234';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const MAX_ITEMS = 5000;

function loadDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}

let db = loadDb();
db.messages = db.messages || [];
db.calls = db.calls || [];
db.usage = db.usage || []; // [{date, pkg, app, ms}]
db.apps = db.apps || [];
db.devices = db.devices || {};
db.deviceToken = process.env.DEVICE_TOKEN || db.deviceToken || crypto.randomBytes(6).toString('hex');

function saveDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db));
}

saveDb();

const sessions = new Set();

function parentAuth(req, res, next) {
  const token = req.headers['x-parent-token'];
  if (token && sessions.has(token)) return next();
  res.status(401).json({ error: 'unauthorized' });
}

function deviceAuth(req, res, next) {
  if (req.headers['x-device-token'] === db.deviceToken) return next();
  res.status(401).json({ error: 'unauthorized' });
}

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/login', (req, res) => {
  const password = String((req.body && req.body.password) || '');
  const a = Buffer.from(password);
  const b = Buffer.from(PARENT_PASSWORD);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    const token = crypto.randomBytes(24).toString('hex');
    sessions.add(token);
    res.json({ token });
  } else {
    res.status(401).json({ error: 'رمز اشتباه است' });
  }
});

// Device reports: messages, calls, installed apps, daily usage
app.post('/api/device/report', deviceAuth, (req, res) => {
  const body = req.body || {};
  const deviceId = String(body.deviceId || 'unknown');
  const deviceName = String(body.deviceName || 'گوشی فرزند');
  const now = Date.now();

  db.devices[deviceId] = { name: deviceName, lastSeen: now };

  const knownMsg = new Set(db.messages.map((m) => m.id));
  for (const m of body.messages || []) {
    const time = Number(m.time) || now;
    const id = crypto
      .createHash('sha1')
      .update([deviceId, m.pkg, time, m.title, m.text].join('|'))
      .digest('hex')
      .slice(0, 16);
    if (knownMsg.has(id)) continue;
    knownMsg.add(id);
    db.messages.push({
      id,
      deviceId,
      pkg: String(m.pkg || ''),
      app: String(m.app || m.pkg || ''),
      title: String(m.title || ''),
      text: String(m.text || ''),
      time,
      receivedAt: now
    });
  }
  db.messages.sort((x, y) => y.time - x.time);
  if (db.messages.length > MAX_ITEMS) db.messages.length = MAX_ITEMS;

  const knownCall = new Set(db.calls.map((c) => c.id));
  for (const c of body.calls || []) {
    const id = [deviceId, c.number, c.time, c.duration, c.type].join('|');
    const shortId = crypto.createHash('sha1').update(id).digest('hex').slice(0, 16);
    if (knownCall.has(shortId)) continue;
    knownCall.add(shortId);
    db.calls.push({
      id: shortId,
      deviceId,
      number: String(c.number || ''),
      name: String(c.name || ''),
      type: Number(c.type) || 0,
      duration: Number(c.duration) || 0,
      time: Number(c.time) || now
    });
  }
  db.calls.sort((x, y) => y.time - x.time);
  if (db.calls.length > MAX_ITEMS) db.calls.length = MAX_ITEMS;

  if (Array.isArray(body.apps)) {
    db.apps = body.apps
      .map((a) => ({
        deviceId,
        pkg: String(a.pkg || ''),
        app: String(a.app || a.pkg || ''),
        system: Boolean(a.system),
        updatedAt: now
      }))
      .filter((a) => a.pkg)
      .sort((x, y) => x.app.localeCompare(y.app));
  }

  for (const u of body.usage || []) {
    const date = String(u.date || '');
    const pkg = String(u.pkg || '');
    if (!date || !pkg) continue;
    const ms = Number(u.ms) || 0;
    const row = db.usage.find((r) => r.deviceId === deviceId && r.date === date && r.pkg === pkg);
    if (row) {
      row.ms = ms;
      row.app = String(u.app || row.app);
    } else {
      db.usage.push({ deviceId, date, pkg, app: String(u.app || pkg), ms });
    }
  }
  // Keep only the last 14 days of usage
  const minDate = new Date(now - 14 * 86400000).toISOString().slice(0, 10);
  db.usage = db.usage.filter((r) => r.date >= minDate);

  saveDb();
  res.json({ ok: true });
});

app.get('/api/data', parentAuth, (req, res) => {
  const now = Date.now();
  const today = new Date(now - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  res.json({
    now,
    today,
    deviceToken: db.deviceToken,
    devices: db.devices,
    messages: db.messages,
    calls: db.calls,
    apps: db.apps,
    usage: db.usage
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Hamrah server on port ${PORT}`);
  console.log(`Device token: ${db.deviceToken}`);
});
