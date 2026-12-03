// 一覧ページのウィンドウ表示（試作）
// - 一覧のカードを押すと、一覧の上にそのページをウィンドウで開く（複数可）
// - 右上の _ でしまう（画面下にサムネ）、□ で通常のページ表示、× で閉じる
// - ウィンドウの外を押す・ロゴを押すと、開いているウィンドウをすべてしまう
// - タイトルバーで移動、ダブルクリック（スマホはダブルタップ）でそのページへ移動、上下左右の辺・四隅でサイズ変更、Esc で一番手前を閉じる
// - ウィンドウはヘッダーの下だけに出る。マウスのあるウィンドウの中身がスクロールする
// - Ctrl/⌘ やホイールクリックで開いたときは、これまでどおり普通に移動・新しいタブ
// - 開いているウィンドウは sessionStorage に保存。ページへ移動して一覧に戻ったときは、すべてしまった状態（画面下のストック）で戻る
(function () {
  if (window.self !== window.top) return;   // ウィンドウの中（iframe）では動かさない

  const grid = document.querySelector('.grid');
  if (!grid) return;

  const en = (document.documentElement.lang || '').startsWith('en');
  const T = en
    ? { min: 'Minimize', max: 'Open as page', close: 'Close', restore: 'Open' }
    : { min: 'しまう', max: 'ページとして開く', close: '閉じる', restore: '開く' };
  const ICON = {
    min:   '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 6h9"/></svg>',
    max:   '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" rx="1"/></svg>',
    close: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>'
  };
  const KEY = 'snu-windows-'+ (document.documentElement.lang || 'ja');

  const layer = document.createElement('div');
  layer.className = 'pw-layer';
  const dock = document.createElement('div');
  dock.className = 'pw-dock';
  document.body.append(layer, dock);

  // ウィンドウはヘッダーの下だけに出す（ヘッダーは常に見える）
  const header = document.querySelector('.book-header');
  function fitLayer() {
    const b = header ? header.getBoundingClientRect().bottom : 0;
    layer.style.top = Math.max(0, Math.round(b)) + 'px';
  }
  fitLayer();
  window.addEventListener('resize', fitLayer);

  const wins = [];            // { url, title, thumb, color, el, frame, dockEl, min }
  let z = 10;
  let opened = 0;

  // ---------- 保存・復元 ----------
  function save() {
    const data = wins.map(w => {
      // しまっている間は display:none で大きさが 0 になるので、しまう直前に控えた大きさを使う
      const r = w.max ? w.prev : (w.min && w.rect) ? w.rect : { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
      return {
        url: w.url, title: w.title, thumb: w.thumb, color: w.color, min: w.min, max: w.max,
        x: r.x, y: r.y, w: r.w, h: r.h,
        z: parseInt(w.el.style.zIndex, 10) || 0
      };
    });
    try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
  }
  function restoreAll() {
    let data = [];
    try { data = JSON.parse(sessionStorage.getItem(KEY) || '[]') || []; } catch (e) {}
    data.sort((a, b) => a.z - b.z).forEach(d => {
      // 過去に 0 で保存された大きさ（小さすぎる値）は使わず、標準の大きさにする
      const ok = d.w >= 280 && d.h >= 200;
      const w = open(d.url, d, ok ? { x: d.x, y: d.y, w: d.w, h: d.h } : null);
      if (!w) return;   // このサイト以外の URL は復元しない
      if (d.max) toggleMax(w);
      minimize(w);   // 一覧に戻ったときは、開いていたウィンドウをすべてしまった状態にする
    });
  }

  // ---------- カードの情報 ----------
  function infoFromCard(a) {
    const bg = a.querySelector('.card-bg');
    const m = bg && (bg.style.backgroundImage || '').match(/url\(["']?(.*?)["']?\)/);
    return {
      title: (a.querySelector('.title') || {}).textContent?.trim() || a.href,
      thumb: m ? m[1] : '',
      color: a.style.getPropertyValue('--card-color').trim()
    };
  }
  function cardFor(url) {
    const path = new URL(url, location.href).pathname;
    return [...grid.querySelectorAll('a.grid-item')].find(a => a.pathname === path);
  }

  // ---------- ウィンドウ ----------
  function focus(w) {
    w.el.style.zIndex = ++z;
    wins.forEach(o => o.el.classList.toggle('is-front', o === w));
  }

  function defaultRect() {
    const vw = layer.clientWidth || window.innerWidth, vh = layer.clientHeight || window.innerHeight;
    const width = Math.max(320, Math.min(960, vw - 80)), height = Math.max(240, Math.min(vh - 100, 900));
    const step = (opened++ % 8) * 28;
    return { x: Math.max(16, (vw - width) / 2 - 80 + step), y: 20 + step, w: width, h: height };
  }

  // S8: このサイトの中のページだけを開く（sessionStorage からの復元も含む）。
  // 外のサイトや javascript: などは開かない。問題なければ絶対 URL、だめなら null
  function sameOrigin(url) {
    try {
      const u = new URL(url, location.href);
      return (u.origin === location.origin && /^https?:$/.test(u.protocol)) ? u.href : null;
    } catch (e) { return null; }
  }

  function open(url, info, rect) {
    url = sameOrigin(url);
    if (!url) return null;
    info = {
      title: String(info.title || ''),
      thumb: (info.thumb && sameOrigin(info.thumb)) || '',
      color: /^#[0-9a-f]{3,8}$|^rgba?\([\d\s.,%]+\)$/i.test(info.color || '') ? info.color : ''
    };
    const exist = wins.find(o => o.url === url);
    if (exist) { unminimize(exist); return exist; }

    rect = rect || defaultRect();
    const el = document.createElement('div');
    el.className = 'pw-win';
    el.innerHTML =
      '<div class="pw-bar">' +
        '<span class="pw-title"></span>' +
        '<div class="pw-btns">' +
          '<button type="button" class="pw-min" title="' + T.min + '" aria-label="' + T.min + '">' + ICON.min + '</button>' +
          '<button type="button" class="pw-max" title="' + T.max + '" aria-label="' + T.max + '">' + ICON.max + '</button>' +
          '<button type="button" class="pw-close" title="' + T.close + '" aria-label="' + T.close + '">' + ICON.close + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="pw-body"><iframe class="pw-frame" loading="eager"></iframe></div>' +
      ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map(d => '<div class="pw-rz pw-rz-' + d + '" data-dir="' + d + '" aria-hidden="true"></div>').join('');
    Object.assign(el.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' });
    if (info.color) el.style.setProperty('--pw-accent', info.color);
    el.querySelector('.pw-title').textContent = info.title;

    const frame = el.querySelector('iframe');
    frame.title = info.title;
    frame.src = url;

    const w = { url, title: info.title, thumb: info.thumb, color: info.color, el, frame, dockEl: null, min: false, max: false, prev: null };
    wins.push(w);
    layer.appendChild(el);
    focus(w);

    el.addEventListener('pointerdown', () => focus(w));
    el.addEventListener('pointerenter', () => lockPage(w));
    el.addEventListener('pointerleave', () => unlockIf(w));
    el.querySelector('.pw-min').addEventListener('click', () => minimize(w));
    el.querySelector('.pw-max').addEventListener('click', () => { save(); location.href = url; });
    el.querySelector('.pw-close').addEventListener('click', () => close(w));
    const goPage = () => { save(); location.href = w.url; };
    const bar = el.querySelector('.pw-bar');
    bar.addEventListener('dblclick', e => { if (!e.target.closest('button')) goPage(); });
    // スマホ（タッチ）：ダブルタップ。ブラウザによっては dblclick が来ないので、自分で判定する
    let lastTap = null;
    bar.addEventListener('pointerup', e => {
      if (e.pointerType === 'mouse' || e.target.closest('button')) return;
      const t = { time: e.timeStamp, x: e.clientX, y: e.clientY };
      if (lastTap && t.time - lastTap.time < 450 && Math.hypot(t.x - lastTap.x, t.y - lastTap.y) < 30) { lastTap = null; goPage(); }
      else lastTap = t;
    });
    drag(w, el.querySelector('.pw-bar'), 'move');
    el.querySelectorAll('.pw-rz').forEach(h => drag(w, h, h.dataset.dir));
    frame.addEventListener('load', () => wireFrame(w));

    save();
    return w;
  }

  // 最大化（ヘッダーの下いっぱいに広げる）⇔ 元の大きさ
  function toggleMax(w) {
    if (!w.max) {
      w.prev = { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
      w.max = true;
    } else {
      w.max = false;
      Object.assign(w.el.style, { left: w.prev.x + 'px', top: w.prev.y + 'px', width: w.prev.w + 'px', height: w.prev.h + 'px' });
    }
    w.el.classList.toggle('is-max', w.max);
    focus(w);
    save();
  }

  function close(w) {
    unlockIf(w);
    w.el.remove();
    if (w.dockEl) w.dockEl.remove();
    syncDock();
    wins.splice(wins.indexOf(w), 1);
    const front = topWindow();
    if (front) focus(front);
    save();
  }

  function minimize(w) {
    if (w.min) return;
    unlockIf(w);
    if (!w.max) w.rect = { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
    w.min = true;
    w.el.classList.add('is-min');
    const b = document.createElement('div');
    b.className = 'pw-dock-item';
    b.title = w.title;
    b.innerHTML =
      '<button type="button" class="pw-dock-open" aria-label="' + T.restore + ': "><span class="pw-dock-thumb"></span><span class="pw-dock-title"></span></button>' +
      '<button type="button" class="pw-dock-close" title="' + T.close + '" aria-label="' + T.close + '">' + ICON.close + '</button>';
    b.querySelector('.pw-dock-open').setAttribute('aria-label', T.restore + ': ' + w.title);
    b.querySelector('.pw-dock-title').textContent = w.title;
    const th = b.querySelector('.pw-dock-thumb');
    if (w.thumb) th.style.backgroundImage = 'url("' + w.thumb + '")';
    else if (w.color) th.style.backgroundColor = w.color;
    b.querySelector('.pw-dock-open').addEventListener('click', () => unminimize(w));
    b.querySelector('.pw-dock-close').addEventListener('click', () => close(w));
    dock.appendChild(b);
    w.dockEl = b;
    syncDock();
    const front = topWindow();
    if (front) focus(front);
    save();
  }

  function unminimize(w) {
    if (w.min) {
      w.min = false;
      w.el.classList.remove('is-min');
      if (w.dockEl) { w.dockEl.remove(); w.dockEl = null; }
      syncDock();
    }
    focus(w);
    save();
  }

  // 画面下のストックが空かどうかを body の印に反映（スマホでウィンドウの下端をストック分あける）
  function syncDock() {
    document.body.classList.toggle('has-pw-dock', dock.children.length > 0);
  }

  function minimizeAll() {
    wins.filter(o => !o.min).forEach(minimize);
  }

  function topWindow() {
    return wins.filter(o => !o.min).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
  }

  // ---------- 移動・サイズ変更 ----------
  function drag(w, handle, mode) {
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      if (window.innerWidth < 640 || w.max) return;    // スマホ・最大化中は動かさない
      e.preventDefault();
      focus(w);
      const sx = e.clientX, sy = e.clientY;
      const r = { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
      layer.classList.add('is-dragging');               // iframe がマウスを奪わないように
      handle.setPointerCapture(e.pointerId);
      const move = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (mode === 'move') {
          const x = Math.min(layer.clientWidth - 80, Math.max(80 - r.w, r.x + dx));
          const y = Math.min(layer.clientHeight - 40, Math.max(0, r.y + dy));
          w.el.style.left = x + 'px'; w.el.style.top = y + 'px';
        } else {
          const MINW = 280, MINH = 200;
          let x = r.x, y = r.y, wd = r.w, ht = r.h;
          if (mode.includes('e')) wd = Math.max(MINW, r.w + dx);
          if (mode.includes('w')) { wd = Math.max(MINW, r.w - dx); x = r.x + r.w - wd; }
          if (mode.includes('s')) ht = Math.max(MINH, r.h + dy);
          if (mode.includes('n')) {
            ht = Math.max(MINH, r.h - dy); y = r.y + r.h - ht;
            if (y < 0) { y = 0; ht = r.y + r.h; }
          }
          Object.assign(w.el.style, { left: x + 'px', top: y + 'px', width: wd + 'px', height: ht + 'px' });
        }
      };
      const up = () => {
        layer.classList.remove('is-dragging');
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        save();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
  }

  // ---------- ウィンドウの中のページ ----------
  function wireFrame(w) {
    let doc;
    try { doc = w.frame.contentDocument; } catch (e) { return; }
    if (!doc) return;

    // 中で別ページへ移動した場合はタイトルと URL を追従
    try {
      const href = w.frame.contentWindow.location.href;
      if (href && href !== 'about:blank' && href !== w.url) {
        w.url = href;
        const c = cardFor(href);
        const info = c ? infoFromCard(c) : { title: doc.title, thumb: '', color: '' };
        w.title = info.title; w.thumb = info.thumb; w.color = info.color;
        w.el.querySelector('.pw-title').textContent = w.title;
        save();
      }
    } catch (e) {}

    doc.addEventListener('pointerdown', () => focus(w));
    // 中のページの上で回したホイール（上の「スクロール」を参照）
    doc.addEventListener('wheel', e => {
      if (e.ctrlKey) return;
      e.preventDefault();
      scrollFrame(w, e.clientX, e.clientY, e);
    }, { passive: false });
    doc.addEventListener('keydown', onKey);

    doc.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      const u = new URL(a.getAttribute('href'), doc.baseURI);
      if (u.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener'; return; }
      if (u.pathname === w.frame.contentWindow.location.pathname && u.hash) return;   // ページ内リンク
      e.preventDefault();
      if (a.classList.contains('tag-item') || /^\/(en\/)?$/.test(u.pathname)) {
        // タグ・トップへのリンク → 一覧側で絞り込み（sessionStorage は共有されている）
        location.href = u.href;
        return;
      }
      if (/\.(jpe?g|png|gif|webp|svg|pdf)$/i.test(u.pathname)) { window.open(u.href, '_blank', 'noopener'); return; }
      const c = cardFor(u.href);
      open(u.href, c ? infoFromCard(c) : { title: a.textContent.trim() || u.pathname, thumb: '', color: '' });
    });
  }

  // ---------- スクロール ----------
  // マウスのあるウィンドウの中身をスクロールする。
  // Chrome ではウィンドウを動かしたり大きさを変えたりした後、中のページでホイールを回しても
  // 中身が動かず後ろの一覧がスクロールすることがある。そのため、ブラウザ任せにせず自分で動かす。
  // x, y はそのウィンドウのページ内での位置（タイトルバー上なら null）
  function scrollFrame(w, x, y, e) {
    const doc = w.frame.contentDocument, win = w.frame.contentWindow;
    if (!doc || !win) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? w.frame.clientHeight : 1;
    let dx = e.deltaX * k, dy = e.deltaY * k;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }   // Shift＋ホイールは横
    // マウスホイールの1目盛り（大きく動く）はなめらかに、トラックパッド（細かく動く）はそのまま
    const how = (Math.abs(dx) >= 50 || Math.abs(dy) >= 50) ? 'smooth' : 'instant';
    // マウスの下にある、スクロールできる要素を探す（なければページ全体）
    let t = x == null ? null : doc.elementFromPoint(x, y);
    while (t && t !== doc.body && t !== doc.documentElement) {
      const cs = win.getComputedStyle(t);
      const can = (dy && /(auto|scroll)/.test(cs.overflowY) && t.scrollHeight > t.clientHeight) ||
                  (dx && /(auto|scroll)/.test(cs.overflowX) && t.scrollWidth > t.clientWidth);
      if (can) { t.scrollBy({ left: dx, top: dy, behavior: how }); return; }
      t = t.parentElement;
    }
    win.scrollBy({ left: dx, top: dy, behavior: how });
  }
  // マウスがウィンドウの上にある間は、後ろの一覧をスクロールさせない
  // （上の不具合のとき、ブラウザが中身と一緒に一覧まで動かしてしまうのを防ぐ）
  let hovered = null;
  function lockPage(w) {
    hovered = w;
    document.documentElement.classList.toggle('pw-lock', !!w);
  }
  function unlockIf(w) { if (hovered === w) lockPage(null); }

  // タイトルバー・サイズ変更の角の上（一覧側に来るホイール）
  window.addEventListener('wheel', e => {
    if (e.ctrlKey) return;   // ページの拡大縮小はそのまま
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const el = hit && hit.closest('.pw-win');
    const w = el && wins.find(o => o.el === el);
    if (!w) return;
    e.preventDefault();
    const fr = w.frame.getBoundingClientRect();
    const inside = e.clientY >= fr.top && e.clientY < fr.bottom;
    scrollFrame(w, inside ? e.clientX - fr.left : null, inside ? e.clientY - fr.top : null, e);
  }, { passive: false });

  // ---------- 操作 ----------
  grid.addEventListener('click', e => {
    const a = e.target.closest('a.grid-item');
    if (!a) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (!sameOrigin(a.href)) return;   // 外のサイトへのカードは普通のリンクとして開く
    e.preventDefault();
    open(a.href, infoFromCard(a));
  });

  function onKey(e) {
    if (e.key !== 'Escape') return;
    const front = topWindow();
    if (front) { e.preventDefault(); close(front); }
  }
  document.addEventListener('keydown', onKey);

  // ウィンドウの外（一覧の余白・操作パネルなど）を押したら、開いているウィンドウをすべてしまう
  // カードを押したとき（新しく開く）・ストック・ヘッダーのロゴ／言語ボタンは除く
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (e.clientX >= document.documentElement.clientWidth) return;   // ページのスクロールバー
    if (e.target.closest('.pw-win, .pw-dock, a.grid-item, .brand-container, .lang-group')) return;
    minimizeAll();
  });

  // 一覧ページでロゴを押したら、再読み込みせずにウィンドウをしまって一覧を見せる
  const brand = document.querySelector('.brand-container');
  if (brand) brand.addEventListener('click', e => {
    if (!wins.some(o => !o.min)) return;   // ウィンドウが出ていなければ通常どおり
    e.preventDefault();
    minimizeAll();
  });

  window.addEventListener('pagehide', save);
  restoreAll();
  // 戻るボタンでブラウザのキャッシュから復元された場合も同様にしまう
  window.addEventListener('pageshow', e => { if (e.persisted) minimizeAll(); });
})();
