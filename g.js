/* Спільна основа ігор «Безлічі»: Telegram Mini App, екран, полотно, рекорди, вікна, мережа. */
window.G = (() => {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg) {
    tg.ready(); tg.expand();
    try { tg.disableVerticalSwipes(); } catch (e) {}   // свайп по грі не закриває застосунок
    try { tg.setHeaderColor('#0d0a24'); tg.setBackgroundColor('#0d0a24'); } catch (e) {}
  }
  const q = new URLSearchParams(location.search);
  const user = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  const G = {
    tg, q,
    name: (user && user.first_name) || q.get('name') || 'Ти',
    W: 1, H: 1, scale: 1, dpr: Math.max(1, window.devicePixelRatio || 1),
  };
  let key = 'game', els = {};

  G.haptic = (k) => { try { tg.HapticFeedback.impactOccurred(k || 'light'); } catch (e) {} };
  G.notify = (k) => { try { tg.HapticFeedback.notificationOccurred(k); } catch (e) {} };
  G.exit = () => { try { G.onExit && G.onExit(); } catch (e) {} if (tg) tg.close(); else history.back(); };
  if (tg && tg.BackButton) { tg.BackButton.show(); tg.BackButton.onClick(G.exit); }

  // ---------- екран ----------
  G.setup = (o) => {
    key = o.key; G.W = o.W; G.H = o.H;
    document.title = o.title + ' · Безліч';
    document.body.insertAdjacentHTML('beforeend', `
      <div id="app">
        <div id="top"><span class="t" id="gt"></span><span class="s" id="gs"><b>0</b></span><span class="b" id="gb"></span></div>
        <div id="stage"><canvas id="cv"></canvas></div>
      </div>
      <div id="ov" class="off"></div>`);
    els = { t: document.getElementById('gt'), s: document.getElementById('gs'), b: document.getElementById('gb'),
            cv: document.getElementById('cv'), ov: document.getElementById('ov'), stage: document.getElementById('stage') };
    els.t.textContent = o.title;
    G.cv = els.cv; G.ctx = els.cv.getContext('2d');
    G.showBest();
    addEventListener('resize', fit); fit();
    // Telegram розгортає вікно не одразу — підганяємо ще раз, коли висота стабілізується
    if (tg && tg.onEvent) tg.onEvent('viewportChanged', fit);
    setTimeout(fit, 300); setTimeout(fit, 1200);
    return G.ctx;
  };
  // Видима висота: у Telegram — стабільна висота вікна застосунку, інакше — вікно браузера
  G.viewH = () => Math.min(window.innerHeight, (tg && tg.viewportStableHeight) || window.innerHeight);
  G.viewW = () => window.innerWidth;
  // змінити розмір поля (напр. змійка підлаштовує кількість клітинок під екран)
  G.resize = (w, h) => { G.W = w; G.H = h; fit(); };
  function fit() {
    document.getElementById('app').style.height = G.viewH() + 'px';
    document.getElementById('app').style.bottom = 'auto';
    const r = els.stage.getBoundingClientRect();
    G.scale = Math.max(1, Math.min((r.width - 20) / G.W, (r.height - 10) / G.H));
    els.cv.style.width = G.W * G.scale + 'px'; els.cv.style.height = G.H * G.scale + 'px';
    els.cv.width = Math.round(G.W * G.scale * G.dpr); els.cv.height = Math.round(G.H * G.scale * G.dpr);
  }
  // на початку кадру: малюємо в «ігрових» одиницях
  G.begin = () => { const k = G.scale * G.dpr; G.ctx.setTransform(k, 0, 0, k, 0, 0); G.ctx.clearRect(0, 0, G.W, G.H); };
  G.px = (n) => n * G.dpr;   // пікселі для shadowBlur
  G.grad = (x0, y0, x1, y1, c0 = '#ff9a3d', c1 = '#ff3d8b') => {
    const g = G.ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); return g;
  };
  G.rrect = (x, y, w, h, r) => {
    const c = G.ctx; c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  };
  G.text = (s, x, y, size, color = '#fff', align = 'center', weight = 800) => {
    const c = G.ctx; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
    c.font = `${weight} ${size}px -apple-system, "Avenir Next", "Segoe UI", Roboto, sans-serif`; c.fillText(s, x, y);
  };

  // ---------- рахунок і рекорд (зберігається на телефоні) ----------
  G.score = (v, opp) => {
    els.s.innerHTML = opp === undefined ? `<b>${v}</b>` : `${opp} : <b>${v}</b>`;
  };
  G.getBest = () => { try { return +localStorage.getItem('bzl-best-' + key) || 0; } catch (e) { return 0; } };
  G.showBest = (txt) => { els.b.textContent = txt !== undefined ? txt : (G.getBest() ? '🏆 ' + G.getBest() : ''); };
  G.saveBest = (v) => {
    const old = G.getBest();
    if (v > old) { try { localStorage.setItem('bzl-best-' + key, v); } catch (e) {} G.showBest(); return true; }
    return false;
  };

  // ---------- вікно поверх гри ----------
  G.show = (o) => {
    els.ov.innerHTML = (o.spin ? '<div class="spin"></div>' : '') + (o.icon ? `<div class="big">${o.icon}</div>` : '') +
      (o.title ? `<h1>${o.title}</h1>` : '') + (o.text ? `<p>${o.text}</p>` : '') + '<div class="btns"></div>';
    const box = els.ov.querySelector('.btns');
    const list = (o.buttons || []).slice();
    if (o.exit !== false) list.push({ label: 'Вийти', ghost: true, fn: G.exit });
    for (const b of list) {
      const el = document.createElement('button');
      el.textContent = b.label; if (b.ghost) el.className = 'ghost';
      el.addEventListener('click', (e) => { e.stopPropagation(); b.fn(); });
      box.appendChild(el);
    }
    els.ov.classList.remove('off');
  };
  G.hide = () => els.ov.classList.add('off');
  G.shown = () => !els.ov.classList.contains('off');

  // ---------- керування ----------
  G.toGame = (e) => {
    const r = els.cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * G.W, y: (e.clientY - r.top) / r.height * G.H };
  };
  // pointer(fn): fn(тип 'down'|'move'|'up', x, y) — у координатах гри; дотик будь-де на екрані теж рахується
  G.pointer = (fn) => {
    let down = false;
    const h = (type) => (e) => {
      if (G.shown() || (e.target.closest && e.target.closest('button'))) return;
      if (type === 'down') down = true;
      if (type === 'move' && !down && e.pointerType !== 'mouse') return;
      if (type === 'up') down = false;
      const p = G.toGame(e); fn(type, p.x, p.y, e);
      if (e.cancelable) e.preventDefault();
    };
    document.body.style.touchAction = 'none';
    addEventListener('pointerdown', h('down')); addEventListener('pointermove', h('move'));
    addEventListener('pointerup', h('up')); addEventListener('pointercancel', h('up'));
  };
  // swipe(fn): fn('up'|'down'|'left'|'right' | 'tap')
  G.swipe = (fn) => {
    let sx = 0, sy = 0, done = true;
    G.pointer((type, x, y, e) => {
      if (type === 'down') { sx = e.clientX; sy = e.clientY; done = false; }
      else if (!done) {
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) > 22) {
          done = true; fn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
        } else if (type === 'up') { done = true; fn('tap'); }
      }
    });
  };
  G.keys = {};
  addEventListener('keydown', (e) => { G.keys[e.key] = true; G.onKey && G.onKey(e.key); });
  addEventListener('keyup', (e) => { G.keys[e.key] = false; });

  // ---------- ігровий цикл ----------
  G.loop = (fn) => {
    let last = performance.now();
    const f = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; fn(dt, now); requestAnimationFrame(f); };
    requestAnimationFrame(f);
  };
  G.rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- мережа: пряме з'єднання двох телефонів (WebRTC через PeerJS) ----------
  // G.net({game, onOpen, onData, onLost, onStatus}) → { send(obj) }; роль і кімната — з адреси (?role=host|guest&room=…)
  G.net = (o) => {
    const room = (q.get('room') || '').replace(/[^a-zA-Z0-9]/g, '');
    const role = q.get('role');
    const hostId = `bzl-${o.game}-${room}-h`;
    let peer = null, conn = null, ok = false, lastRecv = 0;
    const api = { send: (m) => { if (conn && conn.open) try { conn.send(m); } catch (e) {} }, get ok() { return ok; } };
    const status = (a, b, spin) => o.onStatus && o.onStatus(a, b, spin);
    G.onExit = () => { try { peer && peer.destroy(); } catch (e) {} };

    function attach(c) {
      if (conn && conn !== c) try { conn.close(); } catch (e) {}
      conn = c;
      c.on('open', () => { ok = true; lastRecv = performance.now(); api.send({ t: 'hi', name: G.name }); o.onOpen && o.onOpen(); });
      c.on('data', (m) => { lastRecv = performance.now(); if (m && m.t === 'ping') return; o.onData && o.onData(m); });
      c.on('close', () => { if (conn === c) lost(); });
      c.on('error', () => {});
    }
    function lost() {
      if (!ok) return;
      ok = false; o.onLost && o.onLost();
      if (role === 'guest') setTimeout(connectGuest, 2000);
    }
    function connectGuest() {
      if (ok || !peer || peer.destroyed) return;
      if (peer.disconnected) try { peer.reconnect(); } catch (e) {}
      attach(peer.connect(hostId, { serialization: 'json' }));
    }
    function start() {
      if (!window.Peer) { status('Не вдалося завантажити гру', 'Перевір інтернет і відкрий ще раз.'); return; }
      if (!room) { status('Немає кімнати', 'Відкрий гру з бота ще раз.'); return; }
      status("З'єднуємося…", role === 'host' ? 'Чекаємо на суперника' : 'Шукаємо гру суперника', true);
      if (role === 'host') {
        peer = new Peer(hostId);
        peer.on('connection', attach);
        peer.on('open', () => { if (!ok) status('Чекаємо на суперника…', 'Щойно він відкриє гру — почнемо', true); });
        peer.on('error', (e) => {
          if (e.type === 'unavailable-id') setTimeout(() => { try { peer.destroy(); } catch (x) {} start(); }, 3000);
          else if (e.type === 'network' || e.type === 'server-error') status("Немає зв'язку із сервером гри", 'Перевір інтернет.');
        });
        peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
      } else {
        peer = new Peer();
        peer.on('open', connectGuest);
        peer.on('error', (e) => {
          if (e.type === 'peer-unavailable') { status('Чекаємо на суперника…', 'Він ще не відкрив гру', true); setTimeout(connectGuest, 2000); }
        });
      }
      setTimeout(() => {
        if (!ok && conn) status("Не виходить з'єднатися 😕",
          "Перевір, що суперник відкрив гру. Якщо так — деякі мобільні мережі блокують гру напряму: спробуйте обидва під'єднатися до Wi-Fi.", true);
      }, 20000);
    }
    // перевірка, що суперник на зв'язку (для покрокових ігор)
    setInterval(() => { if (ok) { api.send({ t: 'ping' }); if (performance.now() - lastRecv > 9000) lost(); } }, 2000);
    start();
    return api;
  };

  return G;
})();
