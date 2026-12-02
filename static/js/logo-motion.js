/* snu ロゴモーション（組み込み版）。元デモ index_v13.html から、動き P2・配置 案3c・日中の緑「深い」だけを残したもの */
(function () {
"use strict";
/* ============ 動き（スクロール → 進行度・振り子の揺れ） ============ */
// 毎フレーム、スクロール量 dy（px）を受け取り、進行度（フレーム）・振り子の角度・元の形へ戻る度合いなどを返す。
// 速さの単位は「フレーム/秒」。元のGIFは20フレーム/秒。
const BASE = {
  VMAX: 50,          // 再生の速さの上限（フレーム/秒）
  V_REF: 1000, X_REF: 50, GAMMA: 1.5,   // スクロールの速さ → 目標の再生速度（1000px/秒で約38f/s、250px/秒で約6f/s）
  RISE: .15,         // 加速の時定数（秒）。D3 きびきび
  TAU_SLOW: 1.6, TAU_FAST: .35,         // 減速の時定数（遅いとき／速いとき）
  STOP_AFTER: .2,    // 最後のスクロールからこの時間（秒）たったら「止まった」とみなす（以後、固定する円は入れ替えない）
  REST_DELAY: .6,    // 止まってから、元の形へ戻り始めるまで（秒）
  RETURN: 2.0,       // 元の形へ戻るのにかける時間（秒）
  UNREST: .4,        // 再びスクロールしたとき、アニメーションへ戻る時間（秒）
  STOP_RETURN: 1.6,  // 動きを止めるスイッチを押したとき、元の形へ戻るのにかける時間（秒）
  STOP_ZETA: .35,    // スイッチで止めたときの揺れの減衰（大きいほど早く収まる）
  // 振り子（プラプラ）：P2と同じ
  ZETA: .14, V_KICK: 1500, V_JIG: 500, JIGGLE: 11, KICK: 65, MAXA: 80,
};
const MODES = {
  P2: { ...BASE, STAGES: false, MAIN_PEND: 1, BOOST: .9, name: "P2 プラプラ標準",
        desc: "ゆっくりでプラプラ、大きいスクロールで大きく振れる。固定する円の入れ替えと、止まると元の形へ戻る動きつき" },
};
// 速さの段階：スクロールの勢い I（0〜1）がこの値以上でその段階になる
const STAGES = [[0, "小さく揺れる"], [.25, "大きく揺れる"], [.5, "1回転"], [.82, "2回転"], [.97, "3回転"]];
const stageOf = I => { let k = 0; STAGES.forEach(([th], i) => { if (I >= th) k = i; }); return k; };
// 振り子の性格：[固有の揺れの速さ（Hz）, 勢いが変わったときに振れる向き, nの山・uの曲線は MAIN_PEND 倍]
const PEND_PARAM = {"s-top": [1.05, 1], "s-bottom": [.85, -1], "n-top": [.7, 1, "main"], "n-leg-l": [1.25, -1],
                    "n-leg-r": [1.15, 1], "u-top-l": [1.3, 1], "u-top-r": [1.2, -1], "u-bottom": [.75, -1, "main"]};
const PARTS = Object.keys(PEND_PARAM);
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
function Motion(mode, phase0 = 0) {
  const P = MODES[mode];
  let phase = phase0, rate = 0, v = 0, inten = 0, idle = 9, wl = 0, time = 0, lastV = 0;
  const pt = PARTS.map(() => 0), pw = PARTS.map(() => 0);
  let acc = 0, paused = false;
  return {
    input(dy) { if (!paused) acc += dy; },
    pause(b) { paused = b; acc = 0; },        // 動きを止めるスイッチ。止めると、今の動きから元の形へ自然に戻る
    get paused() { return paused; },
    step(dt) {
      const dy = acc; acc = 0;
      v += (dy / dt - v) * (1 - Math.exp(-dt / .1));                // なめらかにしたスクロール速度（px/秒）
      // 再生速度：加速はRISE、減速は速さに応じた時定数
      const x = P.X_REF * Math.pow(Math.abs(v) / P.V_REF, P.GAMMA);
      const tgt = Math.sign(v) * P.VMAX * Math.tanh(x / P.VMAX);
      const accel = Math.abs(tgt) > Math.abs(rate) && (rate === 0 || Math.sign(tgt) === Math.sign(rate));
      const tau = accel ? P.RISE : P.TAU_SLOW + (P.TAU_FAST - P.TAU_SLOW) * Math.min(1, Math.abs(rate) / P.VMAX);
      rate += (tgt - rate) * (1 - Math.exp(-dt / tau));
      // 止まったか・元の形へ戻る度合い
      idle = Math.abs(dy) < .5 ? idle + dt : 0;
      wl = (paused || idle > P.REST_DELAY) ? Math.min(1, wl + dt / (paused ? P.STOP_RETURN : P.RETURN)) : Math.max(0, wl - dt / P.UNREST);
      const rest = wl * wl * (3 - 2 * wl);
      rate *= Math.exp(-dt * rest * 3);                              // 戻っている間は、残っている回転も止めていく
      phase += rate * dt;
      // スクロールの勢い I（0〜1）：スクロールの速さから決まる目標と、実際の再生速度の大きいほう
      inten += (Math.abs(tgt) / P.VMAX - inten) * (1 - Math.exp(-dt / .08));
      const level = Math.abs(rate) / P.VMAX, I = Math.max(inten, level);
      // 振り子：勢いが変わった瞬間に振れ（KICK）、スクロール中は小さく揺らされる（JIGGLE）
      time += dt;
      const dS = Math.tanh(v / P.V_KICK) - Math.tanh(lastV / P.V_KICK); lastV = v;
      const jig = paused ? 0 : P.JIGGLE * Math.min(1, Math.abs(v) / P.V_JIG), swing = {};
      const zeta = paused ? Math.max(P.ZETA, P.STOP_ZETA) : P.ZETA;   // 止めたときは揺れを早めに収める
      const n = Math.max(1, Math.ceil(dt * 120));
      PARTS.forEach((id, i) => {
        const [fq, dir, main] = PEND_PARAM[id], om = 2 * Math.PI * fq, gain = main ? P.MAIN_PEND : 1;
        const wob = .6 * Math.sin(time * (2.1 + .37 * i) + i * 1.7) + .4 * Math.sin(time * (3.3 + .23 * i) + i * .9);
        pw[i] += dir * P.KICK * om * dS;
        for (let k = 0; k < n; k++) { pw[i] += (om * om * (jig * wob - pt[i]) - 2 * zeta * om * pw[i]) * dt / n; pt[i] += pw[i] * dt / n; }
        swing[id] = gain * P.MAXA * Math.tanh(pt[i] / P.MAXA);
      });
      return { phase, rate, rest, swing, level, I, dt, scrolling: !paused && idle < P.STOP_AFTER, paused, stages: P.STAGES, boost: P.BOOST || 0 };
    },
  };
}
/* ============ ロゴの描画（動きのデータ・nとuの連動・元の形へ戻す） ============ */
// [開始フレーム, 長さ, 種類(0=揺れ,1=ひと振り,2=回転), 角度, 固定する円('L'/'R')]。1ループ360フレーム
const EV = {"s-top": [[34.0, 81, 2, -360, ""], [144.3, 55, 0, -38.6, ""], [212.4, 71, 1, -50.4, ""], [291.1, 50, 1, 43.4, ""]], "s-bottom": [[1.8, 99, 2, 360, ""], [107.4, 87, 0, -51.1, ""], [197.9, 58, 0, -48.2, ""], [267.8, 71, 1, -35.7, ""]], "n-top": [[38.1, 98, 2, 360, "L"], [168.5, 62, 2, 360, "R"], [239.9, 93, 2, 360, "R"]], "n-leg-l": [[21.8, 66, 0, 43.2, ""], [104.5, 81, 0, -50.5, ""], [218.9, 82, 2, 360, ""]], "n-leg-r": [[44.0, 86, 0, 39.2, ""], [139.6, 87, 2, -360, ""], [254.0, 67, 0, 33.4, ""]], "u-top-l": [[8.6, 93, 0, 33.1, ""], [119.7, 85, 1, 50.7, ""], [232.6, 79, 2, -360, ""]], "u-top-r": [[6.5, 68, 1, -46.5, ""], [101.5, 60, 2, 360, ""], [178.1, 79, 0, 43.9, ""], [291.9, 50, 0, -49.1, ""]], "u-bottom": [[34.2, 78, 1, 33.2, "L"], [139.7, 68, 2, 360, "R"], [223.1, 82, 1, 37.0, "L"]]};
const PIV = {S:[192.17,112.21], NL:[392.22,112.21], NR:[552.52,112.21], UL:[672.64,112.21], UR:[832.94,112.21]};
const N = 360;
const LAYOUT_X = { s: -9, n: 0, u: -10 };   // 文字の配置：案3c（決定）。viewBox単位、マイナスで左へ
const SWITCH_EPS = 25;   // 固定する円を入れ替えてよい角度（元の向きからのずれ、度）。ずれた分はなめらかに補正する
const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2;
const rotPt = (p, c, deg) => { const a = deg*Math.PI/180, s = Math.sin(a), co = Math.cos(a);
  return [c[0] + (p[0]-c[0])*co - (p[1]-c[1])*s, c[1] + (p[0]-c[0])*s + (p[1]-c[1])*co]; };
const rot = (a, c) => `rotate(${a.toFixed(2)} ${c[0].toFixed(2)} ${c[1].toFixed(2)})`;
const followT = (own, E0, E1) => `${rot(own, E1)} translate(${(E1[0]-E0[0]).toFixed(2)} ${(E1[1]-E0[1]).toFixed(2)})`;

function makeLogo(el) {
  const latch = {}, cont = {}, prev = {}, lock = {};
  const side = { n: "R", u: "R" }, off = { n: [0, 0], u: [0, 0] };
  const piv = (g, s) => PIV[(g === "n" ? "N" : "U") + s];
  // 動きのデータから、そのパーツの角度と、主役（nの山・uの曲線）が固定したい円を求める
  function evAngle(id, f, o) {
    let th = 0, want = null;
    EV[id].forEach(([s0, dur, kind, amp, sd], k) => {
      const t = (f - s0) / dur, key = id + ":" + k;
      if (!(t > 0 && t < 1)) { delete latch[key]; return; }
      if (sd) want = sd;
      // 揺れ・ひと振りの大きさ：段階版は勢いIで 0.35倍（小さい揺れ）〜1.6倍（大きい揺れ）
      const g = o.stages ? .35 + 1.25 * Math.min(1, o.I / .5) : 1 + o.boost * o.level;
      if (kind === 0) th += g * amp * Math.sin(2*Math.PI*ease(t));
      else if (kind === 1) th += g * amp * Math.sin(Math.PI*ease(t));
      else {
        // 回転：始まった瞬間の勢いで回転数を決めて固定（0＝回らずに大きく振る、1〜3回転）
        if (!(key in latch)) latch[key] = o.stages ? Math.max(0, stageOf(o.I) - 1) : 1;
        const n = latch[key];
        if (n === 0) th += Math.sign(amp) * (40 + 70 * Math.min(1, o.I / .5)) * Math.sin(Math.PI*ease(t));
        else th += amp * n * ease(t);
      }
    });
    return [th, want];
  }
  // 360°の倍数の飛びを取り除いて、角度を連続にする
  const unwrap = (id, a) => {
    if (!(id in cont)) { cont[id] = prev[id] = a; return a; }
    const d = a - prev[id]; prev[id] = a; return cont[id] += d - 360 * Math.round(d / 360);
  };
  // 元の形へ戻す：戻り始めた瞬間に一番近い「元の向き（360°の倍数）」を決め、そこへ向けて角度を縮める
  const settle = (id, a, rest) => {
    if (rest <= 0) { delete lock[id]; return a; }
    if (!(id in lock)) lock[id] = Math.round(a / 360) * 360;
    return (a - lock[id]) * (1 - rest);
  };
  return function render(f, o, X = LAYOUT_X) {   // X: 文字ごとの横方向のずらし量（viewBox単位）
    const ang = id => settle(id, unwrap(id, evAngle(id, f, o)[0]), o.rest) + (o.swing[id] || 0);
    const TS = `translate(${X.s} 0) `;
    el["s-top"].setAttribute("transform", TS + rot(ang("s-top"), PIV.S));
    el["s-bottom"].setAttribute("transform", TS + rot(ang("s-bottom"), PIV.S));
    for (const [g, main, a, b] of [["n", "n-top", "n-leg-l", "n-leg-r"], ["u", "u-bottom", "u-top-l", "u-top-r"]]) {
      const [raw, want] = evAngle(main, f, o);
      const th = settle(main, unwrap(main, raw), o.rest) + (o.swing[main] || 0);
      // 固定する円の入れ替え：スクロール中で、主役が元の向きの近くにあるときだけ。止まった後は入れ替えない
      if (want && want !== side[g] && o.scrolling && Math.abs(th - 360 * Math.round(th / 360)) < SWITCH_EPS) {
        const Po = piv(g, side[g]), Pn = piv(g, want), d = [Po[0] - Pn[0], Po[1] - Pn[1]], rd = rotPt(d, [0, 0], th);
        off[g][0] += d[0] - rd[0]; off[g][1] += d[1] - rd[1]; side[g] = want;   // 入れ替えで形が飛ばないよう、ずれを足して徐々に戻す
      }
      const k = Math.exp(-o.dt / .3); off[g][0] *= k; off[g][1] *= k;
      const p = piv(g, side[g]), T = `translate(${(off[g][0] + X[g]).toFixed(2)} ${off[g][1].toFixed(2)}) `;
      const [L, R] = g === "n" ? [PIV.NL, PIV.NR] : [PIV.UL, PIV.UR];
      el[main].setAttribute("transform", T + rot(th, p));
      el[a].setAttribute("transform", T + followT(ang(a), L, rotPt(L, p, th)));
      el[b].setAttribute("transform", T + followT(ang(b), R, rotPt(R, p, th)));
    }
    return side;
  };
}
/* ============ 組み込み部分：色・スクロール連動・動きを止めるスイッチ ============ */
const root = document.documentElement;
const svg = document.querySelector(".logo-wrap .logo");
if (svg && !root.classList.contains("is-embedded")) {
const el = {}; ["s-top","s-bottom","n-top","n-leg-l","n-leg-r","u-top-l","u-top-r","u-bottom"].forEach(k => el[k] = document.getElementById(k));
const logo = makeLogo(el);
const MODE = "P2";                       // 動き：P2（決定）
const DARK_BG = [31,35,41];              // ダーク時の色の計算に使う背景色（デモのまま）
const COLOR_HOURS = 24;                  // ページの先頭〜末尾のスクロールで進む時間（時間）

/* ---- 時間帯による色 ---- */
// [時刻, 緑側の見た目の色, 青側の見た目の色]（白背景に載ったときの色）
const KEYS = [
 [0,[130,140,235],[95,170,225]], [4,[150,140,235],[120,150,225]], [6.5,[255,175,110],[255,115,125]],
 [8,[255,215,125],[255,170,120]], [9.5,[190,255,160],[150,238,240]], [10.5,[136,254,160],[136,229,255]],
 [15,[136,254,160],[136,229,255]], [16.5,[255,215,120],[255,150,110]], [18,[255,150,95],[255,100,125]],
 [19.5,[255,120,130],[190,110,200]], [21.5,[150,140,235],[100,150,225]], [24,[130,140,235],[95,170,225]],
];
const lin = c => { c /= 255; return c <= .04045 ? c/12.92 : Math.pow((c+.055)/1.055, 2.4); };
const gam = c => { c = Math.min(Math.max(c, 0), 1); return 255 * (c <= .0031308 ? 12.92*c : 1.055*Math.pow(c, 1/2.4) - .055); };
function toLab([r, g, b]) {
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b), m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b),
        s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
  return [.2104542553*l + .793617785*m - .0040720468*s, 1.9779984951*l - 2.428592205*m + .4505937099*s, .0259040371*l + .7827717662*m - .808675766*s];
}
function fromLab([L, a, b]) {
  const l = Math.pow(L + .3963377774*a + .2158037573*b, 3), m = Math.pow(L - .1055613458*a - .0638541728*b, 3), s = Math.pow(L - .0894841775*a - 1.291485548*b, 3);
  return [gam(4.0767416621*l - 3.3077115913*m + .2309699292*s), gam(-1.2684380046*l + 2.6097574011*m - .3413193965*s), gam(-.0041960863*l - .7034186147*m + 1.707614701*s)];
}
// 日中の緑：「深い」（GREEN_DEPTHS の2番目）＝ 9:30 は [167,241,131]、10:30〜15:00 は [73,225,115]
const G95 = [167,241,131], GDAY = [73,225,115];
const KL = KEYS.map(([t, a, b]) => [t, toLab(t === 9.5 ? G95 : (t === 10.5 || t === 15) ? GDAY : a), toLab(b)]);
function palette(t) {
  t = ((t % 24) + 24) % 24;
  for (let i = 0; i < KL.length - 1; i++) {
    const [t0, a0, b0] = KL[i], [t1, a1, b1] = KL[i+1];
    if (t >= t0 && t <= t1) {
      let u = (t - t0)/(t1 - t0); u = u*u*(3 - 2*u);
      const mix = (x, y) => x.map((v, k) => v + (y[k]-v)*u);
      return [fromLab(mix(a0, a1)), fromLab(mix(b0, b1))];
    }
  }
}
const solve = (appear, bg, A) => appear.map((v, k) => clamp((v - bg[k]*(1-A))/A, 0, 255));
const over  = (stroke, bg, A) => stroke.map((v, k) => bg[k]*(1-A) + v*A);
const css = c => `rgb(${c.map(Math.round).join(",")})`;
const strokeLight = c => css(c);   // ライト：乗算・不透明度1なので、見た目の色＝線の色
const DARK_A = .7;                 // ダーク：不透明度0.7（CSS の --a と合わせる）
function strokeDark(c) {
  const naive = over(solve(c, [255,255,255], .52), DARK_BG, .52);
  const full  = over(solve(c, DARK_BG, .85), DARK_BG, .85);
  const a = toLab(naive), b = toLab(full);
  return css(solve(fromLab(a.map((v, k) => (v + b[k]) / 2)), DARK_BG, DARK_A));
}
const darkMQ = matchMedia("(prefers-color-scheme: dark)");
function updateColor() {
  const dark = darkMQ.matches;
  root.dataset.logoTheme = dark ? "dark" : "light";
  const d = new Date(), base = d.getHours() + d.getMinutes()/60;
  const room = root.scrollHeight - innerHeight;
  const progress = room > 0 ? clamp(scrollY / room, 0, 1) : 0;
  const [g, b] = palette(base + COLOR_HOURS * progress);
  const f = dark ? strokeDark : strokeLight;
  root.style.setProperty("--logo-g", f(g));
  root.style.setProperty("--logo-b", f(b));
}
updateColor(); setInterval(updateColor, 60000);
addEventListener("scroll", updateColor, {passive: true});
addEventListener("resize", updateColor);
if (darkMQ.addEventListener) darkMQ.addEventListener("change", updateColor); else if (darkMQ.addListener) darkMQ.addListener(updateColor);   // 古いSafari対策

/* ---- スクロール連動 ---- */
const reduceOS = matchMedia("(prefers-reduced-motion: reduce)").matches;   // OSの「視差効果を減らす」
// 動きのオン／オフ：保存した選択があればそれ、なければ端末の種類とOSの設定で決める
const loadPref = () => { try { return localStorage.getItem("snu-logo-motion"); } catch (e) { return null; } };
const savePref = v => { try { localStorage.setItem("snu-logo-motion", v); } catch (e) {} };
const phone = matchMedia("(hover: none) and (pointer: coarse)").matches;   // スマホ・タブレット（指で操作する端末）
// スマホでは「視差効果を減らす」がオンでも、最初から動かす（オーナーの指定）。パソコンでは従来どおりオフから。自分で切り替えた選択（保存）はどちらでも優先
let motionOn = loadPref() ? loadPref() === "on" : (phone || !reduceOS);
const motion = Motion(MODE);
let phase = 0, lastY = scrollY, last = performance.now();
// 入力：ふつうはページのスクロール量。ページ自体がスクロールしない表示では、指やホイールの動きで代わりに動かす
let scrollDy = 0, gestureDy = 0, touchY = null;
addEventListener("scroll", () => { scrollDy += scrollY - lastY; lastY = scrollY; }, {passive: true});
addEventListener("touchstart", e => { touchY = e.touches[0].clientY; }, {passive: true});
addEventListener("touchmove", e => { const y = e.touches[0].clientY; if (touchY !== null) gestureDy += touchY - y; touchY = y; }, {passive: true});
addEventListener("touchend", () => { touchY = null; }, {passive: true});
addEventListener("wheel", e => { gestureDy += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY; }, {passive: true});
function flushInput() {
  if (scrollDy !== 0) motion.input(scrollDy);
  else if (gestureDy !== 0) motion.input(gestureDy);
  scrollDy = 0; gestureDy = 0;
}
let settled = false;
function tick(now) {
  const dt = Math.min(now - last, 50) / 1000; last = now;
  if (dt > 0 && !document.hidden) {
    flushInput();
    const r = motion.step(dt); phase = r.phase;
    const fr = ((phase % N) + N) % N;
    const still = r.paused && r.rest >= 1 && Object.values(r.swing).every(a => Math.abs(a) < .05);
    if (!(still && settled)) {   // 止めて元の形に戻りきったら描き直さない
      settled = still;
      logo(fr, r, LAYOUT_X);
    }
  }
  requestAnimationFrame(tick);
}
const STILL = { rest: 0, swing: {}, level: .6, I: .6, dt: 1/60, scrolling: false, stages: true, boost: 0 };
motion.pause(!motionOn);
logo(0, STILL, LAYOUT_X);
requestAnimationFrame(tick);

/* ---- 動きを止めるスイッチ（ヘッダー左上の #logo-motion-switch） ---- */
const sw = document.getElementById("logo-motion-switch");
if (sw) {
  const en = (root.lang || "").slice(0, 2) === "en";
  const paintSwitch = () => {
    sw.setAttribute("aria-pressed", motionOn);
    sw.querySelector(".ico").textContent = motionOn ? "\u{1F918}" : "\u270B";   // 動いている＝ロックサイン／止まっている＝手のひら
    const label = en ? (motionOn ? "Logo motion: on (tap to stop)" : "Logo motion: off (tap to start)")
                     : (motionOn ? "ロゴの動き：オン（押すと止まります）" : "ロゴの動き：オフ（押すと動きます）");
    sw.setAttribute("aria-label", label); sw.title = label;
  };
  sw.addEventListener("click", () => { motionOn = !motionOn; motion.pause(!motionOn); savePref(motionOn ? "on" : "off"); paintSwitch(); });
  paintSwitch();
}
}
})();
