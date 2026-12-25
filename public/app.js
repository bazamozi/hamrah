(function () {
  var state = { token: localStorage.getItem('hamrah_token') || '', data: null, tab: 'messages', thread: null, convs: [], appFilter: null };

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

  function msgKey(m) {
    return (m.app || '') + '|' + (m.title || 'نامشخص');
  }

  // SMS messages are stored with pkg "sms"; an SMS app in the usage list has its own package name.
  var SMS_PKGS = [
    'com.google.android.apps.messaging',
    'com.android.mms',
    'com.android.messaging',
    'com.samsung.android.messaging'
  ];

  function msgMatchesApp(m, pkg) {
    var mp = String(m.pkg || '');
    if (mp === pkg) return true;
    if (mp === 'sms' && SMS_PKGS.indexOf(pkg) >= 0) return true;
    return false;
  }

  // The phone sends its diagnostics as a hidden message with this package name.
  var DIAG_PKG = 'hamrah_diag';

  function latestDiag() {
    var msgs = (state.data && state.data.messages) || [];
    for (var i = 0; i < msgs.length; i++) {
      if (msgs[i].pkg === DIAG_PKG) {
        try {
          return { d: JSON.parse(msgs[i].text || '{}'), time: msgs[i].time };
        } catch (e) {
          return null;
        }
      }
    }
    return null;
  }

  function diagLines(d) {
    var listener = d.listener ? d.listener : 'نامشخص';
    return '<div class="kv"><span>خواندن اعلان‌ها</span><span>' + esc(listener) + '</span></div>' +
      '<div class="kv"><span>اعلان‌های دیده‌شده</span><span>' + (d.notifCount || 0) + '</span></div>' +
      '<div class="kv"><span>اعلان از برنامه‌های پیام‌رسان</span><span>' + (d.msgCount || 0) + '</span></div>' +
      '<div class="kv"><span>پیام‌های فرستاده‌شده</span><span>' + (d.sentCount || 0) + '</span></div>' +
      '<div class="kv"><span>آخرین اعلان دیده‌شده</span><span style="word-break:break-word;text-align:left">' + esc(d.lastNotif || '—') + '</span></div>' +
      '<div class="kv"><span>آخرین اعلان پیام‌رسان</span><span style="word-break:break-word;text-align:left">' + esc(d.lastMsgNotif || '—') + '</span></div>';
  }

  function renderMessages() {
    var box = $('messages');
    var all = (state.data.messages || []).filter(function (m) { return m.pkg !== DIAG_PKG; });
    var toolbar = $('msgSearch').parentNode;
    var filterBar = $('msgFilter');
    if (filterBar) {
      filterBar.style.display = state.appFilter ? '' : 'none';
      if (state.appFilter) {
        $('msgFilterLabel').textContent = 'پیام‌های «' + state.appFilter.name + '»';
      }
    }
    if (state.appFilter) {
      all = all.filter(function (m) { return msgMatchesApp(m, state.appFilter.pkg); });
    }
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
        groups[k] = { key: k, app: m.app || '', title: m.title || 'نامشخص', items: [] };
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
      if (q) {
        box.innerHTML = '<div class="empty">پیامی با این جستجو پیدا نشد.</div>';
      } else if (state.appFilter) {
        var ld = latestDiag();
        var diag = ld
          ? '<div style="margin-top:12px;font-size:12px;color:#6b7280;line-height:2;text-align:right">' +
            'وضعیت گوشی (آخرین گزارش ' + faDate(ld.time) + '):<br>' + diagLines(ld.d) + '</div>'
          : '<div style="margin-top:12px;font-size:12px;color:#6b7280">اطلاعات گوشی هنوز نرسیده است. اگر برنامه «همراه» روی گوشی نسخه ۱.۵ نیست، آن را به‌روزرسانی کنید.</div>';
        box.innerHTML = '<div class="empty">برای «' + esc(state.appFilter.name) + '» پیامی ثبت نشده است.<br>' +
          'اگر باید پیام داشته باشد، در برنامه «همراه» روی گوشی فرزند، دسترسی «خواندن اعلان‌ها» و روشن بودن اعلان‌های آن برنامه را بررسی کنید.' + diag + '</div>';
      } else {
        box.innerHTML = '<div class="empty">پیامی ثبت نشده است.</div>';
      }
      return;
    }
    box.innerHTML = '<div class="meta" style="color:#6b7280">' + convs.length + ' گفتگو — روی هر گفتگو بزنید تا پیام‌هایش را ببینید.</div>' +
      convs.map(function (c, i) {
        var last = c.items[0];
        var text = String(last.text || '').replace(/\s+/g, ' ');
        if (text.length > 90) text = text.slice(0, 90) + '…';
        return '<div class="item" data-conv="' + i + '" style="cursor:pointer">' +
          '<div class="top"><div><span class="who">' + esc(c.title) + '</span> ' +
          '<span class="app">' + esc(c.app) + '</span> ' +
          '<span class="chip">' + c.items.length + ' پیام</span></div>' +
          '<div class="time">' + faDate(last.time) + '</div></div>' +
          '<div class="body" style="color:#4b5563">' + esc(text) + '</div></div>';
      }).join('');
  }

  function renderThread(box, all) {
    var key = msgKey(state.thread);
    var items = all.filter(function (m) { return msgKey(m) === key; })
      .sort(function (a, b) { return (a.time || 0) - (b.time || 0); });
    box.innerHTML = '<div class="item" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">' +
      '<button type="button" id="threadBack" class="ghost">بازگشت به گفتگوها</button>' +
      '<div><span class="who">' + esc(state.thread.title) + '</span> ' +
      '<span class="app">' + esc(state.thread.app) + '</span></div>' +
      '<div class="meta" style="margin:0">' + items.length + ' پیام</div></div>' +
      (items.length ? items.map(function (m) {
        return '<div class="item">' +
          '<div class="top"><div class="time">' + faDate(m.time) + '</div></div>' +
          '<div class="body">' + esc(m.text) + '</div></div>';
      }).join('') : '<div class="empty">پیامی نیست.</div>');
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
      box.innerHTML = '<div class="empty">برای این روز استفاده‌ای ثبت نشده است.</div>';
      return;
    }
    var total = rows.reduce(function (s, r) { return s + r.ms; }, 0);
    var counts = {};
    (state.data.messages || []).forEach(function (m) {
      var k = String(m.pkg || '');
      counts[k] = (counts[k] || 0) + 1;
    });
    function countFor(pkg) {
      if (counts[pkg]) return counts[pkg];
      if (SMS_PKGS.indexOf(pkg) >= 0) return counts['sms'] || 0;
      return 0;
    }
    box.innerHTML = '<div class="meta" style="color:#6b7280;margin-bottom:8px">مجموع: ' + faDuration(total) + ' — روی هر برنامه بزنید تا پیام‌هایش را ببینید.</div>' +
      rows.map(function (r) {
        var p = splitApp(r.app);
        var count = countFor(r.pkg);
        return '<div class="item" data-usage-pkg="' + esc(r.pkg) + '" data-usage-name="' + esc(p.name) + '" style="cursor:pointer"><div class="top" style="align-items:center;margin-bottom:0">' +
          '<div style="display:flex;align-items:center;min-width:0">' + appIconHtml(p) +
          '<span class="who">' + esc(p.name) + '</span></div>' +
          '<span class="time">' + (count ? count + ' پیام — ' : '') + faDuration(r.ms) + '</span></div></div>';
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
    var ld = latestDiag();
    $('diagBox').innerHTML = ld
      ? '<h2 style="margin-top:20px">تشخیص گوشی</h2>' + diagLines(ld.d) +
        '<div class="meta" style="color:#6b7280">آخرین گزارش: ' + faDate(ld.time) + '</div>'
      : '<h2 style="margin-top:20px">تشخیص گوشی</h2>' +
        '<div class="meta" style="color:#6b7280">اطلاعات تشخیصی هنوز نرسیده است.</div>';
  }

  function setTab(name) {
    state.tab = name;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.id === 'tab-' + name); });
  }

  function openAppMessages(pkg, name) {
    state.appFilter = { pkg: pkg, name: name || pkg };
    state.thread = null;
    $('msgSearch').value = '';
    setTab('messages');
    renderMessages();
    window.scrollTo(0, 0);
  }

  // Filter bar at the top of the messages tab, shown only when an app is selected.
  var filterBar = document.createElement('div');
  filterBar.id = 'msgFilter';
  filterBar.className = 'toolbar';
  filterBar.style.display = 'none';
  filterBar.innerHTML = '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;width:100%">' +
    '<span id="msgFilterLabel" style="font-weight:600"></span>' +
    '<button type="button" id="msgFilterClear" class="ghost">نمایش همه پیام‌ها</button></div>';
  $('msgSearch').parentNode.parentNode.insertBefore(filterBar, $('msgSearch').parentNode);

  // Diagnostics box at the bottom of the setup card.
  var diagBox = document.createElement('div');
  diagBox.id = 'diagBox';
  $('devices').parentNode.appendChild(diagBox);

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
    state.appFilter = null;
    localStorage.removeItem('hamrah_token');
    showLogin();
  });

  $('refresh').addEventListener('click', load);
  $('msgSearch').addEventListener('input', renderMessages);
  filterBar.addEventListener('click', function (e) {
    if (!e.target.closest('#msgFilterClear')) return;
    state.appFilter = null;
    state.thread = null;
    renderMessages();
  });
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
  $('usage').addEventListener('click', function (e) {
    var row = e.target.closest('[data-usage-pkg]');
    if (!row) return;
    openAppMessages(row.getAttribute('data-usage-pkg'), row.getAttribute('data-usage-name'));
  });

  $('tabs').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    setTab(btn.dataset.tab);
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
