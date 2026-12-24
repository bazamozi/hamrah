(function () {
  var state = { token: localStorage.getItem('hamrah_token') || '', data: null, tab: 'messages', thread: null, convs: [] };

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
    if (min < 1) return 'Ú©Ù…ØªØ± Ø§Ø² Û± Ø¯Ù‚ÛŒÙ‚Ù‡';
    var h = Math.floor(min / 60);
    var m = min % 60;
    return (h ? h + ' Ø³Ø§Ø¹Øª Ùˆ ' : '') + m + ' Ø¯Ù‚ÛŒÙ‚Ù‡';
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
        $('status').textContent = 'Ø®Ø·Ø§ Ø¯Ø± Ø§ØªØµØ§Ù„ Ø¨Ù‡ Ø³Ø±ÙˆØ±';
      }
    }
  }

  function render() {
    var d = state.data;
    var devices = Object.values(d.devices || {});
    var lastSeen = devices.reduce(function (m, x) { return Math.max(m, x.lastSeen || 0); }, 0);
    var st = $('status');
    if (!lastSeen) {
      st.textContent = 'Ù‡Ù†ÙˆØ² Ú¯ÙˆØ´ÛŒâ€ŒØ§ÛŒ Ù…ØªØµÙ„ Ù†Ø´Ø¯Ù‡ Ø§Ø³Øª';
      st.className = 'status';
    } else {
      var online = Date.now() - lastSeen < 20 * 60 * 1000;
      st.textContent = 'Ø¢Ø®Ø±ÛŒÙ† Ø§Ø±ØªØ¨Ø§Ø· Ú¯ÙˆØ´ÛŒ: ' + faDate(lastSeen) + (online ? ' (Ù…ØªØµÙ„)' : ' (Ù‚Ø·Ø¹)');
      st.className = 'status ' + (online ? 'online' : 'offline');
    }
    renderMessages();
    renderCalls();
    renderApps();
    renderUsage();
    renderSetup();
  }

  function msgKey(m) {
    return (m.app || '') + '|' + (m.title || 'Ù†Ø§Ù…Ø´Ø®Øµ');
  }

  function renderMessages() {
    var box = $('messages');
    var all = state.data.messages || [];
    var toolbar = $('msgSearch').parentNode;
    if (state.thread) {
      if (toolbar) toolbar.style.display = 'none';
      renderThread(box, all);
      return;
    }
    if (toolbar) toolbar.style.display = '';
    var q = ($('msgSearch').value || '').trim().toLowerCase();
    var groups = {};
    var order = [];
    all.forEach(function (m) {
      var k = msgKey(m);
      if (!groups[k]) {
        groups[k] = { key: k, app: m.app || '', title: m.title || 'Ù†Ø§Ù…Ø´Ø®Øµ', items: [] };
        order.push(k);
      }
      groups[k].items.push(m);
    });
    var convs = order.map(function (k) { return groups[k]; }).filter(function (c) {
      if (!q) return true;
      if ((c.title + ' ' + c.app).toLowerCase().indexOf(q) >= 0) return true;
      return c.items.some(function (m) { return String(m.text || '').toLowerCase().indexOf(q) >= 0; });
    });
    convs.forEach(function (c) {
      c.items.sort(function (a, b) { return (b.time || 0) - (a.time || 0); });
    });
    convs.sort(function (a, b) { return (b.items[0].time || 0) - (a.items[0].time || 0); });
    state.convs = convs;
    if (!convs.length) {
      box.innerHTML = '<div class="empty">' + (q ? 'Ù¾ÛŒØ§Ù…ÛŒ Ø¨Ø§ Ø§ÛŒÙ† Ø¬Ø³ØªØ¬Ùˆ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.' : 'Ù¾ÛŒØ§Ù…ÛŒ Ø«Ø¨Øª Ù†Ø´Ø¯Ù‡ Ø§Ø³Øª.') + '</div>';
      return;
    }
    box.innerHTML = '<div class="meta" style="color:#6b7280">' + convs.length + ' Ú¯ÙØªÚ¯Ùˆ â€” Ø±ÙˆÛŒ Ù‡Ø± Ú¯ÙØªÚ¯Ùˆ Ø¨Ø²Ù†ÛŒØ¯ ØªØ§ Ù¾ÛŒØ§Ù…â€ŒÙ‡Ø§ÛŒØ´ Ø±Ø§ Ø¨Ø¨ÛŒÙ†ÛŒØ¯.</div>' +
      convs.map(function (c, i) {
        var last = c.items[0];
        var text = String(last.text || '').replace(/\s+/g, ' ');
        if (text.length > 90) text = text.slice(0, 90) + 'â€¦';
        return '<div class="item" data-conv="' + i + '" style="cursor:pointer">' +
          '<div class="top"><div><span class="who">' + esc(c.title) + '</span> ' +
          '<span class="app">' + esc(c.app) + '</span> ' +
          '<span class="chip">' + c.items.length + ' Ù¾ÛŒØ§Ù…</span></div>' +
          '<div class="time">' + faDate(last.time) + '</div></div>' +
          '<div class="body" style="color:#4b5563">' + esc(text) + '</div></div>';
      }).join('');
  }

  function renderThread(box, all) {
    var key = msgKey(state.thread);
    var items = all.filter(function (m) { return msgKey(m) === key; })
      .sort(function (a, b) { return (a.time || 0) - (b.time || 0); });
    box.innerHTML = '<div class="item" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">' +
      '<button type="button" id="threadBack" class="ghost">Ø¨Ø§Ø²Ú¯Ø´Øª Ø¨Ù‡ Ú¯ÙØªÚ¯ÙˆÙ‡Ø§</button>' +
      '<div><span class="who">' + esc(state.thread.title) + '</span> ' +
      '<span class="app">' + esc(state.thread.app) + '</span></div>' +
      '<div class="meta" style="margin:0">' + items.length + ' Ù¾ÛŒØ§Ù…</div></div>' +
      (items.length ? items.map(function (m) {
        return '<div class="item">' +
          '<div class="top"><div class="time">' + faDate(m.time) + '</div></div>' +
          '<div class="body">' + esc(m.text) + '</div></div>';
      }).join('') : '<div class="empty">Ù¾ÛŒØ§Ù…ÛŒ Ù†ÛŒØ³Øª.</div>');
  }

  function renderCalls() {
    var list = state.data.calls || [];
    var box = $('calls');
    if (!list.length) {
      box.innerHTML = '<div class="empty">ØªÙ…Ø§Ø³ÛŒ Ø«Ø¨Øª Ù†Ø´Ø¯Ù‡ Ø§Ø³Øª.</div>';
      return;
    }
    var labels = { 1: ['ÙˆØ±ÙˆØ¯ÛŒ', 'in'], 2: ['Ø®Ø±ÙˆØ¬ÛŒ', 'out'], 3: ['Ø¨ÛŒâ€ŒÙ¾Ø§Ø³Ø®', 'missed'] };
    box.innerHTML = list.map(function (c) {
      var l = labels[c.type] || ['Ø³Ø§ÛŒØ±', ''];
      return '<div class="item">' +
        '<div class="top"><div><span class="who">' + esc(c.name || c.number || 'Ø´Ù…Ø§Ø±Ù‡ Ù†Ø§Ø´Ù†Ø§Ø³') + '</span> ' +
        '<span class="chip ' + l[1] + '">' + l[0] + '</span></div>' +
        '<div class="time">' + faDate(c.time) + '</div></div>' +
        '<div class="meta">' + esc(c.number) + (c.duration ? ' â€” Ù…Ø¯Øª: ' + Math.round(c.duration) + ' Ø«Ø§Ù†ÛŒÙ‡' : '') + '</div>' +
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
      box.innerHTML = '<div class="empty">Ù„ÛŒØ³Øª Ø¨Ø±Ù†Ø§Ù…Ù‡â€ŒÙ‡Ø§ Ø®Ø§Ù„ÛŒ Ø§Ø³Øª.</div>';
      return;
    }
    box.innerHTML = '<div class="meta" style="color:#6b7280;margin-bottom:8px">' + list.length + ' Ø¨Ø±Ù†Ø§Ù…Ù‡</div>' +
      list.map(function (a) {
        return '<div class="item"><div class="top"><span class="who">' + esc(a.app) + '</span>' +
          '<span class="app">' + esc(a.pkg) + '</span></div></div>';
      }).join('');
  }

  // The phone stores the app icon after the name, separated by \u0001.
  function splitApp(field) {
    var s = String(field == null ? '' : field);
    var i = s.indexOf('\u0001');
    if (i < 0) return { name: s, icon: '' };
    return { name: s.slice(0, i), icon: s.slice(i + 1) };
  }

  function appIconHtml(p) {
    if (p.icon && p.icon.indexOf('data:image/') === 0) {
      return '<img src="' + esc(p.icon) + '" alt="" style="width:30px;height:30px;border-radius:7px;object-fit:contain;margin-left:8px;flex:none" />';
    }
    var letter = (p.name || '?').trim().charAt(0) || '?';
    return '<span style="width:30px;height:30px;border-radius:50%;background:#e0e7ff;color:#3730a3;display:inline-flex;align-items:center;justify-content:center;font-size:14px;margin-left:8px;flex:none">' + esc(letter) + '</span>';
  }

  function renderUsage() {
    var date = $('usageDate').value || todayStr();
    var rows = (state.data.usage || []).filter(function (r) { return r.date === date; })
      .sort(function (a, b) { return b.ms - a.ms; });
    var box = $('usage');
    if (!rows.length) {
      box.innerHTML = '<div class="empty">Ø¨Ø±Ø§ÛŒ Ø§ÛŒÙ† Ø±ÙˆØ² Ø§Ø³ØªÙØ§Ø¯Ù‡â€ŒØ§ÛŒ Ø«Ø¨Øª Ù†Ø´Ø¯Ù‡ Ø§Ø³Øª.</div>';
      return;
    }
    var total = rows.reduce(function (s, r) { return s + r.ms; }, 0);
    box.innerHTML = '<div class="meta" style="color:#6b7280;margin-bottom:8px">Ù…Ø¬Ù…ÙˆØ¹: ' + faDuration(total) + '</div>' +
      rows.map(function (r) {
        var p = splitApp(r.app);
        return '<div class="item"><div class="top" style="align-items:center;margin-bottom:0">' +
          '<div style="display:flex;align-items:center;min-width:0">' + appIconHtml(p) +
          '<span class="who">' + esc(p.name) + '</span></div>' +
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
      : '<div class="kv"><span>Ù‡ÛŒÚ† Ú¯ÙˆØ´ÛŒâ€ŒØ§ÛŒ Ù‡Ù†ÙˆØ² ÙˆØµÙ„ Ù†Ø´Ø¯Ù‡ Ø§Ø³Øª.</span></div>';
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
      $('loginError').textContent = 'Ø±Ù…Ø² Ø§Ø´ØªØ¨Ø§Ù‡ Ø§Ø³Øª.';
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
  $('messages').addEventListener('click', function (e) {
    if (e.target.closest('#threadBack')) {
      state.thread = null;
      renderMessages();
      return;
    }
    var row = e.target.closest('[data-conv]');
    if (!row) return;
    var c = state.convs[Number(row.getAttribute('data-conv'))];
    if (!c) return;
    state.thread = { app: c.app, title: c.title };
    renderMessages();
    window.scrollTo(0, 0);
  });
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
توضیح دادن
