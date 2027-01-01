// 潮（E）の欄
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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
