// 水平線（A）と潮（E）の欄。記事の写真はほかのサイトのものなので、読み取りの要らない 2D の canvas で描く
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const HORIZON = 0.56; // 画面のどこに水平線を引くか

const photos = new Map();
function photo(src) {
  if (!src) return Promise.resolve(null);
  if (!photos.has(src)) {
    if (photos.size > 40) photos.delete(photos.keys().next().value);
    photos.set(src, new Promise((done) => {
      const i = new Image();
      const timer = setTimeout(() => done(null), 8000);
      i.referrerPolicy = 'no-referrer';
      i.onload = () => { clearTimeout(timer); done(i.naturalWidth > 1 ? i : null); };
      i.onerror = () => { clearTimeout(timer); photos.delete(src); done(null); };
      i.src = src;
    }));
  }
  return photos.get(src);
}

// 写真のない記事：出た時刻の空
const SKIES = [
  [5, ['#141a2c', '#3a3a52', '#b98a78']],
  [9, ['#24405e', '#5c7f9b', '#d6cdbd']],
  [16, ['#2a2f48', '#7a5f68', '#d9966a']],
  [19, ['#070a14', '#111a2e', '#2c3850']],
];
function sky(ctx, w, h, iso) {
  const t = new Date(iso || Date.now()), hour = Number.isNaN(+t) ? 20 : t.getHours() + t.getMinutes() / 60;
  const [, c] = [...SKIES].reverse().find(([from]) => hour >= from) || SKIES[3];
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, c[0]); g.addColorStop(0.6, c[1]); g.addColorStop(1, c[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const x = w * 0.74, y = h * 0.3, r = w * 0.055; // 月（昼は日）
  const m = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 6);
  m.addColorStop(0, 'rgba(255,246,230,.22)'); m.addColorStop(1, 'rgba(255,246,230,0)');
  ctx.fillStyle = m; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,248,236,.92)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
}

// ことばの途中で切らずに、見出しを行に分ける
const words = globalThis.Intl?.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
export function wrap(text, width, measure, max = 4) {
  const parts = words ? [...words.segment(text)].map((s) => s.segment) : [...text];
  const units = [];
  for (const p of parts) {
    const last = units.length - 1;
    // 行の頭に置けない文字は前に、行の終わりに置けない文字は次につける
    if (last >= 0 && (/^[、。，．・：；！？!?」』】）)〕》％%ーぁぃぅぇぉっゃゅょァィゥェォッャュョ]/.test(p) || /[「『【（(〔《]$/.test(units[last]))) units[last] += p;
    else units.push(p);
  }
  const lines = [''];
  for (const u of units) {
    if (measure(lines.at(-1) + u) <= width) { lines[lines.length - 1] += u; continue; }
    if (measure(u) <= width) { lines.push(u.trimStart()); continue; }
    for (const ch of u) measure(lines.at(-1) + ch) <= width ? (lines[lines.length - 1] += ch) : lines.push(ch);
  }
  const out = lines.filter(Boolean);
  if (out.length <= max) return out;
  const cut = out.slice(0, max);
  while (cut[max - 1] && measure(`${cut[max - 1]}…`) > width) cut[max - 1] = cut[max - 1].slice(0, -1);
  cut[max - 1] += '…';
  return cut;
}

/** 水平線：root に、上は写真と見出し、下はそれが映る水面を描く
 *  items: [{ id, title, image, publishedAt }]、onChange(i)、onEdge(±1)、isLive() */
export function horizon(root, items, { index = 0, scale = 1, font, onChange, onEdge, isLive }) {
  const cv = root.querySelector('canvas'), ctx = cv.getContext('2d', { alpha: false });
  const comp = document.createElement('canvas'), cc = comp.getContext('2d', { alpha: false });
  let i = clamp(index, 0, items.length - 1), W = 0, H = 0, dpr = 1, hz = 0, ground = '#000', shade = null;
  let shots = new Map(); // 記事の番号 → 上半分の絵
  let next = null, p = 0, anim = null, dirty = true, drop = null, raf = 0;

  function paint(n, img) {
    const c = document.createElement('canvas'); c.width = W; c.height = hz;
    const x = c.getContext('2d', { alpha: false }), a = items[n];
    if (img) {
      const s = Math.max(W / img.naturalWidth, hz / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, (W - w) / 2, (hz - h) * 0.35, w, h);
    } else sky(x, W, hz, a.publishedAt);
    const g = x.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, 'rgba(0,0,0,.18)'); g.addColorStop(0.3, 'rgba(0,0,0,.04)'); g.addColorStop(0.55, 'rgba(0,0,0,.34)'); g.addColorStop(1, 'rgba(0,0,0,.8)');
    x.fillStyle = g; x.fillRect(0, 0, W, hz);
    let size = 27 * scale * dpr, lines;
    const pad = 20 * dpr, set = (max) => { x.font = `600 ${size}px ${font}`; lines = wrap(a.title, W - pad * 2, (t) => x.measureText(t).width, max); };
    set(9); if (lines.length > 3) { size *= 0.86; set(4); }
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 14 * dpr;
    lines.forEach((t, k) => x.fillText(t, pad, hz - 20 * dpr - (lines.length - 1 - k) * size * 1.45));
    return c;
  }
  async function shot(n) {
    if (n < 0 || n >= items.length || shots.has(n)) return;
    const mine = shots, w = W;
    mine.set(n, paint(n, null)); // 写真が届くまでは空
    const img = await photo(items[n].image);
    if (img && mine === shots && mine.has(n) && w === W) { mine.set(n, paint(n, img)); dirty = true; kick(); }
  }
  function near() { for (const n of shots.keys()) if (Math.abs(n - i) > 2) shots.delete(n); shot(i); shot(i + 1); shot(i - 1); }

  function fit() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (!w || !h || (w === W && h === H)) return;
    W = cv.width = w; H = cv.height = h; hz = Math.round(H * HORIZON); comp.width = W; comp.height = hz;
    ground = getComputedStyle(root).backgroundColor;
    shade = ctx.createLinearGradient(0, hz, 0, H);
    const rgb = (ground.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).join(',');
    for (const [at, k] of [[0, 0.24], [0.35, 0.52], [0.75, 0.86], [1, 1]]) shade.addColorStop(at, `rgba(${rgb},${k})`);
    shots = new Map(); dirty = true; near(); kick();
  }

  function compose() {
    const a = shots.get(i); if (!a) return;
    cc.globalAlpha = 1;
    const b = next != null && shots.get(next), k = ease(clamp(p, 0, 1)), dir = next > i ? 1 : -1;
    cc.drawImage(a, b ? -dir * k * 26 * dpr : 0, 0);
    if (b) { cc.globalAlpha = k; cc.drawImage(b, dir * (1 - k) * 26 * dpr, 0); cc.globalAlpha = 1; }
    dirty = false;
  }

  function draw(now) {
    const t = still.matches ? 1 : now / 1000, stir = next != null ? Math.sin(clamp(p, 0, 1) * Math.PI) : 0;
    if (dirty || next != null) compose();
    ctx.drawImage(comp, 0, 0);
    // 水面：上の絵を逆さにして、細い帯ごとに少しずつずらす（遠くは細かく、手前は大きく）
    const step = Math.max(1, Math.round(1.4 * dpr)), depth = H - hz, age = drop ? t - drop.t : 9;
    for (let y = 0; y < depth; y += step) {
      const d = y / depth, far = Math.pow(d + 0.02, 0.6);
      const amp = (1.1 + d * 9) * dpr * (1 + stir * 2.2);
      let off = (Math.sin(far * 84 - t * 2.1) * 0.5 + Math.sin(far * 171 + t * 1.5) * 0.36 + Math.sin(far * 41 - t * 0.8) * 0.26) * amp;
      if (age < 3.2) { const r = Math.abs(y - drop.y) / depth - age * 0.32; off += Math.sin(r * 46) * Math.exp(-Math.abs(r) * 12) * Math.exp(-age * 1.1) * 15 * dpr; }
      const sy = clamp(hz - step - y * 1.02 + Math.sin(far * 88 + t * 1.3) * amp * 0.35, 0, hz - step);
      ctx.drawImage(comp, 0, sy, W, step, 0, hz + y, W, step); // ずらした分の、端のすきまを埋める
      ctx.drawImage(comp, 0, sy, W, step, off, hz + y, W, step);
    }
    ctx.fillStyle = shade; ctx.fillRect(0, hz, W, depth);
    if (age < 3.2) { // 触れたところの輪
      ctx.lineWidth = 1.2 * dpr;
      for (let k = 0; k < 3; k++) {
        const r = (age - k * 0.24) * 120 * dpr; if (r <= 0) continue;
        ctx.strokeStyle = `rgba(255,255,255,${0.3 * Math.exp(-age * 1.25) / (k + 1)})`;
        ctx.save(); ctx.beginPath(); ctx.rect(0, hz, W, depth); ctx.clip(); ctx.beginPath(); ctx.ellipse(drop.x, hz + drop.y, r, r * 0.34, 0, 0, 7); ctx.stroke(); ctx.restore();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(0, hz, W, Math.max(1, dpr / 2));
  }

  function tick(now) {
    raf = 0;
    if (!cv.isConnected) { ro.disconnect(); return; }
    if (!W) return;
    const live = isLive();
    if (!live && !dirty) return; // 見えていないあいだは止める（kick で動きだす）。となりの面のために、1枚だけは描いておく
    if (anim) {
      const k = clamp((now - anim.t) / anim.ms, 0, 1), e = 1 - Math.pow(1 - k, 3);
      p = anim.from + (anim.to - anim.from) * e;
      if (k === 1) { if (anim.to === 1) { i = next; onChange(i); near(); } next = null; p = 0; anim = null; dirty = true; }
    }
    draw(now);
    if (live && (!still.matches || anim || next != null)) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }

  // なでる：指についてきて、離したところで次の話へ。端まで来ていたら、となりの欄へ
  let g = null;
  root.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button || anim) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: false, dx: 0 };
    const r = cv.getBoundingClientRect(), y = (e.clientY - r.top) * dpr;
    if (y > hz && !still.matches) { drop = { x: (e.clientX - r.left) * dpr, y: y - hz, t: performance.now() / 1000 }; kick(); }
  });
  root.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    g.dx = e.clientX - g.x;
    if (!g.on) {
      if (Math.abs(g.dx) < 8 || Math.abs(g.dx) < Math.abs(e.clientY - g.y)) return;
      g.on = true; try { root.setPointerCapture(g.id); } catch {}
    }
    const to = i + (g.dx < 0 ? 1 : -1);
    if (to < 0 || to >= items.length) { next = null; p = 0; dirty = true; return kick(); }
    if (next !== to) { next = to; shot(to); }
    p = clamp(Math.abs(g.dx) / (cv.clientWidth * 0.75), 0, 1); kick();
  });
  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const { on, dx, t } = g; g = null; if (!on) return;
    swiped = performance.now();
    const go = e.type === 'pointerup' && (Math.abs(dx) > 70 || (Math.abs(dx) > 24 && Math.abs(dx) / (e.timeStamp - t) > 0.35));
    if (next == null) { if (go) onEdge(dx < 0 ? 1 : -1); return; }
    anim = { from: p, to: go ? 1 : 0, t: performance.now(), ms: 420 }; kick();
  };
  let swiped = -1e9;
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  // なでたあとの「押した」と、水面を触っただけのときは、記事を開かない
  root.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect(), water = e.detail > 0 && e.clientY - r.top > r.height * HORIZON;
    if (performance.now() - swiped < 400 || water) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  root.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d || anim || !items[i + d]) return;
    e.preventDefault(); next = i + d; shot(next); anim = { from: 0, to: 1, t: performance.now(), ms: 520 }; kick();
  });
  const ro = new ResizeObserver(fit); ro.observe(cv);
  fit(); onChange(i);
  // 消すときは、つけた動きごと、まっさらな要素に取りかえる
  return { kick, destroy() { ro.disconnect(); cancelAnimationFrame(raf); shots = new Map(); W = 0; for (const c of [cv, comp]) c.width = c.height = 0; root.replaceWith(root.cloneNode(true)); } };
}

/** 潮：times（全部の記事の時刻）の多さを曲線にし、items の話を点で置く */
export function tide(root, items, times, { end, at, onChange, reduced = still }) {
  const HOURS = 24, PX = 104, W = HOURS * PX, H = 196, start = end - HOURS * 3600e3;
  const td = root.querySelector('.tide-scroll'), dot = root.querySelector('.tide-cursor i');
  // 1 時間あたりの本数（前後をならす）
  const N = HOURS * 6, rate = Array(N + 1).fill(0);
  for (const t of times) {
    const c = (t - start) / 600e3; if (c < 0 || c > N) continue;
    for (let k = Math.max(0, Math.floor(c - 12)); k <= Math.min(N, c + 12); k++) rate[k] += Math.exp(-((k - c) ** 2) / 32) * 6 / Math.sqrt(32 * Math.PI);
  }
  const top = Math.max(...rate, 0.001), Y = (k) => H - 46 - (rate[k] / top) * 112;
  const yAt = (h) => { const f = clamp(h * 6, 0, N), a = Math.floor(f), b = Math.min(N, a + 1); return Y(a) + (Y(b) - Y(a)) * (f - a); };
  const pad = td.clientWidth / 2, X = (h) => pad + h * PX, hourOf = (t) => (t - start) / 3600e3;
  let d = ''; for (let k = 0; k <= N; k++) d += `${k ? 'L' : 'M'}${X(k / 6).toFixed(1)} ${Y(k).toFixed(1)}`;
  let marks = '';
  for (let t = Math.ceil(start / 600e3) * 600e3; t <= end; t += 600e3) {
    const x = X(hourOf(t)).toFixed(1), D = new Date(t), full = D.getMinutes() === 0;
    marks += `<path d="M${x} ${H - 24}v${full ? 9 : 4}" stroke="#fff" opacity="${full ? 0.7 : 0.26}"/>`;
    if (full) marks += `<text x="${x}" y="${H - 2}" text-anchor="middle">${D.getHours() === 0 ? `${D.getMonth() + 1}/${D.getDate()}` : D.getHours()}</text>`;
  }
  td.innerHTML = `<svg width="${W + pad * 2}" height="${H}" aria-hidden="true"><defs><linearGradient id="tide-fill" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path d="${d}L${X(HOURS)} ${H - 24}L${X(0)} ${H - 24}Z" fill="url(#tide-fill)"/><path d="${d}" fill="none" stroke="#fff" stroke-width="1.6"/>
    ${items.map((x) => { const h = hourOf(x.t); return `<circle cx="${X(h).toFixed(1)}" cy="${yAt(h).toFixed(1)}" r="${(2.6 + Math.min(9, x.weight) * 0.5).toFixed(1)}" fill="#0b0c0e" stroke="#fff" stroke-width="1.6"/>`; }).join('')}${marks}</svg>`;
  let raf = 0, now = -1;
  const read = () => {
    raf = 0; if (!td.isConnected) return;
    const h = clamp(td.scrollLeft / PX, 0, HOURS), t = start + h * 3600e3;
    let n = 0; items.forEach((x, k) => { if (Math.abs(x.t - t) < Math.abs(items[n].t - t)) n = k; });
    dot.style.transform = `translateY(${yAt(h)}px)`;
    const k = Math.round(h * 6), was = rate[Math.max(0, k - 5)], is = rate[Math.min(N, k + 5)];
    onChange({ t, count: Math.round(rate[k]), state: rate[k] > top * 0.74 ? '満ち潮' : rate[k] < top * 0.2 ? '引き潮' : is >= was ? '満ちていくところ' : '引いていくところ', n, changed: n !== now });
    now = n;
  };
  const soon = () => { if (!raf) raf = requestAnimationFrame(read); };
  td.addEventListener('scroll', soon, { passive: true });
  const to = (n, smooth = true) => td.scrollTo({ left: hourOf(items[n].t) * PX, behavior: smooth && !reduced.matches ? 'smooth' : 'auto' });
  let m = null, moved = false; // マウスでも動かせるように
  td.addEventListener('pointerdown', (e) => { moved = false; if (e.pointerType === 'mouse' && !e.button) { m = [e.clientX, td.scrollLeft]; td.setPointerCapture(e.pointerId); } });
  td.addEventListener('pointermove', (e) => { if (m) { if (Math.abs(e.clientX - m[0]) > 4) moved = true; td.scrollLeft = m[1] - (e.clientX - m[0]); } });
  for (const k of ['pointerup', 'pointercancel']) td.addEventListener(k, () => { m = null; });
  td.addEventListener('click', (e) => { // 点を押すと、その話へ
    if (moved) return; const x = e.clientX - td.getBoundingClientRect().left + td.scrollLeft; let n = 0;
    items.forEach((it, k) => { if (Math.abs(X(hourOf(it.t)) - x) < Math.abs(X(hourOf(items[n].t)) - x)) n = k; }); to(n);
  });
  td.addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s && items[now + s]) { e.preventDefault(); to(now + s); } });
  if (at != null && at >= start && at <= end) td.scrollLeft = hourOf(at) * PX; else to(items.length - 1, false);
  read();
}
