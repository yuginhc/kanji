/* かんじ れんしゅう — 小学校の漢字学習アプリ
 * データ: 学年別漢字配当表(2020年度〜, 1026字) / 常用漢字表の音訓 / 筆順: KanjiVG (CC BY-SA 3.0)
 */
'use strict';

const D = window.KANJI_DATA;
const INFO = D.info;
const GRADES = {};
for (const g in D.grades) GRADES[g] = [...D.grades[g]];
const ALL = Object.keys(INFO);
const NS = 'http://www.w3.org/2000/svg';

/* ============ 保存データ ============ */
const STORE_KEY = 'kanji-app-v1';
const DEFAULT_SETTINGS = { sound: true, voice: true, strict: 'normal', qn: 10, tn: 5, numbers: true, goal: 20 };
let S = loadState();
function loadState() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { s = {}; }
  return {
    grade: s.grade || 2,
    range: s.range || { type: 'all' },
    custom: s.custom || {},
    rec: s.rec || {},
    stars: s.stars || 0,
    days: s.days || {},
    history: s.history || [],
    settings: Object.assign({}, DEFAULT_SETTINGS, s.settings || {}),
    race: s.race || null,
    gday: s.gday || null,
  };
}
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* private mode etc. */ } }

/* ============ 小さな道具 ============ */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.random() * a.length | 0];
const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const isKanji = c => /[㐀-鿿々]/.test(c);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ============ 音 ============ */
let actx = null;
function tone(freq, start, dur, type = 'sine', vol = .18) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, actx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + start + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(actx.currentTime + start); o.stop(actx.currentTime + start + dur + .05);
}
function sfx(kind) {
  if (!S.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    if (kind === 'ok') { tone(988, 0, .15); tone(1319, .13, .35); }
    else if (kind === 'ng') { tone(180, 0, .35, 'square', .08); }
    else if (kind === 'crash') { tone(140, 0, .3, 'sawtooth', .12); tone(70, .06, .4, 'square', .1); }
    else if (kind === 'stroke') { tone(1500, 0, .06, 'sine', .05); }
    else if (kind === 'fanfare') { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .12, .3, 'triangle', .14)); }
  } catch (e) { /* audio not available */ }
}
let jaVoice = null;
function initVoice() {
  if (!('speechSynthesis' in window)) return;
  const pickV = () => {
    const vs = speechSynthesis.getVoices();
    jaVoice = vs.find(v => /ja[-_]JP/i.test(v.lang) && /Kyoko|O-ren|Otoya|Hattori|Google/i.test(v.name)) || vs.find(v => /^ja/i.test(v.lang)) || null;
  };
  pickV();
  speechSynthesis.onvoiceschanged = pickV;
}
function speak(text) {
  if (!S.settings.voice || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP'; if (jaVoice) u.voice = jaVoice; u.rate = .85;
    speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}

/* ============ 筆順データ（学年ごとに読み込み） ============ */
const loadedG = {};
function loadGrade(g) {
  if (!loadedG[g]) {
    loadedG[g] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = `js/strokes/g${g}.js`;
      s.onload = res;
      s.onerror = () => { delete loadedG[g]; rej(new Error('stroke data')); };
      document.head.appendChild(s);
    });
  }
  return loadedG[g];
}
function needStrokes(ks) {
  const gs = new Set(ks.map(k => INFO[k].g));
  return Promise.all([...gs].map(loadGrade)).catch(() => { toast('データが よみこめませんでした。インターネットを たしかめてね'); throw new Error('load'); });
}
const KS = k => (window.KSTROKES || {})[k];

/* 線をそろった点列にする */
const NPTS = 32;
let measureSvg = null;
const sampCache = {};
function strokeSamples(k) {
  if (sampCache[k]) return sampCache[k];
  if (!measureSvg) {
    measureSvg = document.createElementNS(NS, 'svg');
    measureSvg.setAttribute('width', '0'); measureSvg.setAttribute('height', '0');
    measureSvg.style.cssText = 'position:absolute;left:-9999px;top:0';
    document.body.appendChild(measureSvg);
  }
  const res = KS(k).map(d => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d); measureSvg.appendChild(p);
    const L = p.getTotalLength(), pts = [];
    for (let i = 0; i < NPTS; i++) { const q = p.getPointAtLength(L * i / (NPTS - 1)); pts.push({ x: q.x, y: q.y }); }
    measureSvg.removeChild(p);
    return { pts, L };
  });
  return (sampCache[k] = res);
}
function polyLen(p) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return L; }
function resample(src, n) {
  const pts = src.map(q => ({ x: q.x, y: q.y }));
  const L = polyLen(pts);
  if (L === 0) return Array.from({ length: n }, () => ({ x: pts[0].x, y: pts[0].y }));
  const step = L / (n - 1), out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (d > 0 && acc + d >= step) {
      const t = (step - acc) / d;
      const q = { x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x), y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y) };
      out.push(q); pts.splice(i, 0, q); acc = 0;
    } else acc += d;
  }
  while (out.length < n) out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
  return out.slice(0, n);
}
function meanDist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y); return s / a.length; }
function inkPath(pts) {
  if (pts.length === 1) return `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}l.1 .1`;
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
    d += `Q${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const l = pts[pts.length - 1];
  return d + `L${l.x.toFixed(1)} ${l.y.toFixed(1)}`;
}
function svgEl(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const a in attrs) e.setAttribute(a, attrs[a]);
  if (parent) parent.appendChild(e);
  return e;
}
const GRID_SVG = '<g class="w-grid"><rect x="1" y="1" width="107" height="107" rx="5"/><line x1="54.5" y1="3" x2="54.5" y2="106"/><line x1="3" y1="54.5" x2="106" y2="54.5"/></g>';

/* 書き順アニメーション */
function animateStrokes(g, k, { color = '#2f3a56', width = 4, numbers = false, speed = 1, onEnd } = {}) {
  g.innerHTML = '';
  const token = { cancel: false };
  const paths = KS(k);
  const samp = numbers ? strokeSamples(k) : null;
  let i = 0;
  const step = () => {
    if (token.cancel) return;
    if (i >= paths.length) { onEnd && onEnd(); return; }
    const p = svgEl('path', { d: paths[i], fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    const L = p.getTotalLength();
    const dur = (220 + L * 7) / speed;
    p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L;
    p.getBoundingClientRect();
    p.style.transition = `stroke-dashoffset ${dur}ms linear`;
    p.style.strokeDashoffset = '0';
    if (numbers) addNumber(g, samp[i].pts, i + 1);
    i++;
    setTimeout(step, dur + 120 / speed);
  };
  step();
  return token;
}
function addNumber(g, pts, n) {
  const a = pts[0], b = pts[Math.min(4, pts.length - 1)];
  let dx = a.x - b.x, dy = a.y - b.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const x = Math.min(104, Math.max(5, a.x + dx * 6 - 2)), y = Math.min(104, Math.max(5, a.y + dy * 6 - 2));
  const t = svgEl('text', { x, y, 'font-size': 7, 'font-weight': 800, fill: '#e8673a', stroke: '#fff', 'stroke-width': 2, 'paint-order': 'stroke', 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-family': 'sans-serif' }, g);
  t.textContent = n;
}
function staticKanjiSvg(k, { hi = -1, width = 4, grid = true } = {}) {
  const ps = KS(k);
  return `<svg viewBox="0 0 109 109">${grid ? GRID_SVG : ''}<g fill="none" stroke-linecap="round" stroke-linejoin="round">${ps.map((d, i) =>
    `<path d="${d}" stroke="${i === hi ? '#f0525c' : (hi >= 0 ? '#c3cad6' : '#2f3a56')}" stroke-width="${i === hi ? width + 1.5 : width}"/>`).join('')}</g></svg>`;
}

/* ============ なぞり・書き取り（1画ずつ判定） ============ */
const TOL = { easy: 21, normal: 16, hard: 12 };
const WHY = {
  order: 'かきじゅんが ちがうよ',
  rev: 'かく むきが はんたいだよ',
  short: 'もうすこし ながく かこう',
  long: 'ながすぎるよ',
  pos: 'おしい！ もういちど',
};
class Writer {
  constructor(host, k, opt = {}) {
    this.host = host; this.k = k;
    this.opt = Object.assign({ mode: 'trace', strict: S.settings.strict }, opt);
    this.paths = KS(k); this.samp = strokeSamples(k); this.n = this.paths.length;
    host.innerHTML = `<div class="writer mode-${this.opt.mode}"><svg viewBox="0 0 109 109">${GRID_SVG}<g class="w-tmpl"></g><g class="w-next"></g><g class="w-ink"></g><g class="w-cur"></g><g class="w-hint"></g></svg><div class="w-msg"></div><div class="w-stamp"></div></div>`;
    this.el = host.firstElementChild;
    this.svg = this.el.querySelector('svg');
    this.g = {};
    for (const n of ['tmpl', 'next', 'ink', 'cur', 'hint']) this.g[n] = this.el.querySelector('.w-' + n);
    this.penSeen = false;
    this.bind();
    this.reset();
  }
  reset() {
    this.cur = 0; this.miss = new Array(this.n).fill(0); this.totalMiss = 0; this.hints = 0;
    this.done = false; this.active = null; this.locked = false;
    if (this.anim) this.anim.cancel = true;
    this.el.classList.remove('done');
    this.el.querySelector('.w-stamp').className = 'w-stamp';
    for (const n in this.g) this.g[n].innerHTML = '';
    if (this.opt.mode !== 'blind') {
      this.paths.forEach(d => svgEl('path', { d }, this.g.tmpl));
    }
    this.updateNext();
  }
  updateNext() {
    this.g.next.innerHTML = '';
    const tp = this.g.tmpl.querySelectorAll('path');
    tp.forEach((p, i) => p.classList.toggle('cur', i === this.cur && this.opt.mode === 'trace'));
    if (this.opt.mode === 'trace' && this.cur < this.n) {
      const a = this.samp[this.cur].pts[0];
      svgEl('circle', { cx: a.x, cy: a.y, r: 4.2 }, this.g.next);
      const t = svgEl('text', { x: a.x, y: a.y + .3 }, this.g.next); t.textContent = this.cur + 1;
    }
  }
  pt(e) {
    const r = this.svg.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * 109, y: (e.clientY - r.top) / r.height * 109 };
  }
  bind() {
    const s = this.svg;
    s.addEventListener('pointerdown', e => {
      if (this.done || this.locked) return;
      if (e.pointerType === 'pen') this.penSeen = true;
      else if (e.pointerType === 'touch' && this.penSeen) return; // Apple Pencil 使用中は手のひらを無視
      if (this.active != null) return;
      e.preventDefault();
      try { s.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.active = e.pointerId;
      this.pts = [this.pt(e)];
      this.curPath = svgEl('path', { d: inkPath(this.pts) }, this.g.cur);
    });
    s.addEventListener('pointermove', e => {
      if (e.pointerId !== this.active) return;
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (evs.length ? evs : [e])) {
        const p = this.pt(ev), l = this.pts[this.pts.length - 1];
        if (Math.hypot(p.x - l.x, p.y - l.y) > .6) this.pts.push(p);
      }
      this.curPath.setAttribute('d', inkPath(this.pts));
    });
    const end = e => {
      if (e.pointerId !== this.active) return;
      this.active = null;
      this.finish();
    };
    s.addEventListener('pointerup', end);
    s.addEventListener('pointercancel', end);
    s.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    s.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  }
  judge(pts) {
    const T = TOL[this.opt.strict] + (this.opt.mode === 'blind' ? 3 : 0);
    const u = resample(pts, NPTS), Lu = polyLen(pts);
    const test = j => {
      const e = this.samp[j];
      const f = meanDist(u, e.pts), r = meanDist(u.slice().reverse(), e.pts);
      const lenBad = e.L > 14 && Lu < e.L * .35 ? 'short' : (Lu > e.L * 2.3 + 14 ? 'long' : null);
      return { f, r, lenBad };
    };
    const c = test(this.cur);
    if (c.f <= T && !c.lenBad) return { ok: true };
    for (let j = this.cur + 1; j < this.n; j++) {
      const t = test(j);
      if (t.f <= T * .85 && !t.lenBad && t.f < c.f) return { ok: false, why: 'order' };
    }
    if (c.r <= T && c.r < c.f && !c.lenBad) return { ok: false, why: 'rev' };
    if (c.f <= T * 1.3 && c.lenBad) return { ok: false, why: c.lenBad };
    return { ok: false, why: 'pos' };
  }
  finish() {
    const pts = this.pts;
    this.g.cur.innerHTML = '';
    if (!pts || !pts.length) return;
    const res = this.judge(pts);
    if (res.ok) {
      svgEl('path', { d: inkPath(pts) }, this.g.ink);
      this.cur++;
      sfx('stroke');
      if (this.cur >= this.n) this.complete();
      else this.updateNext();
    } else {
      const bad = svgEl('path', { d: inkPath(pts), class: 'bad' }, this.g.hint);
      setTimeout(() => { bad.style.opacity = '0'; }, 250);
      setTimeout(() => bad.remove(), 800);
      this.miss[this.cur]++; this.totalMiss++;
      this.msg(WHY[res.why]);
      if (navigator.vibrate) navigator.vibrate(60);
      if (this.opt.mode === 'trace' || this.miss[this.cur] >= 2) this.showHint(this.cur);
    }
  }
  msg(t) {
    const m = this.el.querySelector('.w-msg');
    m.textContent = t; m.classList.add('show');
    clearTimeout(this._mt); this._mt = setTimeout(() => m.classList.remove('show'), 1300);
  }
  showHint(i = this.cur, count = false) {
    if (this.done || i >= this.n) return;
    if (count) { this.hints++; this.totalMiss++; }
    const p = svgEl('path', { d: this.paths[i] }, this.g.hint);
    const L = p.getTotalLength();
    p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L;
    p.getBoundingClientRect();
    p.style.transition = `stroke-dashoffset ${300 + L * 7}ms linear, opacity .5s`;
    p.style.strokeDashoffset = '0';
    const a = this.samp[i].pts[0];
    const c = svgEl('circle', { cx: a.x, cy: a.y, r: 4.2 }, this.g.hint);
    const t = svgEl('text', { x: a.x, y: a.y + .3 }, this.g.hint); t.textContent = i + 1;
    setTimeout(() => { p.style.opacity = '0'; c.remove(); t.remove(); }, 1500 + L * 7);
    setTimeout(() => p.remove(), 2200 + L * 7);
  }
  playOrder(onEnd) {
    if (this.locked) return;
    this.locked = true;
    const g = svgEl('g', { opacity: .9 }, this.g.hint);
    this.anim = animateStrokes(g, this.k, { color: '#ff9f1c', width: 5, numbers: true, onEnd: () => {
      setTimeout(() => { g.remove(); this.locked = false; onEnd && onEnd(); }, 700);
    } });
  }
  showModel() {
    this.g.tmpl.innerHTML = '';
    this.paths.forEach(d => svgEl('path', { d, style: 'stroke:#bfe9d3;stroke-width:7' }, this.g.tmpl));
  }
  stamp(txt, color) {
    const s = this.el.querySelector('.w-stamp');
    s.textContent = txt; s.style.color = color || '';
    s.classList.add('show');
  }
  complete() {
    this.done = true;
    this.g.next.innerHTML = '';
    this.el.classList.add('done');
    this.opt.onDone && this.opt.onDone({ miss: this.totalMiss, hints: this.hints });
  }
  destroy() { if (this.anim) this.anim.cancel = true; }
}

/* ============ ことば（ふりがな記法: 学[がっ]校[こう]） ============ */
function parseWord(w) {
  const segs = []; let buf = '';
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (c === '[') {
      const j = w.indexOf(']', i);
      const rt = w.slice(i + 1, j);
      let m = buf.length;
      while (m > 0 && isKanji(buf[m - 1])) m--;
      if (m > 0) segs.push({ t: buf.slice(0, m) });
      segs.push({ b: buf.slice(m), r: rt });
      buf = ''; i = j;
    } else buf += c;
  }
  if (buf) segs.push({ t: buf });
  return segs;
}
const wordReading = segs => segs.map(s => s.r != null ? s.r : s.t).join('');
const wordText = segs => segs.map(s => s.b != null ? s.b : s.t).join('');
const isKnown = c => INFO[c] && INFO[c].g <= S.grade;
function renderWord(segs, o = {}) {
  return segs.map(s => {
    if (s.t != null) return esc(s.t);
    const isT = o.target && s.b.includes(o.target);
    if (isT && o.blank) return `<span class="blank"><span class="rt">${esc(s.r)}</span><span class="box"></span></span>`;
    const unknown = [...s.b].some(c => !isKnown(c));
    let inner;
    if (o.ruby === 'all') inner = `<ruby>${esc(s.b)}<rt>${esc(s.r)}</rt></ruby>`;
    else if (unknown && !isT) inner = o.ruby === 'none' ? esc(s.r) : `<ruby>${esc(s.b)}<rt>${esc(s.r)}</rt></ruby>`;
    else inner = esc(s.b);
    return isT && o.hl ? `<span class="hl ul">${inner}</span>` : inner;
  }).join('');
}
function kunHtml(x) {
  const [a, b] = x.split('-');
  return b != null ? `${esc(a)}<span class="okuri">${esc(b)}</span>` : esc(a);
}

/* ============ 記録 ============ */
function rec(k) { return S.rec[k] || (S.rec[k] = { lv: 0, c: 0, x: 0, w: 0, st: 0 }); }
function bumpDay(n = 1) { const d = today(); S.days[d] = (S.days[d] || 0) + n; }
function addStars(n) { S.stars += n; updateStars(); }
function mark(k, ok, bonus = 0) {
  const r = rec(k); const before = r.lv;
  if (ok) {
    r.c++; r.st = (r.st || 0) + 1;
    r.lv = Math.min(5, r.lv + 1 + bonus);
    if (r.weak && r.st >= 2) delete r.weak;
    addStars(1 + bonus);
  } else {
    r.x++; r.st = 0; r.weak = 1;
    r.lv = Math.max(0, r.lv - 2);
  }
  r.t = Date.now();
  bumpDay();
  if (before < 4 && r.lv >= 4) setTimeout(() => toast(`💮「${k}」を おぼえたね！`), 600);
  save();
}
function streak() {
  let n = 0; const d = new Date();
  if (!S.days[today()]) d.setDate(d.getDate() - 1);
  for (;;) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!S.days[key]) break;
    n++; d.setDate(d.getDate() - 1);
  }
  return n;
}
function updateStars() { $('#stars span').textContent = S.stars; }

/* ============ はんい（学習する漢字） ============ */
function pool() {
  const list = GRADES[S.grade];
  const r = S.range;
  if (r.type === 'seg') { const s = list.slice(r.i * 20, r.i * 20 + 20); if (s.length) return s; }
  if (r.type === 'custom') { const c = (S.custom[S.grade] || ''); const s = list.filter(k => c.includes(k)); if (s.length) return s; }
  return list;
}
function rangeLabel() {
  const r = S.range;
  if (r.type === 'seg') return `${r.i * 20 + 1}〜${Math.min(r.i * 20 + 20, GRADES[S.grade].length)}ばんめ`;
  if (r.type === 'custom' && pool() !== GRADES[S.grade]) return 'えらんだ かんじ';
  return 'ぜんぶ';
}
/* 苦手なものほど出やすく選ぶ */
function pickWeighted(list, n) {
  const items = list.map(k => { const r = S.rec[k] || { lv: 0 }; return { k, w: 1 + (5 - r.lv) * 1.2 + (r.weak ? 4 : 0) }; });
  const out = [];
  while (out.length < n && items.length) {
    const tot = items.reduce((a, b) => a + b.w, 0);
    let x = Math.random() * tot, i = 0;
    for (; i < items.length - 1; i++) { x -= items[i].w; if (x <= 0) break; }
    out.push(items[i].k); items.splice(i, 1);
  }
  while (out.length < n && list.length) out.push(pick(list));
  return out;
}
function weakList() {
  return ALL.filter(k => S.rec[k] && S.rec[k].weak).sort((a, b) => (S.rec[b].x - S.rec[a].x));
}

/* ============ 画面のしくみ ============ */
const main = $('#main');
let cleanup = [];
function screen(title, back, html) {
  cleanup.forEach(f => { try { f(); } catch (e) { /* */ } });
  cleanup = [];
  if ('speechSynthesis' in window) try { speechSynthesis.cancel(); } catch (e) { /* */ }
  $('#title').textContent = title;
  const bb = $('#btn-back');
  bb.hidden = !back;
  bb.onclick = back || null;
  main.innerHTML = html;
  main.onclick = null;
  window.scrollTo(0, 0);
}
function on(handlers) {
  main.onclick = e => {
    const b = e.target.closest('[data-act]');
    if (!b || !main.contains(b)) return;
    const f = handlers[b.dataset.act];
    if (f) f(b.dataset.arg, b, e);
  };
}

/* ============ ホーム ============ */
function home() {
  const p = pool();
  const t = S.days[today()] || 0, goal = S.settings.goal;
  const st = streak();
  const wk = weakList().length;
  screen('かんじ れんしゅう', null, `
  <div class="card hello">
    <div>
      <div class="big">${t >= goal ? 'きょうの もくひょう たっせい！🎉' : 'きょうも がんばろう！'}</div>
      <div class="muted small mt">きょうの もくひょう ${Math.min(t, goal)} / ${goal}</div>
      <div class="bar mt"><i style="width:${Math.min(100, t / goal * 100)}%"></i></div>
    </div>
    <div class="streak">🔥<b>${st}</b>にち れんぞく</div>
  </div>
  <button class="card range-card" style="width:100%;border:none;text-align:left" data-act="range">
    <div class="grade-badge">${S.grade}年</div>
    <div class="txt"><div class="muted small">${rangeLabel()}（${p.length}字）　▶ かえる</div><div class="k">${p.slice(0, 24).join('')}${p.length > 24 ? '…' : ''}</div></div>
  </button>
  ${installTip()}
  <div class="menu">
    <button class="m-game ${gameDay().unlock ? '' : 'locked'}" data-act="game"><span class="ic">${gameDay().unlock ? '🎮' : '🔒'}</span>ゲーム<span class="sub">${homeGameSub()}</span></button>
    <button class="m-card" data-act="cards"><span class="ic">📖</span>かんじカード<span class="sub">よみ・かきじゅんを みる</span></button>
    <button class="m-write" data-act="practice"><span class="ic">✏️</span>かいて みよう<span class="sub">なぞる → 見ないで かく</span></button>
    <button class="m-read" data-act="quiz" data-arg="read"><span class="ic">🗣️</span>よみ クイズ<span class="sub">ただしい よみかたは？</span></button>
    <button class="m-choose" data-act="quiz" data-arg="choose"><span class="ic">🔍</span>かんじ クイズ<span class="sub">ただしい かんじは？</span></button>
    <button class="m-kaki" data-act="kakitori"><span class="ic">📝</span>かきとり テスト<span class="sub">ことばの □ を かこう</span></button>
    <button class="m-stroke" data-act="quiz" data-arg="stroke"><span class="ic">🔢</span>かくすう・かきじゅん<span class="sub">なん画？ なん画目？</span></button>
    <button class="m-test" data-act="quiz" data-arg="mix"><span class="ic">💯</span>まとめ テスト<span class="sub">${gameDay().unlock ? 'いろいろな もんだい' : '🔑 ゲームの カギ！'}</span></button>
    <button class="m-review" data-act="review"><span class="ic">🔁</span>にがて ふくしゅう<span class="sub">${wk ? `にがてな かんじ ${wk}こ` : 'まちがえた かんじを もういちど'}</span></button>
    <button class="m-table" data-act="table"><span class="ic">🀄</span>かんじ ひょう<span class="sub">1〜6年の かんじ</span></button>
    <button class="m-record" data-act="record"><span class="ic">🏆</span>がんばり きろく<span class="sub">シール・カレンダー</span></button>
    <button class="m-set" data-act="settings"><span class="ic">⚙️</span>せってい<span class="sub">おうちの方へ</span></button>
  </div>`);
  on({
    range: () => rangePicker(home),
    game: () => gameHub(),
    cards: () => cardView(pool(), 0, home),
    practice: () => practice(pool(), null, home),
    quiz: t => startQuiz(t, pool(), home),
    kakitori: () => kakitori(pool(), home),
    review: () => review(),
    table: () => table(S.grade),
    record: () => records(),
    settings: () => settings(),
    tipclose: () => { try { localStorage.setItem('kanji-tip-closed', '1'); } catch (e) { /* */ } home(); },
  });
}
/* iPad / iPhone の Safari で ひらいている ときだけ「ホーム画面に追加」を あんない */
function installTip() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  let closed = false;
  try { closed = localStorage.getItem('kanji-tip-closed') === '1'; } catch (e) { /* */ }
  if (!ios || standalone || closed) return '';
  return `<div class="card install-tip"><img src="icons/icon-120.png" alt="" width="60" height="60">
    <div><b>ホーム画面に アイコンを ついか しよう！</b>
    <div class="small">Safari の <span class="share-ic">⬆︎</span>（きょうゆう）→「ホーム画面に追加」<br><i>Bấm nút Chia sẻ ⬆︎ của Safari → "Thêm vào MH chính" để có icon mở app nhanh. Mở bằng icon thì tiến độ học được giữ lâu dài.</i></div></div>
    <button class="icon-btn" data-act="tipclose" aria-label="とじる">✕</button></div>`;
}

/* ============ はんいを えらぶ ============ */
function rangePicker(back) {
  const g = S.grade, list = GRADES[g];
  const segs = Math.ceil(list.length / 20);
  const r = S.range;
  const custom = S.custom[g] || '';
  const segBtns = Array.from({ length: segs }, (_, i) =>
    `<button class="chip ${r.type === 'seg' && r.i === i ? 'on' : ''}" data-act="seg" data-arg="${i}">${i * 20 + 1}〜${Math.min(i * 20 + 20, list.length)}</button>`).join('');
  screen('がくしゅうする かんじ', back, `
  <div class="card">
    <h2>なん年生の かんじ？</h2>
    <div class="chips">${[1, 2, 3, 4, 5, 6].map(n => `<button class="chip ${n === g ? 'on' : ''}" data-act="grade" data-arg="${n}">${n}年生（${GRADES[n].length}字）</button>`).join('')}</div>
    <h3>はんい</h3>
    <div class="chips"><button class="chip ${r.type === 'all' ? 'on' : ''}" data-act="all">ぜんぶ</button>${segBtns}<button class="chip ${r.type === 'custom' ? 'on' : ''}" data-act="custom">じぶんで えらぶ</button></div>
    <p class="muted small">「じぶんで えらぶ」：がっこうで ならった かんじや、こんしゅうの かんじを タップして えらべます。<br><i>Chọn "じぶんで えらぶ" rồi chạm vào các chữ con đang học trên lớp tuần này.</i></p>
    <div class="kgrid mt">${list.map(k => {
      const inSel = r.type === 'all' || (r.type === 'seg' && list.indexOf(k) >= r.i * 20 && list.indexOf(k) < r.i * 20 + 20) || (r.type === 'custom' && custom.includes(k));
      return `<button class="kcell ${r.type === 'custom' ? (inSel ? 'sel' : '') : (inSel ? '' : 'off')}" data-act="tog" data-arg="${k}">${k}</button>`;
    }).join('')}</div>
    ${r.type === 'custom' ? `<div class="row mt"><button class="btn sm ghost" data-act="clear">ぜんぶ はずす</button><span class="muted small">${pool() === list && !custom ? 'まだ えらんでいません（ぜんぶ に なります）' : `${list.filter(k => custom.includes(k)).length}字 えらびました`}</span></div>` : ''}
    <div class="row center mt2"><button class="btn primary big" data-act="ok">けってい</button></div>
  </div>`);
  on({
    grade: n => { S.grade = +n; S.range = { type: 'all' }; save(); rangePicker(back); },
    all: () => { S.range = { type: 'all' }; save(); rangePicker(back); },
    seg: i => { S.range = { type: 'seg', i: +i }; save(); rangePicker(back); },
    custom: () => { S.range = { type: 'custom' }; save(); rangePicker(back); },
    tog: k => {
      if (S.range.type !== 'custom') { S.range = { type: 'custom' }; S.custom[g] = ''; }
      const c = S.custom[g] || '';
      S.custom[g] = c.includes(k) ? c.replace(k, '') : c + k;
      save(); const y = window.scrollY; rangePicker(back); window.scrollTo(0, y);
    },
    clear: () => { S.custom[g] = ''; save(); rangePicker(back); },
    ok: () => { save(); back(); },
  });
}

/* ============ かんじカード ============ */
async function cardView(list, idx, back) {
  const k = list[idx];
  try { await needStrokes([k]); } catch (e) { return; }
  const i = INFO[k], r = S.rec[k];
  const words = i.w.map(parseWord);
  const same = ALL.filter(c => c !== k && INFO[c].r === i.r && INFO[c].g <= Math.max(S.grade, i.g)).slice(0, 12);
  screen(`かんじカード ${idx + 1}/${list.length}`, back, `
  <div class="navk">
    <button class="btn sm" data-act="go" data-arg="${idx - 1}" ${idx === 0 ? 'disabled' : ''}>◀ まえ</button>
    <div class="now">${r && r.lv >= 4 ? '💮 おぼえた！' : ''}</div>
    <button class="btn sm" data-act="go" data-arg="${idx + 1}" ${idx >= list.length - 1 ? 'disabled' : ''}>つぎ ▶</button>
  </div>
  <div class="kcard">
    <div>
      <div class="big-kanji" id="bk"><svg viewBox="0 0 109 109">${GRID_SVG}<g id="bk-base" fill="none" stroke-linecap="round" stroke-linejoin="round"></g><g id="bk-anim"></g><g id="bk-num"></g></svg></div>
      <div class="tools">
        <button class="btn blue" data-act="play">▶ かきじゅん</button>
        <button class="btn" data-act="nums">${S.settings.numbers ? '🔢 ばんごう けす' : '🔢 ばんごう'}</button>
        <button class="btn primary" data-act="write">✏️ かいてみる</button>
      </div>
    </div>
    <div class="card">
      <div class="info-table">
        <div><b>${i.s}</b><span>かくすう（画）</span></div>
        <div><b>${esc(i.r || '－')}</b><span>ぶしゅ</span></div>
        <div><b>${i.g}年</b><span>ならう がくねん</span></div>
      </div>
      <div class="yomi-row"><span class="lab on">音</span><div class="yomis">${i.on.length ? i.on.map(o => `<button class="yomi" data-act="say" data-arg="${esc(o)}">${esc(o)}</button>`).join('') : '<span class="muted">なし</span>'}</div></div>
      <div class="yomi-row"><span class="lab kun">訓</span><div class="yomis">${i.kun.length ? i.kun.map(x => `<button class="yomi" data-act="say" data-arg="${esc(x.replace('-', ''))}">${kunHtml(x)}</button>`).join('') : '<span class="muted">なし</span>'}</div></div>
      <h3>ことば</h3>
      <div class="words">${words.map(s => `<button class="word-btn" data-act="say" data-arg="${esc(wordReading(s))}"><span>${renderWord(s, { target: k, ruby: 'all', hl: true })}</span><span class="spk">🔊</span></button>`).join('')}</div>
      ${same.length ? `<h3>おなじ ぶしゅ「${esc(i.r)}」の かんじ</h3><div class="kgrid">${same.map(c => `<button class="kcell" data-act="jump" data-arg="${c}">${c}</button>`).join('')}</div>` : ''}
      <p class="muted small mt">音＝おんよみ（カタカナ）、訓＝くんよみ（ひらがな）。<span class="okuri">うすい字</span>は おくりがな。</p>
    </div>
  </div>`);
  const base = $('#bk-base'), anim = $('#bk-anim'), num = $('#bk-num');
  const samp = strokeSamples(k);
  const drawBase = (color) => { base.innerHTML = KS(k).map(d => `<path d="${d}" stroke="${color}" stroke-width="4"/>`).join(''); };
  const drawNums = () => { num.innerHTML = ''; if (S.settings.numbers) samp.forEach((s, j) => addNumber(num, s.pts, j + 1)); };
  drawBase('#2f3a56'); drawNums();
  let token = null;
  const play = () => {
    if (token) token.cancel = true;
    drawBase('#e3e8ef'); num.innerHTML = '';
    token = animateStrokes(anim, k, { width: 4, numbers: S.settings.numbers, onEnd: () => { } });
  };
  cleanup.push(() => { if (token) token.cancel = true; });
  setTimeout(play, 300);
  // スワイプで前後へ
  let sx = null;
  const bk = $('#bk');
  bk.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  bk.addEventListener('touchend', e => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (dx < -60 && idx < list.length - 1) cardView(list, idx + 1, back);
    else if (dx > 60 && idx > 0) cardView(list, idx - 1, back);
  });
  on({
    go: n => cardView(list, +n, back),
    play,
    nums: () => { S.settings.numbers = !S.settings.numbers; save(); cardView(list, idx, back); },
    say: t => speak(t),
    write: () => practice(list, k, () => cardView(list, idx, back)),
    jump: c => cardView([c], 0, () => cardView(list, idx, back)),
  });
}

/* ============ かいて みよう（3ステップ） ============ */
const STEPS = [null, { name: '① なぞる', mode: 'trace' }, { name: '② うすい', mode: 'faint' }, { name: '③ 見ないで', mode: 'blind' }];
async function practice(list, startK, back) {
  let idx = startK ? Math.max(0, list.indexOf(startK)) : Math.max(0, list.findIndex(k => !(S.rec[k] && S.rec[k].lv >= 4)));
  try { await needStrokes(list); } catch (e) { return; }
  let step = 1, writer = null;
  const cleared = {};
  const render = () => {
    const k = list[idx], i = INFO[k];
    const w = parseWord(i.w[0]);
    screen(`かいて みよう ${idx + 1}/${list.length}`, back, `
    <div class="navk">
      <button class="btn sm" data-act="go" data-arg="${idx - 1}" ${idx === 0 ? 'disabled' : ''}>◀</button>
      <div class="steps">${[1, 2, 3].map(s => `<button class="step ${s === step ? 'on' : ''} ${cleared[k + s] ? 'clear' : ''}" data-act="step" data-arg="${s}">${STEPS[s].name}</button>`).join('')}</div>
      <button class="btn sm" data-act="go" data-arg="${idx + 1}" ${idx >= list.length - 1 ? 'disabled' : ''}>▶</button>
    </div>
    <div class="practice">
      <div>
        <div id="wbox"></div>
        <div class="tools">
          <button class="btn" data-act="clear">🧽 けす</button>
          <button class="btn" data-act="hint">💡 ヒント</button>
          <button class="btn blue" data-act="order">▶ かきじゅん</button>
        </div>
      </div>
      <div class="card side">
        <div class="row"><div class="kmini">${step === 3 ? '？' : k}</div>
          <div><div class="muted small">${i.s}画 ・ ${i.g}年</div>
          <div>${i.on.map(esc).join('・')}${i.on.length && i.kun.length ? ' / ' : ''}${i.kun.slice(0, 4).map(kunHtml).join('・')}</div></div></div>
        <div class="words"><button class="word-btn" data-act="say" data-arg="${esc(wordReading(w))}"><span>${renderWord(w, { target: k, ruby: 'all', hl: true, blank: step === 3 })}</span><span class="spk">🔊</span></button></div>
        <div id="pmsg" class="mt"><p class="muted">${step === 1 ? 'みどりの ●から、ばんごうの じゅんに なぞってね。' : step === 2 ? 'うすい おてほんを 見ながら かこう。' : 'おてほんなしで かけるかな？ こまったら 💡ヒント。'}</p></div>
      </div>
    </div>`);
    writer = new Writer($('#wbox'), k, { mode: STEPS[step].mode, onDone: done });
    cleanup.push(() => writer.destroy());
    on({
      go: n => { idx = +n; step = 1; render(); },
      step: s => { step = +s; render(); },
      clear: () => writer.reset(),
      hint: () => writer.showHint(writer.cur, true),
      order: () => writer.playOrder(),
      say: t => speak(t),
      again: () => { render(); },
      next: () => { if (idx < list.length - 1) { idx++; step = 1; render(); } else back(); },
    });
  };
  const done = ({ miss }) => {
    const k = list[idx];
    cleared[k + step] = true;
    if (step < 3) {
      writer.stamp(miss === 0 ? '◎' : '○');
      sfx('ok');
      setTimeout(() => { step++; render(); }, 1100);
      return;
    }
    const good = miss <= 1;
    writer.stamp(good ? '💮' : '○');
    if (good) { sfx('fanfare'); rec(k).w = (rec(k).w || 0) + 1; mark(k, true, 1); addStars(2); }
    else { sfx('ok'); bumpDay(); save(); }
    $('#pmsg').innerHTML = `<p style="font-size:20px;font-weight:800">${good ? 'すごい！ 見ないで かけたね！' : `かけたね！ まちがい ${miss}かい。もういちど チャレンジ！`}</p>
      <div class="row"><button class="btn" data-act="again">もういちど</button>${idx < list.length - 1 ? '<button class="btn primary" data-act="next">つぎの かんじ ▶</button>' : '<button class="btn primary" data-act="next">おわる</button>'}</div>`;
  };
  render();
}

/* ============ クイズ ============ */
const DAK = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
const UNDAK = {}; for (const a in DAK) UNDAK[DAK[a]] = a;
Object.assign(UNDAK, { ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ' });
function readingVariants(k) {
  const i = INFO[k], out = new Set();
  i.on.forEach(o => out.add(kata2hira(o)));
  i.kun.forEach(x => out.add(x.split('-')[0]));
  return [...out].filter(Boolean);
}
function mutate(r) {
  const out = new Set();
  const f = r[0];
  if (DAK[f]) out.add(DAK[f] + r.slice(1));
  if (UNDAK[f]) out.add(UNDAK[f] + r.slice(1));
  const sm = r.replace(/[ゃゅょっ]/, m => ({ ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', っ: 'つ' }[m]));
  out.add(sm);
  if (/[おこそとのほもよろごぞどぼぽょ]う$/.test(r)) out.add(r.slice(0, -1));
  else if (/[こそとほょ]$/.test(r)) out.add(r + 'う');
  if (/[くつちき]$/.test(r) && r.length >= 2) out.add(r.slice(0, -1) + 'っ');
  if (/っ$/.test(r)) { out.add(r.slice(0, -1) + 'く'); out.add(r.slice(0, -1) + 'つ'); }
  out.delete(r);
  return [...out].filter(Boolean);
}
function readingOptions(segs, k) {
  const correct = wordReading(segs);
  const ti = segs.findIndex(s => s.b && s.b.includes(k));
  const t = segs[ti];
  const build = r => segs.map((s, i) => i === ti ? r : (s.r != null ? s.r : s.t)).join('');
  const a = shuffle(readingVariants(k).filter(v => v !== t.r)).map(build);
  const b = shuffle(mutate(t.r)).map(build);
  const pool = [];
  const push = x => { if (x !== correct && !pool.includes(x)) pool.push(x); };
  a.slice(0, 2).forEach(push);
  b.forEach(push);
  a.slice(2).forEach(push);
  let guard = 0;
  while (pool.length < 3 && guard++ < 50) {
    const other = pick(GRADES[INFO[k].g]);
    const v = pick(readingVariants(other));
    if (v) push(build(v));
  }
  return { correct, options: shuffle([correct, ...pool.slice(0, 3)]) };
}
function similarKanji(k, n = 3) {
  const i = INFO[k];
  const maxG = Math.max(S.grade, i.g);
  const ons = new Set(i.on);
  const cands = [];
  for (let g = 1; g <= maxG; g++) {
    for (const c of GRADES[g]) {
      if (c === k) continue;
      const j = INFO[c];
      let sc = Math.random() * 1.5;
      if (j.on.some(o => ons.has(o))) sc += 3;
      if (j.r === i.r) sc += 2.2;
      const dd = Math.abs(j.s - i.s);
      if (dd <= 1) sc += 1.2; else if (dd <= 3) sc += .5;
      if (j.g === i.g) sc += .6;
      cands.push([sc, c]);
    }
  }
  cands.sort((a, b) => b[0] - a[0]);
  return shuffle(cands.slice(0, 8)).slice(0, n).map(x => x[1]);
}
function numberOptions(ans, max) {
  const set = new Set([ans]);
  const near = shuffle([-1, 1, -2, 2, 3, -3]);
  for (const d of near) { const v = ans + d; if (v >= 1 && (!max || v <= max)) set.add(v); if (set.size >= 4) break; }
  return [...set].sort((a, b) => a - b);
}
function buildQuestion(type, k) {
  const i = INFO[k];
  if (type === 'order' && i.s < 3) type = 'strokes';
  if (type === 'read') {
    const segs = parseWord(pick(i.w));
    const { correct, options } = readingOptions(segs, k);
    return { type, k, answer: correct, options, say: correct,
      prompt: `<div class="q-label">せんの ことばの よみかたは？</div><div class="q-word">${renderWord(segs, { target: k, ruby: 'none', hl: true })}</div>`,
      explain: `<ruby>${esc(wordText(segs))}<rt>${esc(correct)}</rt></ruby>` };
  }
  if (type === 'choose') {
    const segs = parseWord(pick(i.w));
    return { type, k, answer: k, options: shuffle([k, ...similarKanji(k)]), kanjiOpts: true, say: wordReading(segs),
      prompt: `<div class="q-label">□に はいる かんじは どれ？</div><div class="q-word">${renderWord(segs, { target: k, ruby: 'none', blank: true })}</div>`,
      explain: `<ruby>${esc(wordText(segs))}<rt>${esc(wordReading(segs))}</rt></ruby>` };
  }
  if (type === 'strokes') {
    return { type, k, answer: i.s, options: numberOptions(i.s), suffix: '画',
      prompt: `<div class="q-label">この かんじは なん画？</div><div class="q-kanji">${k}</div>`,
      explain: `「${k}」は ${i.s}画` };
  }
  // order
  const hi = Math.random() * i.s | 0;
  return { type: 'order', k, answer: hi + 1, options: numberOptions(hi + 1, i.s), suffix: '画目',
    prompt: `<div class="q-label">あかい せんは なん画目に かく？</div><div class="q-svg">${staticKanjiSvg(k, { hi, width: 4.5 })}</div>`,
    explain: `${hi + 1}画目（ぜんぶで ${i.s}画）`, showOrder: true };
}
const QUIZ_NAME = { read: 'よみ クイズ', choose: 'かんじ クイズ', stroke: 'かくすう・かきじゅん', mix: 'まとめ テスト', review: 'にがて ふくしゅう' };
async function startQuiz(kind, list, back) {
  const n = S.settings.qn;
  const ks = pickWeighted(list, Math.min(n, Math.max(list.length, 1)));
  while (ks.length < n) ks.push(pick(list));
  try { await needStrokes(ks.concat(list)); } catch (e) { return; }
  const typesFor = { read: ['read'], choose: ['choose'], stroke: ['strokes', 'order'], mix: ['read', 'choose', 'read', 'choose', 'strokes', 'order'], review: ['read', 'choose', 'read', 'choose', 'order'] }[kind];
  const qs = shuffle(ks).map((k, j) => buildQuestion(kind === 'stroke' ? typesFor[j % 2] : pick(typesFor), k));
  runQuiz({ kind, qs, i: 0, score: 0, wrong: [], back, list });
}
function runQuiz(Q) {
  const q = Q.qs[Q.i];
  screen(QUIZ_NAME[Q.kind], Q.back, `
  <div class="qhead"><div class="bar"><i style="width:${Q.i / Q.qs.length * 100}%"></i></div><div class="cnt">${Q.i + 1} / ${Q.qs.length}</div></div>
  <div class="card qbox pop">${q.prompt}${q.say && q.type === 'choose' ? '<button class="btn sm ghost" data-act="say">🔊 きく</button>' : ''}</div>
  <div class="opts">${q.options.map((o, j) => `<button class="opt ${q.kanjiOpts ? 'kanji' : ''}" data-act="ans" data-arg="${j}">${esc(o)}${q.suffix ? `<small>${q.suffix}</small>` : ''}</button>`).join('')}</div>
  <div id="after"></div>`);
  let answered = false;
  on({
    say: () => speak(q.say),
    ans: (j, btn) => {
      if (answered) return; answered = true;
      const val = q.options[+j];
      const ok = val === q.answer;
      main.querySelectorAll('.opt').forEach((b, x) => {
        b.disabled = true;
        if (q.options[x] === q.answer) b.classList.add('right');
      });
      if (!ok) btn.classList.add('wrong');
      judgeMark(ok);
      mark(q.k, ok);
      if (ok) Q.score++; else Q.wrong.push(q.k);
      if (q.say) speak(q.say);
      $('#after').innerHTML = `<div class="card explain pop"><div class="kk">${q.k}</div><div style="flex:1"><div style="font-size:22px;font-family:var(--kanji-font)">${q.explain}</div>
        <div class="muted small">${esc(INFO[q.k].on.join('・'))}${INFO[q.k].kun.length ? ' / ' + INFO[q.k].kun.slice(0, 4).map(kunHtml).join('・') : ''}</div></div>
        <button class="btn primary" data-act="next">${Q.i < Q.qs.length - 1 ? 'つぎへ ▶' : 'けっか ▶'}</button></div>`;
      if (q.showOrder) { const box = main.querySelector('.q-svg svg g:last-child'); if (box) { const g = svgEl('g', {}, box.parentNode); animateStrokes(g, q.k, { color: '#2f3a56', width: 4.5, numbers: true, speed: 1.6 }); box.style.opacity = '.25'; } }
      if (ok) { Q._t = setTimeout(() => next(), 1600); cleanup.push(() => clearTimeout(Q._t)); }
    },
    next: () => { clearTimeout(Q._t); next(); },
  });
  const next = () => {
    if (Q.i < Q.qs.length - 1) { Q.i++; runQuiz(Q); } else quizResult(Q);
  };
}
function judgeMark(ok) {
  sfx(ok ? 'ok' : 'ng');
  let j = $('#judge');
  if (!j) { j = document.createElement('div'); j.id = 'judge'; document.body.appendChild(j); }
  j.className = 'judge ' + (ok ? 'ok' : 'ng');
  j.textContent = ok ? '〇' : '×';
  requestAnimationFrame(() => j.classList.add('show'));
  setTimeout(() => j.classList.remove('show'), 750);
}
function hanamaruSvg(full) {
  let sp = '';
  for (let t = 0; t <= Math.PI * 5; t += .1) { const r = 4 + t * 3.6; sp += (t === 0 ? 'M' : 'L') + (100 + r * Math.cos(t)).toFixed(1) + ' ' + (100 + r * Math.sin(t)).toFixed(1) + ' '; }
  let fl = '';
  if (full) {
    const P = 9;
    for (let i = 0; i <= 360; i++) { const th = i / 360 * Math.PI * 2 - Math.PI / 2; const r = 72 + 18 * Math.abs(Math.sin(th * P / 2)); fl += (i === 0 ? 'M' : 'L') + (100 + r * Math.cos(th)).toFixed(1) + ' ' + (100 + r * Math.sin(th)).toFixed(1) + ' '; }
  }
  return `<svg class="hanamaru" viewBox="0 0 200 200"><path d="${sp}"/>${full ? `<path d="${fl}"/>` : ''}</svg>`;
}
function drawIn(svg) {
  svg.querySelectorAll('path').forEach((p, i) => {
    const L = p.getTotalLength();
    p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L;
    p.getBoundingClientRect();
    p.style.transition = `stroke-dashoffset ${i ? 1.1 : .9}s ease ${i ? .8 : 0}s`;
    p.style.strokeDashoffset = '0';
  });
}
function quizResult(Q) {
  const pts = Math.round(Q.score / Q.qs.length * 100);
  let unlockedNow = false;
  if (!Q.saved) {
    Q.saved = true;
    S.history.push({ d: Date.now(), kind: Q.kind, g: S.grade, s: pts });
    if (S.history.length > 200) S.history = S.history.slice(-200);
    if (pts === 100) addStars(5);
    if (Q.kind === 'mix') { const gd = gameDay(); unlockedNow = !gd.unlock; gd.unlock = true; }
    save();
  }
  const wrong = [...new Set(Q.wrong)];
  const msg = pts === 100 ? 'パーフェクト！ たいへん よくできました！' : pts >= 80 ? 'よくできました！' : pts >= 60 ? 'がんばったね！ あと すこし！' : 'まちがえた かんじを れんしゅうしよう！';
  screen('けっか', Q.back, `
  <div class="card result">
    ${hanamaruSvg(pts >= 80)}
    <div class="score">${pts}<small style="font-size:24px">てん</small></div>
    <p style="font-size:20px;font-weight:800">${msg}</p>
    <p class="muted">${Q.qs.length}もん中 ${Q.score}もん せいかい ${pts === 100 ? '・ ⭐+5' : ''}</p>
    ${wrong.length ? `<h3>まちがえた かんじ</h3><div class="miss-list">${wrong.map(k => `<button data-act="card" data-arg="${k}">${k}</button>`).join('')}</div>
    <div class="row center mt"><button class="btn primary" data-act="practice">✏️ まちがえた かんじを かく</button></div>` : ''}
    ${Q.kind === 'mix' ? `<div class="game-ok mt">🎮 ${unlockedNow ? 'ゲームが ひらいたよ！' : 'きょうは ゲームで あそべるよ！'} <button class="btn primary sm" data-act="games">ゲームへ ▶</button></div>` : ''}
    <div class="row center mt"><button class="btn" data-act="again">🔄 もういちど</button><button class="btn ghost" data-act="home">🏠 ホーム</button></div>
  </div>`);
  if (unlockedNow) setTimeout(() => toast('🎮 ゲームが あそべるように なったよ！'), 800);
  pts >= 80 ? sfx('fanfare') : null;
  drawIn(main.querySelector('.hanamaru'));
  on({
    card: k => cardView(wrong, wrong.indexOf(k), () => quizResult(Q)),
    practice: () => practice(wrong, wrong[0], () => quizResult(Q)),
    again: () => Q.kind === 'review' ? review() : startQuiz(Q.kind, Q.list, Q.back),
    home: () => home(),
    games: () => gameHub(),
  });
}

/* ============ かきとり テスト ============ */
async function kakitori(list, back, preset) {
  const n = S.settings.tn;
  const ks = preset || pickWeighted(list, Math.min(n, list.length));
  try { await needStrokes(ks); } catch (e) { return; }
  const T = { items: ks.map(k => ({ k, w: parseWord(pick(INFO[k].w)) })), i: 0, res: [], back, list };
  runKaki(T);
}
function runKaki(T) {
  const it = T.items[T.i], k = it.k;
  let finished = false;
  screen('かきとり テスト', T.back, `
  <div class="qhead"><div class="bar"><i style="width:${T.i / T.items.length * 100}%"></i></div><div class="cnt">${T.i + 1} / ${T.items.length}</div></div>
  <div class="card qbox" style="min-height:auto;padding:12px"><div class="q-label">□に はいる かんじを かこう</div><div class="q-word">${renderWord(it.w, { target: k, ruby: 'auto', blank: true })}</div><button class="btn sm ghost" data-act="say">🔊 きく</button></div>
  <div id="wbox" class="mt"></div>
  <div class="tools" id="ktools">
    <button class="btn" data-act="clear">🧽 けす</button>
    <button class="btn" data-act="hint">💡 ヒント</button>
    <button class="btn ghost" data-act="giveup">🤔 わからない</button>
  </div>
  <div id="after"></div>`);
  const writer = new Writer($('#wbox'), k, { mode: 'blind', onDone: r => finish(r.miss) });
  cleanup.push(() => writer.destroy());
  setTimeout(() => speak(wordReading(it.w)), 300);
  const finish = (miss, gaveUp) => {
    if (finished) return; finished = true;
    const grade = gaveUp ? 0 : miss <= 1 ? 3 : miss <= 3 ? 2 : 1;
    const ok = grade >= 2;
    T.res.push({ k, grade });
    mark(k, ok, grade === 3 ? 1 : 0);
    if (ok) rec(k).w = (rec(k).w || 0) + 1;
    save();
    writer.stamp(['×', '△', '○', '◎'][grade], grade >= 2 ? '' : '#4a90e2');
    sfx(ok ? 'ok' : 'ng');
    if (!gaveUp && grade < 3) writer.showModel();
    $('#ktools').hidden = true;
    $('#after').innerHTML = `<div class="card explain pop mt"><div class="kk">${k}</div><div style="flex:1;font-family:var(--kanji-font);font-size:24px"><ruby>${esc(wordText(it.w))}<rt>${esc(wordReading(it.w))}</rt></ruby>
      <div class="muted small" style="font-family:var(--ui-font)">${['こたえを 見て おぼえよう', 'まちがいが おおかったよ。もういちど れんしゅうしよう', 'かけたね！', 'かんぺき！'][grade]}</div></div>
      <button class="btn primary" data-act="next">${T.i < T.items.length - 1 ? 'つぎへ ▶' : 'けっか ▶'}</button></div>`;
  };
  on({
    say: () => speak(wordReading(it.w)),
    clear: () => writer.reset(),
    hint: () => writer.showHint(writer.cur, true),
    giveup: () => {
      if (finished) return;
      writer.reset();
      finish(99, true);
      writer.showModel();
      writer.playOrder();
    },
    next: () => { if (T.i < T.items.length - 1) { T.i++; runKaki(T); } else kakiResult(T); },
  });
}
function kakiResult(T) {
  const total = T.res.length;
  const pts = Math.round(T.res.reduce((a, r) => a + (r.grade === 3 ? 1 : r.grade === 2 ? .8 : r.grade === 1 ? .3 : 0), 0) / total * 100);
  if (!T.saved) { T.saved = true; S.history.push({ d: Date.now(), kind: 'kakitori', g: S.grade, s: pts }); if (pts === 100) addStars(5); save(); }
  const wrong = T.res.filter(r => r.grade < 2).map(r => r.k);
  screen('けっか', T.back, `
  <div class="card result">
    ${hanamaruSvg(pts >= 80)}
    <div class="score">${pts}<small style="font-size:24px">てん</small></div>
    <div class="miss-list mt">${T.res.map(r => `<button data-act="card" data-arg="${r.k}" style="border-color:${r.grade >= 2 ? 'var(--ok)' : 'var(--ng)'};background:${r.grade >= 2 ? 'var(--ok-bg)' : 'var(--ng-bg)'}">${r.k}<small style="font-size:14px;display:block;margin-top:-6px">${['×', '△', '○', '◎'][r.grade]}</small></button>`).join('')}</div>
    ${wrong.length ? `<div class="row center mt"><button class="btn primary" data-act="practice">✏️ にがてな かんじを れんしゅう</button></div>` : ''}
    <div class="row center mt"><button class="btn" data-act="again">🔄 もういちど</button><button class="btn ghost" data-act="home">🏠 ホーム</button></div>
  </div>`);
  if (pts >= 80) sfx('fanfare');
  drawIn(main.querySelector('.hanamaru'));
  const ks = T.res.map(r => r.k);
  on({
    card: k => cardView(ks, ks.indexOf(k), () => kakiResult(T)),
    practice: () => practice(wrong, wrong[0], () => kakiResult(T)),
    again: () => kakitori(T.list, T.back),
    home: () => home(),
  });
}

/* ============ にがて ふくしゅう ============ */
function review() {
  const wl = weakList();
  screen('にがて ふくしゅう', home, `
  <div class="card">
    ${wl.length ? `<h2>にがてな かんじ（${wl.length}こ）</h2>
    <p class="muted small">クイズや テストで まちがえた かんじです。2かい つづけて せいかいすると リストから きえるよ。</p>
    <div class="kgrid">${wl.map(k => `<button class="kcell weak" data-act="card" data-arg="${k}">${k}</button>`).join('')}</div>
    <div class="row center mt2">
      <button class="btn primary" data-act="quiz">💯 ふくしゅう クイズ</button>
      <button class="btn blue" data-act="kaki">📝 かきとり</button>
      <button class="btn" data-act="write">✏️ かいて れんしゅう</button>
    </div>` : `<div class="center" style="padding:30px 0"><div style="font-size:64px">🎉</div><h2>にがてな かんじは ありません！</h2><p class="muted">クイズや テストで まちがえた かんじが ここに あつまります。</p><button class="btn primary mt" data-act="home">ホームへ</button></div>`}
  </div>`);
  on({
    card: k => cardView(wl, wl.indexOf(k), review),
    quiz: () => startQuiz('review', wl, review),
    kaki: () => kakitori(wl, review),
    write: () => practice(wl, wl[0], review),
    home: () => home(),
  });
}

/* ============ かんじ ひょう ============ */
function table(g) {
  const list = GRADES[g];
  const done = list.filter(k => S.rec[k] && S.rec[k].lv >= 4).length;
  screen('かんじ ひょう', home, `
  <div class="chips">${[1, 2, 3, 4, 5, 6].map(n => `<button class="chip ${n === g ? 'on' : ''}" data-act="g" data-arg="${n}">${n}年</button>`).join('')}</div>
  <div class="card mt">
    <div class="row"><b>${g}年生の かんじ ${list.length}字</b><span class="muted">💮 おぼえた ${done}字</span></div>
    <div class="bar green mt"><i style="width:${done / list.length * 100}%"></i></div>
    <div class="legend"><span><i style="background:#fff"></i>まだ</span><span><i style="background:var(--yellow-bg)"></i>れんしゅう中</span><span><i style="background:var(--ok-bg)"></i>もうすこし</span><span><i style="background:#c9f0db;border-color:var(--ok)"></i>💮 おぼえた</span><span><i style="background:var(--ng);border-radius:50%;width:10px;height:10px"></i>にがて</span></div>
    <div class="kgrid">${list.map(k => { const r = S.rec[k]; return `<button class="kcell lv${r ? r.lv : 0} ${r && r.weak ? 'weak' : ''}" data-act="card" data-arg="${k}">${k}${r && r.lv >= 4 ? '<span class="mark">💮</span>' : ''}</button>`; }).join('')}</div>
  </div>`);
  on({
    g: n => table(+n),
    card: k => cardView(list, list.indexOf(k), () => table(g)),
  });
}

/* ============ がんばり きろく ============ */
function records() {
  const learned = ALL.filter(k => S.rec[k] && S.rec[k].lv >= 4);
  const tried = ALL.filter(k => S.rec[k]);
  const days = [];
  const d = new Date(); d.setDate(d.getDate() - 27);
  for (let i = 0; i < 28; i++) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const c = S.days[key] || 0;
    days.push(`<div class="${c >= S.settings.goal ? 'd3' : c >= 10 ? 'd2' : c > 0 ? 'd1' : ''}">${d.getDate()}</div>`);
    d.setDate(d.getDate() + 1);
  }
  const hist = S.history.slice(-8).reverse();
  const KN = { read: 'よみ', choose: 'かんじ', stroke: 'かくすう', mix: 'まとめ', review: 'ふくしゅう', kakitori: 'かきとり', race: 'レース', puzzle: 'パズル', battle: 'バトル' };
  screen('がんばり きろく', home, `
  <div class="card">
    <div class="stat3">
      <div><b>⭐ ${S.stars}</b><span class="small muted">ほし</span></div>
      <div><b>💮 ${learned.length}</b><span class="small muted">おぼえた かんじ</span></div>
      <div><b>🔥 ${streak()}</b><span class="small muted">れんぞく にっすう</span></div>
    </div>
    <h3>がんばり カレンダー（4しゅうかん）</h3>
    <div class="cal">${days.join('')}</div>
    <p class="muted small">いろが こいほど たくさん がんばった日。オレンジは もくひょう（${S.settings.goal}もん）たっせい！</p>
    <h3>がくねんごとの すすみぐあい</h3>
    ${[1, 2, 3, 4, 5, 6].map(g => { const n = GRADES[g].filter(k => S.rec[k] && S.rec[k].lv >= 4).length; return `<div class="gp"><b>${g}年</b><div class="bar green"><i style="width:${n / GRADES[g].length * 100}%"></i></div><span class="small">${n}/${GRADES[g].length}</span></div>`; }).join('')}
    ${hist.length ? `<h3>さいきんの テスト</h3>${hist.map(h => { const dt = new Date(h.d); return `<div class="gp"><span class="small muted">${dt.getMonth() + 1}/${dt.getDate()}</span><span>${KN[h.kind] || h.kind}（${h.g}年）</span><b style="color:${h.s >= 80 ? 'var(--ng)' : 'inherit'}">${h.s}てん</b></div>`; }).join('')}` : ''}
    <h3>💮 シールちょう（${learned.length}まい）</h3>
    ${learned.length ? `<div class="stickers">${learned.map(k => `<span>${k}</span>`).join('')}</div>` : '<p class="muted">かんじを おぼえると シールが もらえるよ！（クイズや かきとりで なんかいも せいかいしよう）</p>'}
    <p class="muted small mt">れんしゅうした かんじ：${tried.length}字</p>
  </div>`);
}

/* ============ せってい（おうちの方へ） ============ */
function settings() {
  const st = S.settings;
  const sw = (key, label, vi) => `<div class="set-item"><span>${label}<span class="vi">${vi}</span></span><button class="switch ${st[key] ? 'on' : ''}" data-act="sw" data-arg="${key}" aria-pressed="${!!st[key]}"></button></div>`;
  const ch = (key, opts, label, vi) => `<div class="set-item"><span>${label}<span class="vi">${vi}</span></span><div class="chips">${opts.map(([v, t]) => `<button class="chip ${st[key] === v ? 'on' : ''}" data-act="ch" data-arg="${key}:${v}">${t}</button>`).join('')}</div></div>`;
  screen('せってい', home, `
  <div class="card">
    <h2>おうちの方へ <span class="muted small">(Dành cho phụ huynh)</span></h2>
    <div class="set-item"><span>がくねん・はんい<span class="vi">Lớp & phạm vi chữ Hán đang học</span></span><button class="btn sm" data-act="range">${S.grade}年 ・ ${rangeLabel()} ▶</button></div>
    ${sw('sound', 'こうかおん', 'Âm thanh đúng/sai')}
    ${sw('voice', 'よみあげ（こえ）', 'Đọc to bằng giọng tiếng Nhật')}
    ${sw('numbers', 'かきじゅんの ばんごう', 'Hiện số thứ tự nét trên thẻ chữ')}
    ${ch('strict', [['easy', 'やさしい'], ['normal', 'ふつう'], ['hard', 'きびしい']], 'かく はんていの きびしさ', 'Mức chấm nét viết (bé lớp 1–2 nên để やさしい/ふつう)')}
    ${ch('qn', [[5, '5もん'], [10, '10もん'], [20, '20もん']], 'クイズの もんだいすう', 'Số câu mỗi lượt quiz')}
    ${ch('tn', [[5, '5もん'], [10, '10もん']], 'かきとりの もんだいすう', 'Số câu bài viết chính tả')}
    ${ch('goal', [[10, '10'], [20, '20'], [30, '30']], 'いちにちの もくひょう', 'Mục tiêu số câu mỗi ngày')}
    <div class="note mt">
      <b>Gợi ý dùng app (từ góc nhìn giáo viên tiểu học Nhật):</b><br>
      • Chữ Hán sắp xếp theo <b>学年別漢字配当表</b> (bảng phân bổ chính thức từ 2020, 1026 chữ). Âm đọc theo 常用漢字表.<br>
      • Mỗi chữ mới nên đi theo thứ tự: 📖 xem thẻ & thứ tự nét → ✏️ なぞる (tô) → うすい (nhìn mẫu mờ) → 見ないで (tự viết) → 🗣️/🔍 quiz → 📝 かきとり.<br>
      • Ở trường Nhật, học sinh <b>đọc</b> được chữ của lớp mình và <b>viết</b> được chữ lớp trước — nên cho bé ôn chữ lớp 1 song song.<br>
      • Mỗi ngày 10–15 phút đều đặn hiệu quả hơn học dồn. Lịch "がんばりカレンダー" giúp tạo thói quen.<br>
      • Dùng "じぶんで えらぶ" để chọn đúng các chữ bé đang học trên lớp tuần này (xem 漢字ドリル của bé).<br>
      • Trên iPad nên dùng Apple Pencil; app tự bỏ qua lòng bàn tay khi bút đang được dùng.
    </div>
    <div class="set-item mt"><span>💾 バックアップ<span class="vi">Sao lưu tiến độ (để chuyển sang icon まなびの へや hoặc máy khác)</span></span><button class="btn sm" data-act="backup">バックアップ</button></div>
    <div class="set-item mt"><span>きろくを けす<span class="vi">Xoá toàn bộ tiến độ học (không hoàn tác được)</span></span><button class="btn sm" style="color:var(--ng)" data-act="reset">リセット</button></div>
    <p class="muted small">データ: 学年別漢字配当表 (文部科学省) ・ 常用漢字表 ・ 筆順: <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noopener">KanjiVG</a> (CC BY-SA 3.0, Ulrich Apel) ・ フォント: Klee One</p>
  </div>`);
  on({
    range: () => rangePicker(settings),
    backup: () => window.Manabi ? Manabi.backup() : toast('Hãy kết nối mạng rồi thử lại.'),
    sw: key => { st[key] = !st[key]; save(); settings(); },
    ch: a => { const [key, v] = a.split(':'); st[key] = isNaN(+v) ? v : +v; save(); settings(); },
    reset: () => {
      if (confirm('きろくを ぜんぶ けしますか？\nXoá toàn bộ tiến độ học?')) {
        S.rec = {}; S.stars = 0; S.days = {}; S.history = []; save(); updateStars(); toast('リセットしました');
        settings();
      }
    },
  });
}

/* ============ ゲーム：かんじ レース ============ */
const RACE_DEF = { veh: 'car', color: '#ff5a5f', type: 'mix', speed: 'normal', n: 10, best: 0 };
const RCOL = ['#ff5a5f', '#4a90e2', '#ffc93c', '#2fb67c', '#b36ae2', '#ff8ac6'];
function raceCfg() { return (S.race = Object.assign({}, RACE_DEF, S.race || {})); }

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawVehicle(ctx, x, y, w, veh, color, tilt = 0) {
  const h = w * 1.8;
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
  ctx.fillStyle = 'rgba(0,0,0,.2)'; rr(ctx, -w / 2 + 4, -h / 2 + 6, w, h, w * .3); ctx.fill();
  if (veh === 'bike') {
    const bw = w * .5;
    ctx.fillStyle = '#222';
    rr(ctx, -bw * .3, -h / 2, bw * .6, h * .28, bw * .28); ctx.fill();
    rr(ctx, -bw * .3, h / 2 - h * .28, bw * .6, h * .28, bw * .28); ctx.fill();
    ctx.fillStyle = color; rr(ctx, -bw / 2, -h * .32, bw, h * .64, bw * .45); ctx.fill();
    ctx.strokeStyle = '#333'; ctx.lineWidth = Math.max(2, w * .08); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-w * .46, -h * .24); ctx.lineTo(w * .46, -h * .24); ctx.stroke();
    ctx.fillStyle = '#fff6a8'; ctx.beginPath(); ctx.arc(0, -h * .45, w * .09, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3b4a6b'; ctx.beginPath(); ctx.ellipse(0, h * .04, w * .36, h * .15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -h * .05, w * .22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = w * .07; ctx.stroke();
  } else {
    ctx.fillStyle = '#222';
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { rr(ctx, sx * w * .46 - w * .1, sy * h * .3 - h * .1, w * .2, h * .2, w * .05); ctx.fill(); }
    ctx.fillStyle = color; rr(ctx, -w / 2, -h / 2, w, h, w * .32); ctx.fill();
    ctx.fillStyle = '#bfe3ff'; rr(ctx, -w * .36, -h * .25, w * .72, h * .17, w * .1); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.28)'; rr(ctx, -w * .34, -h * .05, w * .68, h * .3, w * .12); ctx.fill();
    ctx.fillStyle = '#bfe3ff'; rr(ctx, -w * .32, h * .28, w * .64, h * .1, w * .06); ctx.fill();
    ctx.fillStyle = '#fff6a8'; rr(ctx, -w * .42, -h * .49, w * .22, h * .05, 3); ctx.fill(); rr(ctx, w * .2, -h * .49, w * .22, h * .05, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(-w * .07, -h * .47, w * .14, h * .2);
  }
  ctx.restore();
}

/* ---- ゲームの ルール：まとめテストを 1かい やると その日は あそべる。1つの ゲームは 1日 3かいまで ---- */
const GAME_MAX = 3;
const GAMES = [
  { id: 'race', icon: '🏎️', name: 'かんじ レース', desc: 'ただしい こたえの レーンを はしって ゴールを めざそう！', open: () => raceSetup() },
  { id: 'puzzle', icon: '🧩', name: 'かんじ パズル', desc: 'パーツを くみあわせて かんじを つくろう！（日＋月＝明）', open: () => puzzleStart() },
  { id: 'battle', icon: '👾', name: 'かんじ バトル', desc: 'かんじを かいて モンスターを やっつけよう！', open: () => battleStart() },
];
function gameDay() {
  const t = today();
  if (!S.gday || S.gday.d !== t) S.gday = { d: t, unlock: false, race: 0, puzzle: 0, battle: 0 };
  return S.gday;
}
const playsLeft = id => Math.max(0, GAME_MAX - (gameDay()[id] || 0));
function usePlay(id) {
  const g = gameDay();
  if (!g.unlock) { toast('🔒 まとめテストを やると あそべるよ'); gameHub(); return false; }
  if (playsLeft(id) <= 0) { toast('きょうは もう おしまい。また あした あそぼうね！'); gameHub(); return false; }
  g[id] = (g[id] || 0) + 1; save();
  return true;
}
function homeGameSub() {
  const g = gameDay();
  if (!g.unlock) return '🔒 まとめテストで ひらくよ';
  const n = GAMES.reduce((a, x) => a + playsLeft(x.id), 0);
  return n ? `きょう あと ${n}かい あそべる！` : 'きょうは おしまい。また あした！';
}
function gameHub() {
  const g = gameDay();
  const dots = id => '●'.repeat(playsLeft(id)) + '<span style="opacity:.25">' + '●'.repeat(GAME_MAX - playsLeft(id)) + '</span>';
  screen('ゲーム', home, `
  ${g.unlock ? `<div class="card game-ok">🎉 まとめテスト クリア！ きょうは ゲームで あそべるよ。<span class="muted small">（1つの ゲームは 1日 ${GAME_MAX}かいまで）</span></div>`
    : `<div class="card game-lock center"><div style="font-size:56px">🔒</div><h2>まとめテストを 1かい やると<br>ゲームで あそべるよ！</h2><p class="muted small">Mỗi ngày bé cần làm xong 1 bài まとめテスト thì mới mở khoá game.</p><button class="btn primary big" data-act="test">💯 まとめテストを する</button></div>`}
  <div class="game-list mt">${GAMES.map(x => {
    const left = playsLeft(x.id), dis = !g.unlock || left <= 0;
    return `<button class="game-card gc-${x.id} ${dis ? 'locked' : ''}" data-act="open" data-arg="${x.id}"><span class="gi">${x.icon}</span><div><b>${x.name}</b><span>${x.desc}</span><span class="plays">${g.unlock ? (left ? `のこり ${dots(x.id)}` : 'きょうは おしまい 🌙') : '🔒'}</span></div><span class="go">${dis ? '🔒' : '▶'}</span></button>`;
  }).join('')}</div>`);
  on({
    test: () => startQuiz('mix', pool(), gameHub),
    open: id => {
      if (!g.unlock) { toast('🔒 さきに まとめテストを やろう！'); return; }
      if (playsLeft(id) <= 0) { toast('きょうは もう おしまい。また あした あそぼうね！'); return; }
      GAMES.find(x => x.id === id).open();
    },
  });
}

function raceSetup() {
  const c = raceCfg();
  const chip = (key, val, label) => `<button class="chip ${c[key] === val ? 'on' : ''}" data-act="set" data-arg="${key}:${val}">${label}</button>`;
  screen('かんじ レース', gameHub, `
  <div class="card">
    <div class="veh-preview"><canvas id="vp"></canvas></div>
    <h3>のりもの</h3><div class="chips">${chip('veh', 'car', '🚗 くるま')}${chip('veh', 'bike', '🏍️ バイク')}</div>
    <h3>いろ</h3><div class="chips">${RCOL.map(col => `<button class="color-dot ${c.color === col ? 'on' : ''}" style="background:${col}" data-act="set" data-arg="color:${col}" aria-label="いろ"></button>`).join('')}</div>
    <h3>もんだい</h3><div class="chips">${chip('type', 'read', '🗣️ よみかた')}${chip('type', 'choose', '🔍 かんじ')}${chip('type', 'mix', '🎲 ミックス')}</div>
    <h3>スピード</h3><div class="chips">${chip('speed', 'slow', '🐢 ゆっくり')}${chip('speed', 'normal', '🚙 ふつう')}${chip('speed', 'fast', '🚀 はやい')}</div>
    <h3>コースの ながさ</h3><div class="chips">${[5, 10, 20].map(n => chip('n', n, `${n}もん`)).join('')}</div>
    <div class="note mt">🪙 ポイント 3 から スタート！<br>ただしい こたえの レーンを とおると <b>+1</b>、まちがえると ゲートに ぶつかって <b>−1</b>。<br>0 に なったら ゲームオーバー。さいごまで はしれば ゴール！🏁${c.best ? `<br>🏆 さいこう きろく：${c.best} ポイント` : ''}</div>
    <p class="muted small">もんだいの はんい：${S.grade}年 ・ ${rangeLabel()}（${pool().length}字）</p>
    <div class="row center mt"><button class="btn primary big" data-act="go">🏁 スタート！</button></div>
    <p class="muted small center">きょう あと ${playsLeft('race')}かい</p>
  </div>`);
  const vp = $('#vp'), d = Math.min(window.devicePixelRatio || 1, 2);
  vp.width = 220 * d; vp.height = 150 * d; vp.style.width = '220px'; vp.style.height = '150px';
  const x = vp.getContext('2d'); x.scale(d, d);
  x.fillStyle = '#5d6475'; x.fillRect(0, 0, 220, 150);
  x.fillStyle = '#fff'; for (let y = 0; y < 150; y += 36) { x.fillRect(70, y, 5, 18); x.fillRect(145, y, 5, 18); }
  drawVehicle(x, 110, 78, 44, c.veh, c.color);
  on({
    set: a => { const i = a.indexOf(':'); const k = a.slice(0, i), v = a.slice(i + 1); c[k] = (k === 'n') ? +v : v; save(); raceSetup(); },
    go: () => raceStart(),
  });
}

async function raceStart() {
  if (!usePlay('race')) return;
  const c = raceCfg(), list = pool();
  const ks = pickWeighted(list, Math.min(c.n, list.length));
  while (ks.length < c.n) ks.push(pick(list));
  const types = c.type === 'mix' ? ['read', 'choose', 'read', 'choose', 'strokes'] : [c.type];
  const qs = shuffle(ks).map(k => {
    const q = buildQuestion(pick(types), k);
    const wrong = shuffle(q.options.filter(o => o !== q.answer)).slice(0, 2);
    q.options = shuffle([q.answer, ...wrong]);
    return q;
  });
  try { if (document.fonts) await Promise.race([document.fonts.load('600 40px "Klee One"', '漢字'), sleep(1500)]); } catch (e) { /* */ }
  runRace(qs, c);
}

function runRace(qs, c) {
  screen('かんじ レース', raceSetup, `
  <div class="race">
    <div class="race-hud">
      <div class="r-pts" id="r-pts">🪙 3</div>
      <div class="r-prog"><div class="r-track"><i id="r-bar"></i><span class="r-dot" id="r-me" style="background:${c.color}"></span></div><span>🏁</span></div>
      <button class="icon-btn" data-act="pause" aria-label="ポーズ">⏸</button>
    </div>
    <div class="race-stage" id="r-stage">
      <canvas id="rc"></canvas>
      <div class="race-q" id="r-q"><div class="q-label">じゅんび は いい？</div><div class="q-word">よーい…</div></div>
      <div class="race-pop" id="r-pop"></div>
      <div class="race-over" id="r-over" hidden></div>
    </div>
    <div class="race-ctrl"><button class="btn big" data-act="left" aria-label="ひだり">◀</button><span class="muted small center">こたえの レーンを<br>タップしてね</span><button class="btn big" data-act="right" aria-label="みぎ">▶</button></div>
  </div>`);
  const stage = $('#r-stage'), cv = $('#rc'), ctx = cv.getContext('2d');
  const qEl = $('#r-q'), popEl = $('#r-pop'), overEl = $('#r-over');
  let W = 0, H = 0, roadX = 0, roadW = 0, laneW = 0, carY = 0, carW = 40;
  const T = { slow: 11, normal: 8, fast: 5.5 }[c.speed] || 8;
  const G = { pts: 3, qi: -1, lane: 1, x: 1, gates: [], cur: null, finish: null, scroll: 0, mul: 1, stopT: 0, boost: 0, shake: 0,
    state: 'run', ending: false, parts: [], res: [], spawnT: 1.2, last: 0, raf: 0, decor: [] };
  const resize = () => {
    const r = stage.getBoundingClientRect();
    W = r.width; H = r.height;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * d; cv.height = H * d; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(d, 0, 0, d, 0, 0);
    roadW = Math.min(W * .92, 560); roadX = (W - roadW) / 2; laneW = roadW / 3;
    carY = H * .84; carW = Math.min(laneW * .4, 56);
  };
  resize();
  for (let i = 0; i < 16; i++) G.decor.push({ y: Math.random() * (H + 160) - 80, side: i % 2, kind: pick(['tree', 'tree', 'tree', 'bush', 'flower', 'house']), off: Math.random() });
  const laneX = f => roadX + laneW * (f + .5);
  const speed = () => (carY + 80) / T;

  const updateHud = () => {
    const el = $('#r-pts'); el.textContent = `🪙 ${Math.max(0, G.pts)}`;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    const done = G.res.length / qs.length * 100;
    $('#r-bar').style.width = done + '%'; $('#r-me').style.left = done + '%';
  };
  const popMsg = (t, cls) => {
    popEl.textContent = t; popEl.className = 'race-pop ' + cls;
    requestAnimationFrame(() => popEl.classList.add('show'));
    clearTimeout(popMsg._t); popMsg._t = setTimeout(() => popEl.classList.remove('show'), 900);
  };
  const burst = (x, y, colors, n) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 220;
      G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: .9 + Math.random() * .5, c: pick(colors), r: 3 + Math.random() * 5 });
    }
  };

  const spawnNext = () => {
    G.qi++;
    if (G.qi >= qs.length) {
      G.finish = { y: -40, done: false };
      qEl.innerHTML = '<div class="q-label">さいごまで がんばったね！</div><div class="q-word">ゴールは もうすぐ 🏁</div>';
      return;
    }
    const q = qs[G.qi];
    const g = { y: -60, q, done: false, hit: -1, ans: q.options.indexOf(q.answer) };
    G.gates.push(g); G.cur = g;
    qEl.innerHTML = `<div class="q-num">${G.qi + 1} / ${qs.length}</div>${q.prompt}${q.type === 'choose' ? '<button class="btn sm ghost r-say" data-act="say">🔊</button>' : ''}`;
    qEl.classList.remove('pop'); void qEl.offsetWidth; qEl.classList.add('pop');
    if (q.type === 'choose') speak(q.say);
  };

  const resolveGate = () => {
    const g = G.cur; g.done = true; G.cur = null;
    g.hit = G.lane; g.ok = g.q.options[G.lane] === g.q.answer;
    mark(g.q.k, g.ok);
    G.res.push({ k: g.q.k, ok: g.ok });
    if (g.ok) {
      G.pts++; G.boost = .7; G.spawnT = 1.0;
      sfx('ok'); popMsg('せいかい！ +1', 'ok');
      burst(laneX(G.lane), g.y, ['#ffd34d', '#ff8a5c', '#2fb67c', '#4a90e2'], 22);
    } else {
      G.pts--; G.stopT = 1.0; G.shake = .6; G.spawnT = 2.4;
      sfx('crash'); popMsg('ざんねん… −1', 'ng');
      burst(laneX(G.lane), g.y, ['#f0525c', '#ffffff', '#8a8f9c'], 26);
      qEl.innerHTML = `<div class="q-label">こたえは…</div><div class="q-word">${g.q.explain}</div>`;
      if (navigator.vibrate) navigator.vibrate(150);
    }
    updateHud();
    if (G.pts <= 0) { G.ending = true; setTimeout(gameOver, 1300); }
  };

  const update = dt => {
    if (G.state !== 'run') return;
    if (G.stopT > 0 || G.ending) { G.stopT -= dt; G.mul = 0; } else G.mul = Math.min(1, G.mul + dt * 1.5);
    if (G.boost > 0) G.boost -= dt;
    const v = speed() * G.mul * (G.boost > 0 ? 1.7 : 1);
    G.scroll += v * dt;
    for (const d of G.decor) { d.y += v * dt; if (d.y > H + 80) { d.y -= H + 180; d.kind = pick(['tree', 'tree', 'bush', 'flower', 'house']); d.off = Math.random(); } }
    G.x += (G.lane - G.x) * Math.min(1, dt * 12);
    for (const g of G.gates) g.y += v * dt;
    if (G.cur && G.cur.y >= carY - carW * .9 - 4) resolveGate();
    G.gates = G.gates.filter(g => g.y < H + 140);
    if (!G.cur && !G.finish && !G.ending) { G.spawnT -= dt; if (G.spawnT <= 0) spawnNext(); }
    if (G.finish) {
      G.finish.y += v * dt;
      if (!G.finish.done && G.finish.y >= carY) { G.finish.done = true; goal(); }
    }
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 1.4);
  };
  const updateParts = dt => {
    for (const p of G.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; p.life -= dt; }
    G.parts = G.parts.filter(p => p.life > 0);
  };

  const drawDecor = d => {
    const space = roadX - 10;
    if (space < 34) return;
    const x = d.side ? roadX + roadW + 10 + d.off * (space - 30) + 15 : 15 + d.off * (space - 30);
    const y = d.y;
    if (d.kind === 'tree') {
      ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.beginPath(); ctx.ellipse(x + 4, y + 6, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4e9d3a'; ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#65b84a'; ctx.beginPath(); ctx.arc(x - 5, y - 5, 10, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'bush') {
      ctx.fillStyle = '#5aa832'; for (const [dx, dy] of [[-8, 0], [6, -3], [2, 6]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, 9, 0, Math.PI * 2); ctx.fill(); }
    } else if (d.kind === 'flower') {
      for (let i = 0; i < 5; i++) { ctx.fillStyle = ['#ff8ac6', '#fff', '#ffd34d'][i % 3]; ctx.beginPath(); ctx.arc(x + (i * 13 % 22) - 11, y + (i * 7 % 16) - 8, 4, 0, Math.PI * 2); ctx.fill(); }
    } else {
      ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fillRect(x - 14, y - 10, 34, 30);
      ctx.fillStyle = '#fff3e0'; ctx.fillRect(x - 17, y - 14, 34, 30);
      ctx.fillStyle = '#e8673a'; ctx.fillRect(x - 19, y - 16, 38, 14);
    }
  };
  const drawLabel = (q, opt, cx, cy, maxW, maxH) => {
    const text = q.suffix ? `${opt}${q.suffix}` : String(opt);
    const kanji = !!q.kanjiOpts;
    const fam = kanji ? '"Klee One", "Hiragino Mincho ProN", serif' : '"Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", sans-serif';
    const wgt = kanji ? 600 : 800;
    let size = kanji ? maxH * .78 : Math.min(maxH * .5, 28);
    ctx.font = `${wgt} ${size}px ${fam}`;
    const m = ctx.measureText(text).width;
    if (m > maxW) { size *= maxW / m; ctx.font = `${wgt} ${size}px ${fam}`; }
    ctx.fillStyle = '#2f3a56'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 1);
  };
  const drawGate = g => {
    const sh = Math.min(laneW * .62, 84), sw = laneW - 10;
    for (let i = 0; i < 3; i++) {
      const cx = laneX(i), top = g.y - sh - 12;
      let border = '#ff8a5c', fill = '#ffffff';
      if (g.done) {
        if (i === g.ans) { border = '#2fb67c'; fill = '#e2f7ec'; }
        else if (i === g.hit) { border = '#f0525c'; fill = '#fde6e7'; }
        else { border = '#c9ced8'; fill = '#f1f3f6'; }
      }
      ctx.fillStyle = '#3b4252'; ctx.fillRect(cx - sw / 2 + 6, top + sh - 2, 4, 14); ctx.fillRect(cx + sw / 2 - 10, top + sh - 2, 4, 14);
      ctx.fillStyle = 'rgba(0,0,0,.18)'; rr(ctx, cx - sw / 2 + 3, top + 4, sw, sh, 12); ctx.fill();
      ctx.fillStyle = fill; rr(ctx, cx - sw / 2, top, sw, sh, 12); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = border; ctx.stroke();
      drawLabel(g.q, g.q.options[i], cx, top + sh / 2, sw - 14, sh - 10);
      // バー（せいかいの レーンは ひらく）
      const open = g.done && g.ok && i === g.hit;
      const broken = g.done && !g.ok && i === g.hit;
      const by = g.y - 6, bx = cx - sw / 2;
      ctx.save();
      if (open) { ctx.translate(bx + 6, by + 6); ctx.rotate(-1.2); ctx.translate(-(bx + 6), -(by + 6)); }
      if (broken) { ctx.translate(cx, by + 6); ctx.rotate(.35); ctx.translate(-cx, -(by + 6)); ctx.globalAlpha = .7; }
      const seg = 14;
      for (let s = 0; s * seg < sw; s++) { ctx.fillStyle = s % 2 ? '#ffffff' : '#f0525c'; ctx.fillRect(bx + s * seg, by, Math.min(seg, sw - s * seg), 12); }
      ctx.restore();
    }
  };
  const drawFinish = f => {
    const sq = laneW / 6;
    for (let r = 0; r < 2; r++) for (let i = 0; i < 18; i++) { ctx.fillStyle = (i + r) % 2 ? '#222' : '#fff'; ctx.fillRect(roadX + i * sq, f.y - sq * 2 + r * sq, sq, sq); }
    ctx.fillStyle = '#ff8a5c'; rr(ctx, W / 2 - 70, f.y - sq * 2 - 46, 140, 38, 12); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 22px "Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏁 ゴール', W / 2, f.y - sq * 2 - 27);
  };
  const draw = () => {
    ctx.save();
    if (G.shake > 0) ctx.translate((Math.random() - .5) * 16 * G.shake, (Math.random() - .5) * 10 * G.shake);
    ctx.fillStyle = '#8fd16f'; ctx.fillRect(-20, -20, W + 40, H + 40);
    const sp = 70, off = G.scroll % (sp * 2);
    ctx.fillStyle = '#84c865'; for (let y = -sp * 2 + off; y < H; y += sp * 2) ctx.fillRect(-20, y, W + 40, sp);
    for (const d of G.decor) drawDecor(d);
    ctx.fillStyle = '#5d6475'; ctx.fillRect(roadX, -20, roadW, H + 40);
    const cb = 22, co = G.scroll % (cb * 2);
    for (let i = 0, y = -cb * 2 + co; y < H + cb; i++, y += cb) {
      ctx.fillStyle = i % 2 ? '#ffffff' : '#f0525c';
      ctx.fillRect(roadX - 7, y, 7, cb); ctx.fillRect(roadX + roadW, y, 7, cb);
    }
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(roadX + laneW * G.lane, 0, laneW, H);
    const dl = 34, dof = G.scroll % (dl * 2);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 1; i < 3; i++) for (let y = -dl * 2 + dof; y < H; y += dl * 2) ctx.fillRect(roadX + laneW * i - 2.5, y, 5, dl);
    if (G.boost > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) { const x = laneX(G.x) + (Math.random() - .5) * laneW; const y = carY + 20 + Math.random() * 60; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 30); ctx.stroke(); }
    }
    for (const g of G.gates) drawGate(g);
    if (G.finish) drawFinish(G.finish);
    drawVehicle(ctx, laneX(G.x), carY, carW, c.veh, c.color, (G.lane - G.x) * .35);
    for (const p of G.parts) { ctx.globalAlpha = Math.min(1, p.life); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.restore();
  };
  const loop = t => {
    const dt = Math.min(.05, (t - (G.last || t)) / 1000); G.last = t;
    update(dt); updateParts(dt); draw();
    G.raf = requestAnimationFrame(loop);
  };

  const setLane = l => { if (G.state !== 'run' || G.ending) return; G.lane = Math.max(0, Math.min(2, l)); };
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); setLane(Math.floor((e.clientX - r.left - roadX) / laneW)); });
  cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  const onKey = e => {
    if (e.key === 'ArrowLeft') setLane(G.lane - 1);
    else if (e.key === 'ArrowRight') setLane(G.lane + 1);
    else if (['1', '2', '3'].includes(e.key)) setLane(+e.key - 1);
    else if (e.key === ' ' || e.key === 'Escape') pause();
  };
  const onResize = () => resize();
  const onVis = () => { if (document.hidden && G.state === 'run') pause(); };
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  cleanup.push(() => {
    cancelAnimationFrame(G.raf);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVis);
  });

  const pause = () => {
    if (G.state === 'run') {
      G.state = 'pause';
      overEl.hidden = false;
      overEl.innerHTML = `<div class="card pop"><div style="font-size:54px">⏸</div><h2>ひとやすみ</h2>
        <div class="row center mt"><button class="btn primary big" data-act="resume">▶ つづける</button></div>
        <div class="row center mt"><button class="btn ghost" data-act="setup">やめる</button></div></div>`;
    } else if (G.state === 'pause') { G.state = 'run'; overEl.hidden = true; }
  };
  const missList = () => [...new Set(G.res.filter(r => !r.ok).map(r => r.k))];
  const finishCard = (head, body) => {
    const miss = missList();
    overEl.hidden = false;
    overEl.innerHTML = `<div class="card pop">${head}${body}
      ${miss.length ? `<h3>まちがえた かんじ</h3><div class="miss-list">${miss.map(k => `<button data-act="card" data-arg="${k}">${k}</button>`).join('')}</div>` : ''}
      <div class="row center mt"><button class="btn primary" data-act="again">🔄 もういちど</button>${miss.length ? '<button class="btn" data-act="practice">✏️ れんしゅう</button>' : ''}</div>
      <div class="row center mt"><button class="btn ghost sm" data-act="setup">⚙️ せってい</button><button class="btn ghost sm" data-act="home">🏠 ホーム</button></div></div>`;
  };
  const record = pts => {
    S.history.push({ d: Date.now(), kind: 'race', g: S.grade, s: Math.round(G.res.filter(r => r.ok).length / qs.length * 100) });
    if (S.history.length > 200) S.history = S.history.slice(-200);
    save();
  };
  const goal = () => {
    G.state = 'end';
    const okN = G.res.filter(r => r.ok).length;
    const perfect = okN === qs.length;
    const newBest = G.pts > (c.best || 0);
    if (newBest) c.best = G.pts;
    addStars(G.pts);
    record();
    sfx('fanfare');
    burst(W / 2, H * .5, ['#ffd34d', '#ff8a5c', '#2fb67c', '#4a90e2', '#ff8ac6'], 60);
    qEl.innerHTML = '<div class="q-word">🏁 ゴール！</div>';
    setTimeout(() => finishCard(
      `<div style="font-size:64px">${perfect ? '🏆' : okN >= qs.length * .7 ? '🥇' : '🥈'}</div><h2>${perfect ? 'パーフェクト ゴール！' : 'ゴール！ よく がんばったね！'}</h2>`,
      `<div class="score">🪙 ${G.pts}</div><p class="muted">${qs.length}もん中 ${okN}もん せいかい ・ ⭐+${G.pts}${newBest ? '<br><b style="color:var(--ng)">🎉 しんきろく！</b>' : ''}</p>`), 1200);
  };
  const gameOver = () => {
    G.state = 'end';
    record();
    sfx('ng');
    const left = qs.length - G.res.length;
    finishCard(`<div style="font-size:64px">💥</div><h2>ゲームオーバー</h2>`,
      `<p>${left > 0 ? `ゴールまで あと <b>${left}</b>もん だったよ！` : ''}<br>まちがえた かんじを れんしゅうして もういちど チャレンジ！</p>`);
  };

  on({
    left: () => setLane(G.lane - 1),
    right: () => setLane(G.lane + 1),
    pause, resume: pause,
    say: () => { if (G.cur) speak(G.cur.q.say); },
    again: () => raceStart(),
    setup: () => raceSetup(),
    home: () => home(),
    card: k => { const m = missList(); cardView(m, m.indexOf(k), raceSetup); },
    practice: () => { const m = missList(); practice(m, m[0], raceSetup); },
  });
  updateHud();
  G.raf = requestAnimationFrame(loop);
}

/* ============ ゲーム：かんじ パズル（ぶひんを くみあわせる） ============ */
const KP = window.KPARTS || {};
function partBBox(k, idxs) {
  const s = strokeSamples(k);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const i of idxs) for (const p of s[i].pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1 };
}
function partSvg(k, idxs) {
  const b = partBBox(k, idxs), ps = KS(k);
  const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 20) + 16;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return `<svg viewBox="${(cx - size / 2).toFixed(1)} ${(cy - size / 2).toFixed(1)} ${size.toFixed(1)} ${size.toFixed(1)}"><g fill="none" stroke="#2f3a56" stroke-width="5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round">${idxs.map(i => `<path d="${ps[i]}" vector-effect="non-scaling-stroke"/>`).join('')}</g></svg>`;
}
async function puzzleStart() {
  if (!usePlay('puzzle')) return;
  let cand = pool().filter(k => KP[k]);
  for (let g = S.grade; g >= 1 && cand.length < 8; g--) cand = [...new Set(cand.concat(GRADES[g].filter(k => KP[k])))];
  const ks = pickWeighted(cand, Math.min(8, cand.length));
  const gs = new Set(ks.map(k => INFO[k].g));
  const src = ALL.filter(k => KP[k] && gs.has(INFO[k].g));
  try { await needStrokes(ks.concat(src)); } catch (e) { return; }
  runPuzzle({ ks, i: 0, perfect: 0, res: [], src });
}
function runPuzzle(P) {
  const k = P.ks[P.i], parts = KP[k];
  const w = parseWord(pick(INFO[k].w));
  const used = new Set(parts.map(p => p[0]));
  const dis = [];
  let guard = 0;
  while (dis.length < Math.max(2, 6 - parts.length) && guard++ < 300) {
    const s = pick(P.src); if (s === k) continue;
    const pp = pick(KP[s]); if (used.has(pp[0])) continue;
    used.add(pp[0]); dis.push({ el: pp[0], k: s, idx: pp[1], ok: false });
  }
  const tiles = shuffle(parts.map(p => ({ el: p[0], k, idx: p[1], ok: true })).concat(dis));
  const placed = parts.map(() => false);
  let miss = 0, finished = false;
  screen('かんじ パズル', gameHub, `
  <div class="qhead"><div class="bar"><i style="width:${P.i / P.ks.length * 100}%"></i></div><div class="cnt">${P.i + 1} / ${P.ks.length}</div><div class="cnt">💮 ${P.perfect}</div></div>
  <div class="puzzle">
    <div class="card qbox pz-q"><div class="q-label">パーツを えらんで □の かんじを つくろう</div><div class="q-word" id="pz-word">${renderWord(w, { target: k, ruby: 'none', blank: true })}</div><button class="btn sm ghost" data-act="say">🔊 きく</button></div>
    <div class="pz-main">
      <div class="pz-board"><svg viewBox="0 0 109 109">${GRID_SVG}<g id="pz-ghost"></g><g id="pz-slots"></g><g id="pz-placed" fill="none" stroke="#2f3a56" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"></g></svg><div class="w-stamp" id="pz-stamp"></div></div>
      <div>
        <div class="pz-tiles">${tiles.map((t, j) => `<button class="pz-tile" data-act="tile" data-arg="${j}">${partSvg(t.k, t.idx)}</button>`).join('')}</div>
        <div class="tools"><button class="btn" data-act="hint">💡 ヒント</button></div>
        <div id="after"></div>
      </div>
    </div>
  </div>`);
  // ばしょの ヒント（てんせんの わく）
  const slots = $('#pz-slots');
  parts.forEach((p, j) => {
    const b = partBBox(k, p[1]);
    svgEl('rect', { x: b.x0 - 4, y: b.y0 - 4, width: b.x1 - b.x0 + 8, height: b.y1 - b.y0 + 8, rx: 4, class: 'pz-slot', id: 'pz-s' + j }, slots);
  });
  setTimeout(() => speak(wordReading(w)), 300);
  const place = j => {
    placed[j] = true;
    const r = $('#pz-s' + j); if (r) r.classList.add('filled');
    const g = $('#pz-placed');
    parts[j][1].forEach((si, n) => {
      const p = svgEl('path', { d: KS(k)[si] }, g);
      const L = p.getTotalLength();
      p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L;
      p.getBoundingClientRect();
      p.style.transition = `stroke-dashoffset .35s linear ${n * .12}s`;
      p.style.strokeDashoffset = '0';
    });
  };
  const complete = () => {
    finished = true;
    const ok = miss === 0;
    if (ok) P.perfect++;
    P.res.push({ k, ok });
    mark(k, ok);
    sfx(ok ? 'fanfare' : 'ok');
    const st = $('#pz-stamp'); st.textContent = ok ? '◎' : '○'; st.classList.add('show');
    $('#pz-word').innerHTML = renderWord(w, { target: k, ruby: 'all', hl: true });
    speak(wordReading(w));
    const pz = parts.map(p => p[0]).join(' ＋ ');
    $('#after').innerHTML = `<div class="card explain pop mt"><div class="kk">${k}</div><div style="flex:1"><b style="font-size:20px">${esc(pz)} ＝ ${k}</b><div class="muted small">${ok ? 'かんぺき！ 💮' : 'できたね！'}</div></div><button class="btn primary" data-act="next">${P.i < P.ks.length - 1 ? 'つぎへ ▶' : 'けっか ▶'}</button></div>`;
  };
  on({
    say: () => speak(wordReading(w)),
    hint: () => {
      if (finished) return;
      miss++;
      const g = $('#pz-ghost'); g.innerHTML = KS(k).map(d => `<path d="${d}" fill="none" stroke="#dfe5ee" stroke-width="5" stroke-linecap="round"/>`).join('');
      setTimeout(() => { g.innerHTML = ''; }, 1600);
    },
    tile: (j, btn) => {
      if (finished || btn.disabled) return;
      const t = tiles[+j];
      const slot = t.ok ? parts.findIndex((p, x) => !placed[x] && p[0] === t.el) : -1;
      if (slot >= 0) {
        btn.disabled = true; btn.classList.add('used');
        sfx('stroke'); place(slot);
        if (placed.every(Boolean)) setTimeout(complete, 500);
      } else {
        miss++; btn.disabled = true; btn.classList.add('wrong', 'shake');
        sfx('ng');
      }
    },
    next: () => { if (P.i < P.ks.length - 1) { P.i++; runPuzzle(P); } else puzzleResult(P); },
  });
}
function puzzleResult(P) {
  const pts = Math.round(P.perfect / P.ks.length * 100);
  if (!P.saved) { P.saved = true; addStars(P.perfect); S.history.push({ d: Date.now(), kind: 'puzzle', g: S.grade, s: pts }); save(); }
  const ng = P.res.filter(r => !r.ok).map(r => r.k);
  screen('かんじ パズル', gameHub, `
  <div class="card result">
    ${hanamaruSvg(pts >= 80)}
    <div class="score">💮 ${P.perfect}<small style="font-size:22px"> / ${P.ks.length}</small></div>
    <p style="font-size:20px;font-weight:800">${pts === 100 ? 'パズル マスター！' : pts >= 60 ? 'よく できました！' : 'パーツを よく 見てみよう！'}</p>
    <p class="muted">⭐+${P.perfect}</p>
    <div class="miss-list">${P.ks.map((k, i) => `<button data-act="card" data-arg="${i}" style="border-color:${P.res[i].ok ? 'var(--ok)' : 'var(--ng)'};background:${P.res[i].ok ? 'var(--ok-bg)' : 'var(--ng-bg)'}">${k}</button>`).join('')}</div>
    ${ng.length ? '<div class="row center mt"><button class="btn primary" data-act="practice">✏️ かいて れんしゅう</button></div>' : ''}
    <div class="row center mt"><button class="btn" data-act="again">🔄 もういちど（あと ${playsLeft('puzzle')}かい）</button><button class="btn ghost" data-act="hub">🎮 ゲーム</button></div>
  </div>`);
  if (pts >= 80) sfx('fanfare');
  drawIn(main.querySelector('.hanamaru'));
  on({
    card: i => cardView(P.ks, +i, () => puzzleResult(P)),
    practice: () => practice(ng, ng[0], () => puzzleResult(P)),
    again: () => puzzleStart(),
    hub: () => gameHub(),
  });
}

/* ============ ゲーム：かんじ バトル（かいて こうげき） ============ */
const MONSTERS = [
  { name: 'プルプル', color: '#7ed957', hp: 3, kind: 0 },
  { name: 'ゆうれい ポン', color: '#a98bff', hp: 4, kind: 1 },
  { name: 'ボス ドラゴン', color: '#ff6b6b', hp: 6, kind: 2, boss: true },
];
function monsterSvg(m) {
  const c = m.color;
  return `<svg viewBox="0 0 120 120">
    ${m.boss ? '<path d="M30 40 L18 6 L48 30Z M90 40 L102 6 L72 30Z" fill="#ffd34d" stroke="#e8a400" stroke-width="2"/>' : ''}
    ${m.kind === 1 ? '<line x1="60" y1="28" x2="60" y2="10" stroke="#5c4aa8" stroke-width="3"/><circle cx="60" cy="9" r="6" fill="#ffd34d"/>' : ''}
    <path d="M12 106 Q6 28 60 24 Q114 28 108 106 Q96 97 84 106 Q72 97 60 106 Q48 97 36 106 Q24 97 12 106Z" fill="${c}"/>
    <ellipse cx="42" cy="40" rx="18" ry="7" fill="#fff" opacity=".35"/>
    <g class="eyes"><circle cx="44" cy="60" r="11" fill="#fff"/><circle cx="76" cy="60" r="11" fill="#fff"/>
    <circle cx="46" cy="62" r="5.5" fill="#2f3a56"/><circle cx="78" cy="62" r="5.5" fill="#2f3a56"/>
    <circle cx="48" cy="59" r="2" fill="#fff"/><circle cx="80" cy="59" r="2" fill="#fff"/></g>
    ${m.boss ? '<path d="M34 46 L54 52 M86 46 L66 52" stroke="#2f3a56" stroke-width="4" stroke-linecap="round"/>' : ''}
    <ellipse cx="30" cy="78" rx="7" ry="4" fill="#ff8ac6" opacity=".6"/><ellipse cx="90" cy="78" rx="7" ry="4" fill="#ff8ac6" opacity=".6"/>
    <path d="M48 80 Q60 ${m.boss ? 72 : 90} 72 80" stroke="#2f3a56" stroke-width="3.5" fill="none" stroke-linecap="round"/>
    ${m.boss ? '<path d="M52 77 L55 84 L58 77Z M62 77 L65 84 L68 77Z" fill="#fff"/>' : ''}
  </svg>`;
}
async function battleStart() {
  if (!usePlay('battle')) return;
  const list = pool();
  const n = 16;
  let ks = pickWeighted(list, Math.min(n, list.length));
  while (ks.length < n) ks = ks.concat(shuffle(list)).slice(0, n);
  try { await needStrokes(ks); } catch (e) { return; }
  const B = { ks, qi: 0, mi: 0, hp: MONSTERS[0].hp, hearts: 3, res: [], intro: true };
  runBattle(B);
}
function runBattle(B) {
  const m = MONSTERS[B.mi];
  const k = B.ks[B.qi % B.ks.length];
  const w = parseWord(pick(INFO[k].w));
  let finished = false;
  screen('かんじ バトル', gameHub, `
  <div class="battle">
    <div class="card b-top">
      <div class="b-mon-wrap"><div class="b-mon ${B.intro ? 'appear' : ''}" id="mon">${monsterSvg(m)}</div><div class="b-dmg" id="dmg"></div></div>
      <div class="b-info">
        <div class="b-stage">ステージ ${B.mi + 1} / ${MONSTERS.length}</div>
        <div class="b-name">${m.boss ? '👑 ' : ''}${m.name}</div>
        <div class="b-hp"><i id="hpbar" style="width:${B.hp / m.hp * 100}%"></i></div>
        <div class="small muted">HP <span id="hptxt">${B.hp}</span> / ${m.hp}</div>
        <div class="b-hearts" id="hearts">${'❤️'.repeat(B.hearts)}${'🤍'.repeat(3 - B.hearts)}</div>
      </div>
    </div>
    <div class="card qbox b-q"><div class="q-label">□の かんじを かいて こうげき！</div><div class="q-word">${renderWord(w, { target: k, ruby: 'auto', blank: true })}</div><button class="btn sm ghost" data-act="say">🔊</button></div>
    <div id="wbox"></div>
    <div class="tools" id="btools">
      <button class="btn" data-act="clear">🧽 けす</button>
      <button class="btn" data-act="hint">💡 ヒント</button>
      <button class="btn ghost" data-act="giveup">🤔 わからない</button>
    </div>
    <div id="after"></div>
  </div>`);
  const writer = new Writer($('#wbox'), k, { mode: 'blind', onDone: r => attack(r.miss) });
  cleanup.push(() => writer.destroy());
  setTimeout(() => speak(wordReading(w)), 400);
  const mon = $('#mon');
  const anim = cls => { mon.classList.remove('appear', 'hit', 'lunge'); void mon.offsetWidth; mon.classList.add(cls); };
  const dmgPop = (t, cls) => { const d = $('#dmg'); d.textContent = t; d.className = 'b-dmg ' + cls; void d.offsetWidth; d.classList.add('show'); };
  if (B.intro) { B.intro = false; setTimeout(() => dmgPop(m.boss ? '⚠️ ボス しゅつげん！' : 'あらわれた！', 'intro'), 150); }
  const hurt = () => {
    B.hearts--;
    anim('lunge');
    setTimeout(() => { document.body.classList.add('hurt'); setTimeout(() => document.body.classList.remove('hurt'), 350); sfx('crash'); }, 250);
    $('#hearts').innerHTML = '❤️'.repeat(Math.max(0, B.hearts)) + '🤍'.repeat(3 - Math.max(0, B.hearts));
  };
  const nextBtn = (msg) => {
    $('#btools').hidden = true;
    $('#after').innerHTML = `<div class="card explain pop mt"><div class="kk">${k}</div><div style="flex:1;font-family:var(--kanji-font);font-size:22px"><ruby>${esc(wordText(w))}<rt>${esc(wordReading(w))}</rt></ruby><div class="muted small" style="font-family:var(--ui-font)">${msg}</div></div><button class="btn primary" data-act="next">つぎへ ▶</button></div>`;
  };
  const attack = miss => {
    if (finished) return; finished = true;
    const dmg = miss === 0 ? 3 : miss <= 2 ? 2 : 1;
    const ok = miss <= 3;
    B.res.push({ k, ok });
    mark(k, ok);
    rec(k).w = (rec(k).w || 0) + (ok ? 1 : 0); save();
    B.hp = Math.max(0, B.hp - dmg);
    sfx('ok');
    setTimeout(() => {
      anim('hit');
      dmgPop(`−${dmg}${miss === 0 ? ' クリティカル！' : ''}`, miss === 0 ? 'crit' : '');
      $('#hpbar').style.width = (B.hp / m.hp * 100) + '%';
      $('#hptxt').textContent = B.hp;
      if (B.hp > 0 && miss >= 6) setTimeout(hurt, 700);
    }, 200);
    writer.stamp(miss === 0 ? '◎' : miss <= 2 ? '○' : '△', miss <= 2 ? '' : '#4a90e2');
    if (miss > 2) writer.showModel();
    setTimeout(() => {
      if (B.hp <= 0) {
        anim('defeat'); mon.classList.add('defeat');
        sfx('fanfare');
        nextBtn(`${m.name}を やっつけた！ 🎉`);
      } else if (B.hearts <= 0) {
        nextBtn('ハートが なくなっちゃった…');
      } else {
        nextBtn(miss === 0 ? 'かんぺきな こうげき！' : miss <= 2 ? 'いい こうげき！' : 'おてほんを 見て おぼえよう');
      }
    }, miss >= 6 && B.hp > 0 ? 1500 : 900);
  };
  const giveup = () => {
    if (finished) return; finished = true;
    B.res.push({ k, ok: false });
    mark(k, false);
    writer.reset(); writer.showModel(); writer.playOrder();
    writer.stamp('×', '#4a90e2');
    hurt();
    setTimeout(() => nextBtn(B.hearts <= 0 ? 'ハートが なくなっちゃった…' : 'こたえを 見て おぼえよう'), 600);
  };
  on({
    say: () => speak(wordReading(w)),
    clear: () => writer.reset(),
    hint: () => writer.showHint(writer.cur, true),
    giveup,
    next: () => {
      B.qi++;
      if (B.hearts <= 0) return battleEnd(B, false);
      if (B.hp <= 0) {
        if (B.mi >= MONSTERS.length - 1) return battleEnd(B, true);
        B.mi++; B.hp = MONSTERS[B.mi].hp; B.intro = true;
      }
      runBattle(B);
    },
  });
}
function battleEnd(B, win) {
  const okN = B.res.filter(r => r.ok).length;
  const bonus = win ? 3 + B.hearts * 2 : 0;
  if (!B.saved) { B.saved = true; if (bonus) addStars(bonus); S.history.push({ d: Date.now(), kind: 'battle', g: S.grade, s: Math.round(okN / Math.max(1, B.res.length) * 100) }); save(); }
  const ng = [...new Set(B.res.filter(r => !r.ok).map(r => r.k))];
  screen('かんじ バトル', gameHub, `
  <div class="card result">
    <div style="font-size:72px">${win ? '🏆' : '💫'}</div>
    <h2>${win ? 'ぜんぶ やっつけた！ かんじ ゆうしゃ！' : 'まけちゃった…'}</h2>
    <p class="muted">かいた かんじ ${B.res.length}こ ・ せいかい ${okN}こ${win ? ` ・ のこりハート ${'❤️'.repeat(B.hearts)} ・ ⭐+${bonus}` : ''}</p>
    ${win ? '' : '<p>にがてな かんじを れんしゅうして リベンジ しよう！</p>'}
    ${ng.length ? `<h3>まちがえた かんじ</h3><div class="miss-list">${ng.map(k => `<button data-act="card" data-arg="${k}">${k}</button>`).join('')}</div><div class="row center mt"><button class="btn primary" data-act="practice">✏️ れんしゅう</button></div>` : ''}
    <div class="row center mt"><button class="btn" data-act="again">🔄 もういちど（あと ${playsLeft('battle')}かい）</button><button class="btn ghost" data-act="hub">🎮 ゲーム</button></div>
  </div>`);
  if (win) sfx('fanfare');
  on({
    card: k => cardView(ng, ng.indexOf(k), () => battleEnd(B, win)),
    practice: () => practice(ng, ng[0], () => battleEnd(B, win)),
    again: () => battleStart(),
    hub: () => gameHub(),
  });
}

/* ============ はじまり ============ */
updateStars();
initVoice();
home();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
}
