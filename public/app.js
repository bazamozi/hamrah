(function () {
  var state = { token: localStorage.getItem('hamrah_token') || '', data: null, tab: 'messages' };

  var $ = function (id) { return document.getElementById(id); };

  function faDate(ts) {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        dateStyle: 'short', timeStyle: 'short'
      }).format(new Date(ts));
    } catch (e) {
      return new Date(ts).toLocaleString();
    }
  }

  function faDuration(ms) {
    var min = Math.round(ms / 60000);
    if (min < 1) return 'کمتر از ۱ دقیقه';
    var h = Math.floor(min / 60);
    var m = min % 60;
    return (h ? h + ' ساعت و ' : '') + m + ' دقیقه';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function todayStr() {
    var d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  async function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (state.token) headers['x-parent-token'] = state.token;
    var res = await fetch(path, Object.assign({}, opts, { headers: headers }));
    if (res.status === 401) throw new Error('unauthorized');
    return res.json();
  }

  function showLogin() {
    $('login').classList.remove('hidden');
    $('app').classList.add('hidden');
  }

  function showApp() {
    $('login').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('usageDate').value = todayStr();
    load();
  }

  async function load() {
    try {
      var data = await api('/api/data');
      state.data = data;
      render();
    } catch (e) {
      if (e.message === 'unauthorized') {
        state.token = '';
        localStorage.removeItem('hamrah_token');
        showLogin();
      } else {
        $('status').textContent = 'خطا در اتصال به سرور';
      }
    }
  }

  function render() {
    var d = state.data;
    var devices = Object.values(d.devices || {});
    var lastSeen = devices.reduce(function (m, x) { return Math.max(m, x.lastSeen || 0); }, 0);
    var st = $('status');
    if (!lastSeen) {
      st.textContent = 'هنوز گوشی‌ای متصل نشده است';
      st.className = 'status';
    } else {
      var online = Date.now() - lastSeen < 20 * 60 * 1000;
      st.textContent = 'آخرین ارتباط گوشی: ' + faDate(lastSeen) + (online ? ' (متصل)' : ' (قطع)');
      st.className = 'status ' + (online ? 'online' : 'offline');
    }
    renderMessages();
    renderCalls();
    renderApps();
    renderUsage();
    renderSetup();
  }

  function renderMessages() {
    var q = ($('msgSearch').value || '').trim().toLowerCase();
    var list = (state.data.messages || []).filter(function (m) {
      if (!q) return true;
      return (m.title + ' ' + m.text + ' ' + m.app).toLowerCase().indexOf(q) >= 0;
    });
    var box = $('messages');
    if (!list.length) {
      box.innerHTML = '<div class="empty">پیامی ثبت نشده است.</div>';
      return;
    }
    box.innerHTML = list.map(function (m) {
      return '<div class="item">' +
        '<div class="top"><div><span class="who">' + esc(m.title || 'نامشخص') + '</span> ' +
        '<span class="app">' + esc(m.app) + '</span></div>' +
        '<div class="time">' + faDate(m.time) + '</div></div>' +
        '<div class="body">' + esc(m.text) + '</div></div>';
    }).join('');
  }

  function renderCalls() {
    var list = state.data.calls || [];
    var box = $('calls');
    if (!list.length) {
      box.innerHTML = '<div class="empty">تماسی ثبت نشده است.</div>';
      return;
    }
    var labels = { 1: ['ورودی', 'in'], 2: ['خروجی', 'out'], 3: ['بی‌پاسخ', 'missed'] };
    box.innerHTML = list.map(function (c) {
      var l = labels[c.type] || ['سایر', ''];
      return '<div class="item">' +
        '<div class="top"><div><span class="who">' + esc(c.name || c.number || 'شماره ناشناس') + '</span> ' +
        '<span class="chip ' + l[1] + '">' + l[0] + '</span></div>' +
        '<div class="time">' + faDate(c.time) + '</div></div>' +
        '<div class="meta">' + esc(c.number) + (c.duration ? ' — مدت: ' + Math.round(c.duration) + ' ثانیه' : '') + '</div>' +
        '</div>';
    }).join('');
  }

  function renderApps() {
    var q = ($('appSearch').value || '').trim().toLowerCase();
    var list = (state.data.apps || []).filter(function (a) {
      return !q || (a.app + ' ' + a.pkg).toLowerCase().indexOf(q) >= 0;
    });
    var box = $('apps');
    if (!list.length) {
      box.innerHTML = '<div class="empty">لیست برنامه‌ها خالی است.</div>';
      return;
    }
    box.innerHTML = '<div class="meta" style="color:#6b7280;margin-bottom:8px">' + list.length + ' برنامه</div>' +
      list.map(function (a) {
        return '<div class="item"><div class="top"><span class="who">' + esc(a.app) + '</span>' +
          '<span class="app">' + esc(a.pkg) + '</span></div></div>';
      }).join('');
  }

  function renderUsage() {
    var date = $('usageDate').value || todayStr();
    var rows = (state.data.usage || []).filter(function (r) { return r.date === date; })
      .sort(function (a, b) { return b.ms - a.ms; });
    var box = $('usage');
    if (!rows.length) {
      box.innerHTML = '<div class="empty">برای این روز استفاده‌ای ثبت نشده است.</div>';
      return;
    }
    var total = rows.reduce(function (s, r) { return s + r.ms; }, 0);
    box.innerHTML = '<div class="meta" style="color:#6b7280;margin-bottom:8px">مجموع: ' + faDuration(total) + '</div>' +
      rows.map(function (r) {
        return '<div class="item"><div class="top"><span class="who">' + esc(r.app) + '</span>' +
          '<span class="time">' + faDuration(r.ms) + '</span></div></div>';
      }).join('');
  }

  function renderSetup() {
    $('serverUrl').textContent = location.origin;
    $('deviceToken').textContent = state.data.deviceToken;
    var devices = Object.values(state.data.devices || {});
    $('devices').innerHTML = devices.length
      ? devices.map(function (x) {
          return '<div class="kv"><span>' + esc(x.name) + '</span><span>' + faDate(x.lastSeen) + '</span></div>';
        }).join('')
      : '<div class="kv"><span>هیچ گوشی‌ای هنوز وصل نشده است.</span></div>';
  }

  // Events
  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    $('loginError').textContent = '';
    try {
      var res = await api('/api/login', { method: 'POST', body: JSON.stringify({ password: $('password').value }) });
      if (!res.token) throw new Error('bad');
      state.token = res.token;
      localStorage.setItem('hamrah_token', res.token);
      $('password').value = '';
      showApp();
    } catch (err) {
      $('loginError').textContent = 'رمز اشتباه است.';
    }
  });

  $('logout').addEventListener('click', function () {
    state.token = '';
    state.data = null;
    localStorage.removeItem('hamrah_token');
    showLogin();
  });

  $('refresh').addEventListener('click', load);
  $('msgSearch').addEventListener('input', renderMessages);
  $('appSearch').addEventListener('input', renderApps);
  $('usageDate').addEventListener('change', renderUsage);

  $('tabs').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    state.tab = btn.dataset.tab;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('active', b === btn); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.id === 'tab-' + state.tab); });
  });

  // Start
  if (state.token) {
    showApp();
  } else {
    showLogin();
  }
  setInterval(function () {
    if (state.token && state.data) load();
  }, 10000);
})();
