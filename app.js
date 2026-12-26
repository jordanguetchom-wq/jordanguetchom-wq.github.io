'use strict';
{
/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = d => d * Math.PI / 180;
const n1 = v => v.toFixed(1);
const say = (id, text) => { const n = $(id); if (n.textContent !== text) n.textContent = text; };
const line = pts => 'M' + pts.map(p => n1(p[0]) + ' ' + n1(p[1])).join('L');

const paint = r => r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min) * 100 + '%');
$$('input[type=range]').forEach(r => { paint(r); r.addEventListener('input', () => paint(r)); });
const set = (r, v) => { r.value = v; paint(r); };

// a row of buttons where one is chosen
const choose = (id, fn) => {
  const g = $(id), now = () => $('[aria-pressed=true]', g).dataset.v;
  g.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of g.children) x.setAttribute('aria-pressed', x === b);
    fn(b.dataset.v);
  });
  return now;
};

// call step(dt) every frame, only while the element is on screen
const animate = (node, step) => {
  let on = false, last = 0;
  const frame = t => { if (!on) return; step(Math.min((t - last) / 1000, .05)); last = t; requestAnimationFrame(frame); };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !on) { on = true; last = performance.now(); requestAnimationFrame(frame); }
    else if (!e.isIntersecting) on = false;
  }).observe(node);
};

// keep labels inside drawings readable when the drawing shrinks on a phone
const fit = new ResizeObserver(list => list.forEach(({ target: t, contentRect: r }) => r.width && t.style.setProperty('--u', (t.viewBox.baseVal.width / r.width).toFixed(3))));
$$('#truss').forEach(s => fit.observe(s));

// drawings glide to where the slider is instead of jumping there
const glide = (range, draw) => {
  let now = +range.value, busy = false;
  const step = () => {
    const to = +range.value; now += (to - now) * .16;
    if (Math.abs(to - now) < (range.max - range.min) * .002) { now = to; busy = false; } else requestAnimationFrame(step);
    draw(now);
  };
  range.addEventListener('input', () => { if (calm) return draw(now = +range.value); if (!busy) { busy = true; requestAnimationFrame(step); } });
  draw(now);
};

/* ---------- the background melts from one project's colour to the next ---------- */
{
  const spots = $$('[data-tone]').map(n => ({ n, c: n.dataset.tone.match(/\w\w/g).map(h => parseInt(h, 16)) }));
  let due = false;
  const tone = () => {
    due = false;
    const mid = innerHeight * .55, reach = innerHeight * .34; let c = spots[0].c;
    for (const s of spots.slice(1)) {
      const q = clamp((mid - s.n.getBoundingClientRect().top + reach) / (2 * reach), 0, 1), e = q * q * (3 - 2 * q);
      c = c.map((v, i) => v + (s.c[i] - v) * e);
    }
    document.documentElement.style.setProperty('--tone', `rgb(${c.map(Math.round).join()})`);
  };
  const ask = () => { if (!due) { due = true; requestAnimationFrame(tone); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); tone();
}

/* ---------- the tool wall: lift an object off, then go to its project ---------- */
$('.wall').addEventListener('click', e => {
  const a = e.target.closest('.tool');
  if (!a || e.metaKey || e.ctrlKey) return;
  e.preventDefault(); a.classList.add('taken');
  setTimeout(() => {
    const s = $(a.getAttribute('href')), head = $('h2,h3', s);
    s.scrollIntoView(); try { history.replaceState(null, '', a.getAttribute('href')); } catch {}
    head.tabIndex = -1; head.style.outline = 'none'; head.focus({ preventScroll: true });
    setTimeout(() => a.classList.remove('taken'), 1200);
  }, calm ? 0 : 200);
});

/* ---------- tire handler: one slider runs the whole lift ---------- */
{
  const r = $('#cx'), part = (p, a, b) => { const q = clamp((p - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
  const draw = p => {
    const k = .27 + .73 * part(p, 30, 58), floor = 450 - 66 * k;
    const X = 232 + 246 * part(p, 56, 90), Y = floor - (floor - 210) * (.5 * part(p, 0, 34)) + (318 - (floor - (floor - 210) * .5)) * part(p, 88, 100);
    $('#trol').setAttribute('transform', `translate(${n1(X)})`);
    $('#load').setAttribute('transform', `translate(0 ${n1(Y)})`);
    $('#wheel').setAttribute('transform', `scale(1 ${k.toFixed(3)})`);
    $('#grip').setAttribute('transform', `translate(0 ${n1(-66 * k)})`);
    $('#cable').setAttribute('d', `M0 130V${n1(Y - 66 * k - 10)}`);
    say('#cs', p < 3 ? 'Drag to lift the wheel onto the machine.' : p < 32 ? 'Lifting.' : p < 58 ? 'Turning it upright.' : p < 90 ? 'Moving it over.' : p < 100 ? 'Lining it up with the hub.' : 'Mounted, with no lifting by hand.');
  };
  glide(r, draw);
}

/* ---------- inverted pendulum ----------
   A rod on a cart whose motor can only move so fast. The limit is set so the
   model loses the rod just past 15 degrees, which is what our report measured. */
{
  const g = 9.81, L = .35, A = 1.5 * g / L, B = 1.5 / L, scale = 500;
  const poly = [8, 9, 1.8, 2].reduce((c, p) => { const o = Array(c.length + 1).fill(0); c.forEach((v, i) => { o[i] += v; o[i + 1] += v * p; }); return o; }, [1]);
  const k3 = poly[4] / A, k4 = poly[3] / A, k1 = (poly[2] + A + k3) / B, k2 = (poly[1] + k4) / B;
  let s = { a: 0, w: 0, x: 0, v: 0 }, live = false, fell = false, time = 0, told = false;
  const tilt = $('#pt');
  const draw = () => {
    $('#cart').setAttribute('transform', `translate(${n1(300 + s.x * scale)})`);
    $('#rod').setAttribute('transform', `translate(0 262) rotate(${n1(s.a / Math.PI * 180)})`);
  };
  const hold = () => {
    live = fell = told = false; time = 0; s = { a: rad(+tilt.value), w: 0, x: 0, v: 0 };
    $('#pt-v').textContent = tilt.value + '°'; $('#pgo').textContent = 'Let go';
    say('#ps', 'Set a tilt, then let go.'); draw();
  };
  const step = dt => {
    const vm = .5, am = 14;
    const u = clamp(k1 * s.a + k2 * s.w + k3 * s.x + k4 * s.v, -am, am);
    let v = clamp(s.v + u * dt, -vm, vm), x = s.x + v * dt, acc = (v - s.v) / dt;
    if (Math.abs(x) > .45) { x = Math.sign(x) * .45; acc = -s.v / dt; v = 0; }
    s.w += (A * Math.sin(s.a) - B * acc * Math.cos(s.a) - .15 * s.w) * dt;
    s.a += s.w * dt; s.x = x; s.v = v; time += dt;
    if (Math.abs(s.a) > 1.5) { s.a = Math.sign(s.a) * 1.5; live = false; fell = true; }
  };
  const report = () => {
    if (fell) { say('#ps', 'Too far. The motor could not keep up, just like ours.'); $('#pgo').textContent = 'Set it up again'; }
    else if (!told && time > 1.6 && Math.abs(s.a) < .05) { told = true; say('#ps', 'Caught it. Now try more than 15°.'); $('#pgo').textContent = 'Tilt it again'; }
  };
  $('#pgo').onclick = () => {
    if (live || fell) return hold();
    live = true; $('#pgo').textContent = 'Stop'; say('#ps', 'The cart is chasing the rod.');
    if (calm) { for (let i = 0; i < 4000 && live; i++) step(.001); report(); draw(); }
  };
  tilt.addEventListener('input', hold);
  if (!calm) animate($('#cart').ownerSVGElement, dt => { if (!live) return; for (let i = 0; i < 20 && live; i++) step(dt / 20); report(); draw(); });
  hold();
}

/* ---------- balsa bridge ----------
   Same joints and members as our SAP2000 model, solved by the stiffness method. */
{
  const H = [0, 2 / 3, 4 / 3, 2, 2, 2, 4 / 3, 2 / 3, 0], J = {}, M = [];
  for (let i = 0; i <= 8; i++) J['b' + i] = [i, 0];
  for (let i = 1; i <= 7; i++) J['t' + i] = [i, H[i]];
  for (let i = 0; i < 8; i++) M.push(['b' + i, 'b' + (i + 1)], [i ? 't' + i : 'b0', i < 7 ? 't' + (i + 1) : 'b8']);
  for (let i = 1; i < 8; i++) M.push(['b' + i, 't' + i]);
  M.push(['t1', 'b2'], ['t2', 'b3'], ['t3', 'b4'], ['b3', 't4'], ['t4', 'b5'], ['b4', 't5'], ['b5', 't6'], ['b6', 't7']);
  const names = Object.keys(J), id = k => names.indexOf(k) * 2, N = names.length * 2;
  const geo = ([a, b]) => { const dx = J[b][0] - J[a][0], dy = J[b][1] - J[a][1], l = Math.hypot(dx, dy); return [dx / l, dy / l, l]; };
  // solve for a load of 1 at the top centre, then scale
  const K = Array.from({ length: N }, () => Array(N).fill(0)), F = Array(N).fill(0);
  for (const m of M) {
    const [c, s, l] = geo(m), d = [id(m[0]), id(m[0]) + 1, id(m[1]), id(m[1]) + 1], v = [-c, -s, c, s];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[d[i]][d[j]] += v[i] * v[j] / l;
  }
  F[id('t4') + 1] = -1;
  for (const f of [id('b0'), id('b0') + 1, id('b8') + 1]) { for (let j = 0; j < N; j++) K[f][j] = K[j][f] = 0; K[f][f] = 1; F[f] = 0; }
  for (let i = 0; i < N; i++) for (let r = i + 1; r < N; r++) { const m = K[r][i] / K[i][i]; if (m) { for (let c = i; c < N; c++) K[r][c] -= m * K[i][c]; F[r] -= m * F[i]; } }
  const U = Array(N);
  for (let i = N - 1; i >= 0; i--) { let s = F[i]; for (let c = i + 1; c < N; c++) s -= K[i][c] * U[c]; U[i] = s / K[i][i]; }
  const force = M.map(m => { const [c, s, l] = geo(m), a = id(m[0]), b = id(m[1]); return ((U[b] - U[a]) * c + (U[b + 1] - U[a + 1]) * s) / l; });
  const sag = Math.min(...U.filter((_, i) => i % 2)), top = Math.max(...force.map(Math.abs));

  const load = $('#bl');
  const draw = P => {
    const broke = P >= 488, amp = P / 488 * 16 / -sag;
    const at = (k, side) => {
      let [x, y] = J[k], px = 60 + x * 110 + U[id(k)] * amp, py = 286 - y * 110 - U[id(k) + 1] * amp;
      if (broke) { // each half swings down about its support
        const ox = side < 0 ? 60 : 940, a = side < 0 ? .16 : -.16, dx = 60 + x * 110 - ox, dy = -y * 110;
        px = ox + dx * Math.cos(a) - dy * Math.sin(a); py = 286 + dx * Math.sin(a) + dy * Math.cos(a);
      }
      return [px, py];
    };
    let h = '<path d="M30 316l30-30 30 30zM910 316l30-30 30 30z" fill="#10282f"/>';
    M.forEach((m, i) => {
      const f = force[i], side = J[m[0]][0] + J[m[1]][0] <= 8 ? -1 : 1, q = Math.abs(f) / top * P / 488;
      let a = at(m[0], side), b = at(m[1], side);
      if (broke) { // everything that met in the middle has snapped
        const cut = (p, q2, k) => [p[0] + (q2[0] - p[0]) * k, p[1] + (q2[1] - p[1]) * k], mid = k => J[k][0] === 4;
        if (mid(m[0]) && mid(m[1])) { a = [452, 322]; b = [556, 308]; }
        else if (mid(m[1])) b = cut(a, b, .34 + i % 3 * .1); else if (mid(m[0])) a = cut(b, a, .34 + i % 3 * .1);
      }
      h += `<path d="${line([a, b])}" stroke="${Math.abs(f) < .01 || !P ? '#8a6b08' : f < 0 ? '#b3200c' : '#14596d'}" stroke-width="${n1(5 + 15 * q)}" stroke-linecap="round"/>`;
    });
    const y = broke ? at('t3', -1)[1] - 8 : at('t4', 1)[1] - 8;
    h += `<g transform="translate(500 ${n1(y)})"><rect x="-128" y="-12" width="256" height="12" fill="#a87a3c"/><rect x="-34" y="-62" width="68" height="50" fill="#c89a5a"/><rect x="12" y="-62" width="22" height="50" fill="#a87a3c"/><rect x="-52" y="-200" width="104" height="138" fill="#10282f"/></g>`;
    $('#truss').innerHTML = h;
    $('#bl-v').textContent = `${Math.round(P)} N, about ${Math.round(P / 9.81)} kg`;
    say('#bst', broke ? 'It breaks here, like the real one did.' : 'Red members are squeezed. Teal members are stretched.');
  };
  glide(load, draw);
}

/* ---------- STM32 memory game: same rules and timing as our board ---------- */
{
  const buttons = $$('#leds .led'), led = i => buttons[7 - i], start = $('#gs');
  const show = mask => { for (let i = 0; i < 8; i++) led(i).classList.toggle('on', !!(mask >> i & 1)); };
  let run = 0, press = () => {};
  say('#gt', 'Watch the lights, then repeat the pattern.');
  start.onclick = async () => {
    const me = ++run, seq = []; start.textContent = 'Restart';
    for (;;) {
      press = () => {}; seq.push(Math.random() * 8 | 0);
      say('#gt', `Round ${seq.length}. Watch.`); await wait(800);
      for (const i of seq) { if (me !== run) return; show(1 << i); await wait(800); if (me !== run) return; show(0); await wait(200); }
      say('#gt', 'Your turn.');
      let at = 0;
      const ok = await new Promise(done => {
        press = i => { show(1 << i); setTimeout(() => me === run && show(0), 180); if (i !== seq[at]) done(false); else if (++at === seq.length) done(true); };
      });
      if (me !== run) return;
      press = () => {};
      if (!ok) { start.textContent = 'Play again'; return say('#gt', `Wrong button. You remembered ${seq.length - 1}.`); }
      await wait(500); if (me !== run) return;
    }
  };
  buttons.forEach((b, n) => {
    b.addEventListener('pointerdown', () => press(7 - n));
    b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); press(7 - n); } });
  });
}

/* ---------- StudyHub ---------- */
{
  const about = {
    student: 'Tracks courses and tasks, finds a study group and asks to join it.',
    leader: 'Runs a group and accepts or declines requests. A full group stops taking members.',
    admin: "Manages accounts and categories. The app won't delete a category that is still in use."
  };
  const pick = v => { $$('#phones>div').forEach(d => d.hidden = d.dataset.r !== v); say('#hs', about[v]); };
  choose('#hr', pick); pick('student');
}

/* ---------- MedMatch, rebuilt from our prototype screens with sample data ---------- */
{
  const app = $('#mm'), log = [['Atenolol', '78%'], ['Propranolol', '84%']];
  const drugs = [['Metoprolol', '25 mg', 92], ['Propranolol', '20 mg', 84], ['Atenolol', '25 mg', 78]];
  const pill = blur => `<svg viewBox="0 0 120 120" aria-hidden="true"${blur ? ' style="filter:blur(7px)"' : ''}><circle cx="62" cy="64" r="46" fill="#b9c6da"/><circle cx="60" cy="60" r="46" fill="#fff"/><path d="M60 14a46 46 0 0 1 0 92" fill="#eef2f8"/><g font-weight="800" font-size="24" fill="#8d9bb5" text-anchor="middle"><text x="60" y="58">APO</text><text x="60" y="84">25</text></g></svg>`;
  const bar = (n, d, p, c = '') => `<span>${n}<b>${p}%</b></span><small>${d}</small><i style="--w:${p}%${c}"></i>`;
  const go = (view, x) => {
    app.innerHTML = {
      scan: () => `<h3>Scan pill</h3><p>Line the pill up inside the frame.</p><div class="frame">${pill(x)}</div><div class="pair"><button type="button" class="go2" data-g="clear">Clear photo</button><button type="button" class="go2 line" data-g="blurry">Blurry photo</button></div>`,
      busy: () => `<h3>Checking</h3><p>Comparing shape, colour and imprint.</p><div class="frame">${pill(x)}</div>`,
      results: () => `<h3>Results <span>3 matches</span></h3>${drugs.map((d, i) => `<button type="button" class="card" data-g="pick" data-i="${i}">${bar(...d)}</button>`).join('')}<p class="end"><small>A pharmacist picks the match. The app never decides alone.</small></p>`,
      confirm: () => `<h3>Confirm <span>Pharmacist</span></h3><div class="card">${bar(...drugs[x])}</div><p>Compare the pill with the reference before you confirm.</p><div class="end"><button type="button" class="go2" data-g="log" data-i="${x}">Confirm selection</button><button type="button" class="go2 line" data-g="results">Back</button></div>`,
      low: () => `<h3>Low confidence <span class="bad">Escalate</span></h3><p class="warn">Not sure enough to suggest a match.</p><div class="card">${bar('Rosuvastatin', '10 mg', 56, ';--c:#b3312c')}</div><p>Check it by hand before dispensing.</p><div class="end"><button type="button" class="go2" data-g="send">Send to pharmacist</button><button type="button" class="go2 line" data-g="again">Retake the photo</button></div>`,
      done: () => `<h3>Log <span>Saved</span></h3><p>${x}</p><ul>${log.slice(0, 5).map(([n, p]) => `<li><b>${n}</b><span>${p}</span></li>`).join('')}</ul><div class="end"><button type="button" class="go2" data-g="again">Scan another</button></div>`
    }[view]();
  };
  app.addEventListener('click', async e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    const g = b.dataset.g, i = +b.dataset.i;
    if (g === 'clear' || g === 'blurry') { go('busy', g === 'blurry'); await wait(calm ? 0 : 900); go(g === 'clear' ? 'results' : 'low'); }
    if (g === 'pick') go('confirm', i);
    if (g === 'results') go('results');
    if (g === 'again') go('scan');
    if (g === 'log') { log.unshift([drugs[i][0], drugs[i][2] + '%']); go('done', 'Every identification is recorded for the audit trail.'); }
    if (g === 'send') { log.unshift(['Unknown pill', 'Escalated']); go('done', 'A pharmacist will identify this one by hand.'); }
  });
  go('scan');
}

/* ---------- copycat arm: the clip plays only while you can see it ---------- */
{
  const clip = $('#cc');
  if (!calm) new IntersectionObserver(([e]) => { if (e.isIntersecting) clip.play().catch(() => {}); else clip.pause(); }, { threshold: .2 }).observe(clip);
}
}
