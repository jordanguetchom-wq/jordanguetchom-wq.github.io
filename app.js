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

// page width without the scrollbar, so the colour blocks line up with everything else
new ResizeObserver(() => document.documentElement.style.setProperty('--vw', document.documentElement.clientWidth + 'px')).observe(document.documentElement);

// keep labels inside drawings readable when the drawing shrinks on a phone
const fit = new ResizeObserver(list => list.forEach(({ target: t, contentRect: r }) => r.width && t.style.setProperty('--u', (t.viewBox.baseVal.width / r.width).toFixed(3))));
$$('#truss,#tun,#mat,#ac,#pu').forEach(s => fit.observe(s));

/* ---------- the tool wall ---------- */
{
  const tools = $$('.tool'), total = tools.length;
  const back = document.createElement('button');
  back.type = 'button'; back.className = 'btn alt'; back.textContent = 'Put everything back'; back.hidden = true;
  $('.ask').append(back);
  const count = () => {
    const n = tools.filter(t => t.classList.contains('taken')).length;
    back.hidden = !n;
    say('#bs', !n ? 'Everything here is something I built, designed or tested. Take one down.'
      : n === total ? 'You cleared the whole wall. Thanks for looking.' : `${n} of ${total} taken down.`);
  };
  $('.board').addEventListener('click', e => {
    const a = e.target.closest('.tool');
    if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    a.classList.add('taken'); count();
    setTimeout(() => {
      const s = $(a.getAttribute('href')), h = $('h2,h3', s);
      s.scrollIntoView(); try { history.replaceState(null, '', a.getAttribute('href')); } catch {}
      h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true });
    }, calm ? 0 : 260);
  });
  back.onclick = () => { tools.forEach(t => t.classList.remove('taken')); count(); };
  choose('#bf', k => tools.forEach(t => { const off = k !== 'all' && !t.dataset.k.split(' ').includes(k); t.classList.toggle('off', off); t.inert = off; }));
}

/* ---------- tire handler ---------- */
{
  const x = $('#cx'), y = $('#cy'), t = $('#ct');
  const draw = () => {
    const X = +x.value, k = .27 + .73 * t.value / 100, floor = 450 - 66 * k, Y = floor - (floor - 210) * y.value / 100;
    $('#trol').setAttribute('transform', `translate(${X})`);
    $('#load').setAttribute('transform', `translate(0 ${Y})`);
    $('#wheel').setAttribute('transform', `scale(1 ${k})`);
    $('#grip').setAttribute('transform', `translate(0 ${-66 * k})`);
    $('#cable').setAttribute('d', `M0 130V${Y - 66 * k - 10}`);
    const dx = X - 478, dy = Y - 318, up = t.value > 94;
    say('#cs', Math.abs(dx) < 9 && Math.abs(dy) < 9 && up ? 'Mounted. No heavy lifting by hand.'
      : y.value < 5 ? 'Get the tire onto the dashed ring: lift it, turn it upright, then line it up.'
      : !up ? 'Good lift. Now turn the tire until it is fully upright.'
      : Math.abs(dx) >= 9 ? `Move the trolley ${dx < 0 ? 'right' : 'left'}.` : `Go ${dy < 0 ? 'down' : 'up'} a little.`);
  };
  let run = 0;
  for (const r of [x, y, t]) { r.addEventListener('input', draw); r.addEventListener('pointerdown', () => run++); }
  $('#auto').onclick = async () => {
    const me = ++run;
    const go = async (r, to) => {
      const from = +r.value;
      if (!calm) for (let i = 1; i <= 40; i++) { if (me !== run) return; set(r, from + (to - from) * i / 40); draw(); await wait(16); }
      if (me === run) { set(r, to); draw(); }
    };
    await go(y, 50); await go(t, 100); await go(x, 478); await go(y, 38);
  };
  draw();
}

/* ---------- inverted pendulum ----------
   A rod on a cart whose motor can only move so fast. The limit for "our motor" is set so the
   model loses the rod just past 15 degrees, which is what our report measured. */
{
  const g = 9.81, L = .35, A = 1.5 * g / L, B = 1.5 / L, scale = 500;
  const poly = [8, 9, 1.8, 2].reduce((c, p) => { const o = Array(c.length + 1).fill(0); c.forEach((v, i) => { o[i] += v; o[i + 1] += v * p; }); return o; }, [1]);
  const k3 = poly[4] / A, k4 = poly[3] / A, k1 = (poly[2] + A + k3) / B, k2 = (poly[1] + k4) / B;
  let s = { a: 0, w: 0, x: 0, v: 0 }, live = false, fell = false, time = 0, told = false;
  const tilt = $('#pt'), motor = choose('#pm', () => hold());
  const draw = () => {
    $('#cart').setAttribute('transform', `translate(${n1(300 + s.x * scale)})`);
    $('#rod').setAttribute('transform', `translate(0 262) rotate(${n1(s.a / Math.PI * 180)})`);
  };
  const hold = () => {
    live = fell = told = false; time = 0; s = { a: rad(+tilt.value), w: 0, x: 0, v: 0 };
    $('#pt-v').textContent = tilt.value + '°'; $('#pgo').textContent = 'Let go';
    say('#ps', `Holding the rod at ${tilt.value}°.`); draw();
  };
  const step = dt => {
    const fast = motor() === 'fast', vm = fast ? 1.4 : .5, am = fast ? 30 : 14;
    const u = clamp(k1 * s.a + k2 * s.w + k3 * s.x + k4 * s.v, -am, am);
    let v = clamp(s.v + u * dt, -vm, vm), x = s.x + v * dt, acc = (v - s.v) / dt;
    if (Math.abs(x) > .45) { x = Math.sign(x) * .45; acc = -s.v / dt; v = 0; }
    s.w += (A * Math.sin(s.a) - B * acc * Math.cos(s.a) - .15 * s.w) * dt;
    s.a += s.w * dt; s.x = x; s.v = v; time += dt;
    if (Math.abs(s.a) > 1.5) { s.a = Math.sign(s.a) * 1.5; live = false; fell = true; }
  };
  const report = () => {
    if (fell) { say('#ps', motor() === 'own' ? 'Too slow. The cart never got under the rod. Try the faster motor.' : 'Even that motor was too slow.'); $('#pgo').textContent = 'Set it up again'; }
    else if (!told && time > 1.6 && Math.abs(s.a) < .05) { told = true; say('#ps', 'Caught it.' + (motor() === 'own' && tilt.value < 16 ? ' Now try past 15°.' : '')); $('#pgo').textContent = 'Tilt it again'; }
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
  const draw = () => {
    const P = +load.value, broke = P >= 488, amp = P / 488 * 16 / -sag;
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
    if (!broke) h += '<g font-weight="700" style="--fs:19px"><text x="130" y="140" fill="#b3200c" text-anchor="middle">squeezed</text><text x="500" y="338" fill="#14596d" text-anchor="middle">stretched</text></g>';
    $('#truss').innerHTML = h;
    $('#bl-v').textContent = `${P} N, about ${Math.round(P / 9.81)} kg`;
    say('#bst', broke ? 'It breaks here, like the real one did.' : !P ? 'Add some load.' : `The sloped members carry the most: ${Math.round(top * P / 2)} N of squeeze in each.`);
  };
  load.addEventListener('input', draw); draw();
}

/* ---------- STM32: two games on eight lights ---------- */
{
  const buttons = $$('#leds .led'), led = i => buttons[7 - i]; // light 7 is far left, like the board
  const show = mask => { for (let i = 0; i < 8; i++) led(i).classList.toggle('on', !!(mask >> i & 1)); };
  let game = 'mem', run = 0, press = () => {};
  const start = $('#gs');
  const intro = () => {
    run++; show(0); press = () => {}; start.textContent = 'Start'; start.disabled = false;
    buttons.forEach((b, i) => b.classList.toggle('zone', game === 'pong' && i > 4));
    say('#gt', game === 'mem' ? 'Watch the lights, then repeat the pattern. Same timing as our board.' : 'Hit the button under the light when it reaches your three. First to 5. Keys J, K and L work too.');
  };
  choose('#gm', v => { game = v; intro(); });

  const memory = async () => {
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
      if (!ok) {
        const score = seq.length - 1; await wait(300); if (me !== run) return; show(score); start.textContent = 'Play again';
        return say('#gt', `Wrong button. You got ${score}, shown in binary like on the real board.`);
      }
      await wait(500); if (me !== run) return;
    }
  };

  const pong = async () => {
    const me = ++run, score = [0, 0]; let mine = Math.random() < .5; start.textContent = 'Restart';
    const tally = t => say('#gt', `You ${score[0]}, computer ${score[1]}. ${t}`);
    while (Math.max(...score) < 5) {
      let pos = mine ? 0 : 7, dir = mine ? 1 : -1, used = false; show(1 << pos);
      if (mine) { tally('Your serve: press the button on the far right.'); await new Promise(done => { press = i => { if (i === 0) done(); }; const poll = setInterval(() => { if (me !== run) { clearInterval(poll); done(); } }, 200); }); }
      else { tally('Computer serves.'); await wait(900); }
      if (me !== run) return;
      press = i => { if (dir < 0 && pos <= 2 && !used) { used = true; if (i === pos) { dir = 1; } } };
      let aim = Math.random() < .84 ? 5 + (Math.random() * 3 | 0) : -1, point = 0;
      while (!point) {
        await wait(150); if (me !== run) return;
        pos += dir;
        if (pos < 0) point = -1; else if (pos > 7) point = 1;
        else { show(1 << pos); if (dir > 0 && pos === aim) { await wait(150); if (me !== run) return; dir = -1; used = false; aim = Math.random() < .84 ? 5 + (Math.random() * 3 | 0) : -1; } }
      }
      score[point > 0 ? 0 : 1]++; mine = point > 0; show(point > 0 ? 0x0f : 0xf0); tally(point > 0 ? 'Point to you.' : 'Missed it.'); await wait(700); if (me !== run) return; show(0);
    }
    press = () => {}; start.textContent = 'Play again'; tally(score[0] > score[1] ? 'You win.' : 'The computer wins.');
  };
  start.onclick = () => game === 'mem' ? memory() : pong();
  buttons.forEach((b, n) => {
    b.addEventListener('pointerdown', () => press(7 - n));
    b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); press(7 - n); } });
  });
  addEventListener('keydown', e => { const i = 'lkj'.indexOf(e.key.toLowerCase()); if (game === 'pong' && i >= 0 && e.key.length === 1 && !e.repeat && !e.metaKey && !e.ctrlKey) press(i); });
  intro();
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

/* ---------- wind tunnel: our measurements ---------- */
{
  const ANG = [-5, 0, 5, 7.5, 10], CL = [.014, .502, .859, 1.059, 1.126];
  // taps along the chord (0 to 9 on top, 10 to 17 underneath) and the pressure coefficient at each angle
  const XC = [0, .0574, .1036, .2038, .3052, .4054, .5045, .6047, .7038, .8041, .6926, .5923, .4921, .402, .3018, .2016, .1025, .0631];
  const CP = [[.656, .235, -.117, -.458, -.378, -.381, -.335, -.246, -.2, -.196, -.016, -.037, -.046, -.155, -.077, -.69, -.705, -.889],
    [1.025, -.507, -.562, -.871, -.769, -.626, -.519, -.502, -.426, -.379, .096, .08, .082, .042, .159, -.037, -.207, -.303],
    [.454, -1.127, -1.248, -1.17, -1.089, -.989, -.844, -.632, -.307, -.123, .148, .18, .219, .221, .322, .25, .213, .274],
    [-.352, -1.397, -1.726, -1.446, -1.384, -1.094, -.969, -.527, -.351, -.168, .185, .275, .298, .239, .414, .363, .402, .609],
    [-.762, -2.442, -2.05, -1.214, -1.671, -.801, -.674, -.522, -.3, -.178, .268, .316, .366, .229, .453, .502, .629, .605]];
  const CYL = [[0, 1.024], [10, .99], [20, .824], [30, .395], [40, -.072], [50, -.428], [60, -.878], [70, -1.035], [80, -1.037], [90, -.878], [120, -.879], [150, -.942], [180, -.894], [-150, -.923], [-120, -.882], [-90, -.863], [-80, -.953], [-70, -1.037], [-60, -.924], [-50, -.513], [-40, -.285], [-30, .304], [-20, .716], [-10, .901]];
  const Y = [250, 240, 230, 220, 210, 200, 195, 190, 185, 180, 175, 170, 165, 160, 155, 150, 145, 140, 130, 120, 110, 100];
  const WAKE = {
    cylinder: [9.52, 9.48, 9.48, 9.38, 9.05, 8.52, 8.03, 7.57, 6.5, 5.93, 4.81, 4.35, 4.93, 6.49, 6.53, 7.71, 8.25, 8.38, 9.12, 9.35, 9.44, 9.47],
    strut: [9.61, 9.64, 9.63, 9.61, 9.59, 9.51, 9.65, 9.24, 9.5, 9, 8.27, 7.39, 7.43, 8.1, 8.56, 9.2, 9.55, 9.58, 9.7, 9.66, 9.75, 9.57]
  };
  // Clark Y ordinates, scaled to 14% thick like the lab's wing
  const CY = [[0, 3.5, 3.5], [1.25, 5.45, 1.93], [2.5, 6.5, 1.47], [5, 7.9, .93], [7.5, 8.85, .63], [10, 9.6, .42], [15, 10.69, .15], [20, 11.36, .03], [30, 11.7, 0], [40, 11.4, 0], [50, 10.52, 0], [60, 9.15, 0], [70, 7.35, 0], [80, 5.22, 0], [90, 2.8, 0], [100, .12, 0]];
  const chord = 450, t = 14 / 11.7 / 100, ox = 72, oy = 246;
  const surf = (x, up) => { let i = 1; while (i < CY.length - 1 && CY[i][0] < x * 100) i++; const a = CY[i - 1], b = CY[i], q = (x * 100 - a[0]) / (b[0] - a[0]), k = up ? 1 : 2; return [ox + x * chord, oy - (a[k] + (b[k] - a[k]) * q) * t * chord]; };
  const wing = line([...CY.map(c => [ox + c[0] / 100 * chord, oy - c[1] * t * chord]), ...CY.map(c => [ox + c[0] / 100 * chord, oy - c[2] * t * chord]).reverse()]) + 'z';
  const arrow = (x, y, nx, ny, cp, k) => { // suction points away from the surface, pressure points at it
    const l = Math.abs(cp) * k; if (l < 9) return '';
    const a = [x + nx * 3, y + ny * 3], b = [x + nx * (l + 3), y + ny * (l + 3)], [tail, tip] = cp < 0 ? [a, b] : [b, a], s = cp < 0 ? 1 : -1;
    const h = Math.min(11, l * .5), px = -ny, py = nx;
    return `<path d="${line([tail, tip])}M${n1(tip[0] - s * nx * h + px * h * .6)} ${n1(tip[1] - s * ny * h + py * h * .6)}L${n1(tip[0])} ${n1(tip[1])}L${n1(tip[0] - s * nx * h - px * h * .6)} ${n1(tip[1] - s * ny * h - py * h * .6)}" stroke="${cp < 0 ? '#fac81e' : '#fff'}"/>`;
  };
  const air = (f, rows = [30, 75, 120, 165, 285, 330, 375]) => { let d = ''; for (const y of rows) { const p = []; for (let x = 0; x <= 760; x += 20) p.push([x, f(x, y)]); d += line(p); } return `<path d="${d}" stroke="#fff" stroke-opacity=".2" stroke-width="2"/>`; };
  let cp = CP[2].slice(), ang = 5, tween = 0;
  const drawWing = i => {
    let a = '';
    XC.forEach((x, j) => {
      const up = j < 10, p = surf(x, up), q = surf(Math.min(1, x + .01), up), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      const nx = j ? (up ? dy : -dy) / l : -1, ny = j ? (up ? -dx : dx) / l : 0;
      a += arrow(p[0], p[1], nx, ny, cp[j], 52);
    });
    const X = v => 612 + (v + 5) / 15 * 124, YY = v => 156 - v * 94;
    const plot = `<path d="M584 6h176v190H584z" fill="#14596d"/><path d="M600 36V164H748" stroke="#fff" stroke-width="2"/><path d="${line(ANG.map((v, j) => [X(v), YY(CL[j])]))}" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>${ANG.map((v, j) => `<circle cx="${n1(X(v))}" cy="${n1(YY(CL[j]))}" r="${j === i ? 9 : 5}" fill="${j === i ? '#fac81e' : '#fff'}"/>`).join('')}<g fill="#fff" font-weight="600"><text x="600" y="27">Lift</text><text x="748" y="191" text-anchor="end">Angle</text></g>`;
    $('#tun').innerHTML = `<g fill="none">${air((x, y) => { const q = (x - 250) / 190, b = Math.exp(-q * q); return y + (y < 240 ? -b * (6 + y * .13) : b * 6) + Math.max(0, x - 250) * ang * .0045 * Math.exp(-Math.abs(y - 240) / 150); }, [34, 78, 122, 166, 318, 356, 394])}</g><g transform="rotate(${ang} ${ox + chord / 4} ${oy - 24})" fill="none" stroke-width="3.4" stroke-linejoin="round"><path d="${wing}" fill="#d5e1e5"/><path d="M${ox} ${oy - 19}${line([...CY.slice(1).map(c => [ox + c[0] / 100 * chord, oy - c[1] * t * chord])]).replace('M', 'L')}L${ox + chord} ${oy - 1}L${ox + chord * .4} ${oy - 36}z" fill="#f6fafb"/>${a}</g><g fill="none">${plot}</g>`;
    $('#ta-v').textContent = ANG[i] + '°';
    say('#tt', `At ${ANG[i]}° we got a lift coefficient of ${CL[i].toFixed(2)}. Yellow arrows show suction pulling on the wing, white ones show air pushing on it.`);
  };
  const drawBody = k => {
    const cyl = k === 'cylinder', cx = 190, cy = 212, r = cyl ? 32 : 45, x0 = 480, V = WAKE[k], v0 = cyl ? 9.52 : 9.61;
    const pts = V.map((v, i) => [x0 + v / v0 * 210, cy + (170 - Y[i]) * 2.5]);
    const body = cyl ? `<circle cx="${cx}" cy="${cy}" r="32" fill="#d5e1e5"/><path d="M${cx} ${cy - 32}a32 32 0 0 0 0 64" fill="#f6fafb"/>`
      : `<path d="M${cx - 70} ${cy}C${cx - 66} ${cy - 58} ${cx + 10} ${cy - 50} ${cx + 142} ${cy}C${cx + 10} ${cy + 50} ${cx - 66} ${cy + 58} ${cx - 70} ${cy}z" fill="#d5e1e5"/><path d="M${cx - 70} ${cy}C${cx - 66} ${cy - 58} ${cx + 10} ${cy - 50} ${cx + 142} ${cy}z" fill="#f6fafb"/>`;
    const w = cyl ? 26 : 6;
    const flow = air((x, y) => { const s = Math.sign(y - cy), d = Math.abs(y - cy), q = (x - cx) / (cyl ? 70 : 130), b = Math.exp(-q * q) * r * .8; return y + s * (b + (x > cx ? w * Math.min(1, (x - cx) / 90) : 0)) * Math.exp(-d / 110); });
    $('#tun').innerHTML = `<g fill="none">${flow}</g>${body}<g fill="none" stroke-width="3" stroke-linejoin="round">${cyl ? CYL.filter(([a]) => a % 20 === 0 || a % 50 === 0 && Math.abs(a) > 90).map(([a, c]) => arrow(cx - 32 * Math.cos(rad(a)), cy - 32 * Math.sin(rad(a)), -Math.cos(rad(a)), -Math.sin(rad(a)), c, 58)).join('') : ''}<path d="M${x0} ${n1(pts[0][1])}${line(pts).replace('M', 'L')}L${x0} ${n1(pts[21][1])}z" fill="#fac81e" fill-opacity=".22" stroke="none"/><path d="M${x0} 12V396" stroke="#fff" stroke-width="2"/>${pts.map(p => `<path d="M${x0} ${n1(p[1])}H${n1(p[0])}" stroke="#fac81e" stroke-width="2"/>`).join('')}<path d="${line(pts)}" stroke="#fac81e" stroke-width="4"/></g><text x="756" y="415" fill="#fff" font-weight="600" text-anchor="end">Measured air speed</text>`;
    say('#tt', cyl ? 'Drag coefficient 1.07. The air can\'t follow the curve, so it lets go and leaves a wide, slow wake.' : 'Drag coefficient 0.13. The long tail lets the air close up again, so the wake is small.');
  };
  const tilt = $('#ta');
  const toAngle = () => {
    const i = +tilt.value, me = ++tween, from = cp.slice(), a0 = ang, end = CP[i];
    if (calm) { cp = end.slice(); ang = ANG[i]; return drawWing(i); }
    let k = 0; const f = () => { if (me !== tween) return; k = Math.min(1, k + .09); const e = 1 - (1 - k) ** 3; cp = from.map((v, j) => v + (end[j] - v) * e); ang = a0 + (ANG[i] - a0) * e; drawWing(i); if (k < 1) requestAnimationFrame(f); }; f();
  };
  tilt.addEventListener('input', toAngle);
  choose('#ts', v => { tween++; tilt.closest('label').hidden = v !== 'wing'; v === 'wing' ? toAngle() : drawBody(v); });
  drawWing(2);
}

/* ---------- blade mould polisher ---------- */
{
  const top = x => { const q = clamp((x - 24) / 552, 0, 1); return 295 - 121 * (q < .22 ? Math.sin(q / .22 * Math.PI / 2) ** .8 : Math.max(0, Math.cos((q - .22) / .78 * Math.PI / 2)) ** 1.1); };
  const p = []; for (let x = 24; x <= 576; x += 6) p.push([x, top(x)]);
  const d = 'M24 296' + line(p).replace('M', 'L') + 'L576 296z';
  $('#mould').setAttribute('d', d); $('#mould2').setAttribute('d', d);
  let best = 0; const r = $('#gp');
  const draw = () => {
    const x = +r.value; $('#gan').setAttribute('transform', `translate(${x})`);
    $('#pads').innerHTML = [-50, -30, -10, 10, 30, 50].map(o => { const y = top(x + o) - 11; return `<rect x="${o - 4}" y="66" width="8" height="${n1((y - 66) * .55)}" fill="#f6fafb"/><rect x="${o - 2}" y="${n1(66 + (y - 66) * .55)}" width="4" height="${n1((y - 66) * .45)}" fill="#9fb4bb"/><rect x="${o - 9}" y="${n1(y)}" width="18" height="10" fill="#10282f"/>`; }).join('');
    best = Math.max(best, x + 60); $('#shine').setAttribute('width', best);
    const pc = clamp(Math.round((best - 150) / 420 * 100), 0, 100);
    $('#gp-v').textContent = pc + '% polished';
    say('#gps', pc > 98 ? 'The whole mould is done.' : 'Each cylinder sets its own height, so every pad stays pressed on the curve.');
  };
  r.addEventListener('input', draw); draw();
}

/* ---------- RFID tracker ---------- */
{
  const items = [['Laptop', 1], ['Monitor', 1], ['Router', 0], ['Keyboard', 1]], box = $('#tags');
  const draw = () => box.innerHTML = items.map(([n, i], k) => `<button type="button" data-i="${k}" class="${i ? '' : 'out'}">${n}</button>`).join('');
  box.addEventListener('click', e => {
    const k = e.target.dataset.i; if (k === undefined) return;
    const it = items[k]; it[1] ^= 1; draw(); box.children[k].focus();
    $('#lcd').textContent = `${it[0]} ${it[1] ? 'in' : 'out'}`;
    say('#rs', `${it[0]} is ${it[1] ? 'back in stock' : 'checked out'}. ${items.filter(a => a[1]).length} of 4 in stock.`);
  });
  draw(); say('#rs', 'Scan a tag to check it out. Scan it again to return it.');
}

/* ---------- gripper ---------- */
{
  const r = $('#gf'); let run = 0;
  const draw = () => {
    const f = +r.value, ok = f >= 16.385, gap = f ? 0 : 12;
    $('#gf-v').textContent = f.toFixed(f % 1 ? 2 : 0) + ' N';
    $('#jl').setAttribute('transform', `translate(${6 - gap})`); $('#jr').setAttribute('transform', `translate(${gap - 6})`);
    $('#can').setAttribute('transform', `translate(0 ${ok ? 0 : n1(20 - f * .7)})`);
    say('#gst', !f ? 'Fingers open.' : !ok ? 'The full can slips.' : f <= 18 ? 'Just enough to hold it. This is where our controller settles.' : 'It holds, but the motor is working harder than it needs to.');
  };
  r.addEventListener('pointerdown', () => run++); r.addEventListener('input', draw);
  $('#lqr').onclick = async () => {
    const me = ++run;
    if (!calm) for (let t = 0; t < 1.6; t += .016) { if (me !== run) return; set(r, 16.39 * (1 - Math.exp(-t * 4.5) * (1 + t * 4.5))); draw(); await wait(16); }
    set(r, 16.39); draw();
  };
  draw();
}

/* ---------- resident matching (Gale-Shapley) ---------- */
{
  const who = [['Ada', 'North, West, East'], ['Ben', 'North, East, West'], ['Cleo', 'West, North, East']], prog = ['North', 'East', 'West'];
  const steps = [ // [text, who holds each program: North, East, West, who is asking, which program, accepted]
    ['Dashed lines show first choices. Each program has one spot, and two people want North.', [], -1],
    ['Ada asks North. It has a free spot, so she holds it.', [0], 0, 0, 1],
    ['Ben asks North. North prefers Ben, so Ada loses her spot.', [1], 1, 0, 1],
    ['Cleo asks West. It has a free spot, so she holds it.', [1, , 2], 2, 2, 1],
    ['Ada asks West, her second choice. West prefers Ada, so Cleo loses her spot.', [1, , 0], 0, 2, 1],
    ['Cleo asks North. North prefers Ben, so she is turned down.', [1, , 0], 2, 0, 0],
    ['Cleo asks East and gets the spot. No pair would rather swap, so everyone is matched.', [1, 2, 0], 2, 1, 1]];
  let i = 0;
  const y = k => 36 + k * 74;
  const draw = () => {
    const [t, held, a, b, ok] = steps[i]; let h = '';
    const rope = (r, p, c, dash = '') => `<path d="M210 ${y(r)}C290 ${y(r)} 290 ${y(p)} 370 ${y(p)}" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round"${dash}/>`;
    if (!i) [0, 0, 2].forEach((p, r) => { h += rope(r, p, '#10282f', ' stroke-dasharray="1 13"'); });
    held.forEach((r, p) => { h += rope(r, p, '#10282f'); });
    if (a >= 0) h += rope(a, b, ok ? '#f0522b' : '#b3200c', ok ? '' : ' stroke-dasharray="3 14"');
    who.forEach(([n, w], k) => { h += `<rect x="0" y="${y(k) - 30}" width="210" height="60" rx="4" fill="${k === a ? '#f0522b' : '#fff'}"/><text x="14" y="${y(k) - 4}" style="--fs:19px" font-weight="800">${n}</text><text x="14" y="${y(k) + 19}" style="--fs:15px" font-weight="500">${w}</text>`; });
    prog.forEach((n, k) => { h += `<rect x="370" y="${y(k) - 30}" width="150" height="60" rx="4" fill="#10282f"/><text x="388" y="${y(k) + 7}" style="--fs:19px" font-weight="800" fill="#fff">${n}</text>`; });
    $('#mat').innerHTML = `<g fill="#10282f">${h}</g>`; say('#mts', t); $('#nx').textContent = i === 6 ? 'Start over' : 'Next step';
  };
  $('#nx').onclick = () => { i = (i + 1) % 7; draw(); }; draw();
}

/* ---------- memory card game: base rules from our C++ version ---------- */
{
  const K = '#10282f', eye = (x, y, r = 3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x}" cy="${y}" r="${r * .45}" fill="${K}"/>`;
  const art = {
    crab: `<path d="M8 12Q3 8 6 3M32 12q5-4 2-9M9 25l-5 5M13 28l-3 6M31 25l5 5M27 28l3 6" fill="none" stroke="${K}" stroke-width="3" stroke-linecap="round"/><ellipse cx="20" cy="21" rx="14" ry="10" fill="${K}"/>${eye(15, 12, 3.4)}${eye(25, 12, 3.4)}`,
    penguin: `<path d="M8 20q-5 6-4 12M32 20q5 6 4 12" stroke="${K}" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="20" rx="12" ry="16" fill="${K}"/><ellipse cx="20" cy="25" rx="7.5" ry="10" fill="#fff"/>${eye(15.5, 12)}${eye(24.5, 12)}<path d="M17 16h6l-3 5zM11 37h7M22 37h7" fill="#ff7043" stroke="#ff7043" stroke-width="2.6" stroke-linecap="round"/>`,
    octopus: `<path d="M9 22q-1 9-6 11M15 25q0 9-4 12M25 25q0 9 4 12M31 22q1 9 6 11M20 26v11" stroke="${K}" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="15" rx="13" ry="13" fill="${K}"/>${eye(15, 15, 3.4)}${eye(25, 15, 3.4)}`,
    turtle: `<path d="M9 28v7M28 28v7M5 27l-3 2" stroke="${K}" stroke-width="4.4" stroke-linecap="round"/><circle cx="35" cy="20" r="5" fill="${K}"/><path d="M4 28a14 15 0 0 1 28 0z" fill="${K}"/><path d="M13 28l3-9h5l3 9M16 19l-3-4M21 19l3-4" stroke="#fff" stroke-width="1.8" fill="none"/>${eye(36, 18.5, 1.8)}`,
    walrus: `<circle cx="20" cy="17" r="14" fill="${K}"/><ellipse cx="14.5" cy="22" rx="6.5" ry="5" fill="#fff"/><ellipse cx="25.5" cy="22" rx="6.5" ry="5" fill="#fff"/><path d="M14 26v10M26 26v10" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M17 17h6l-3 4z" fill="#ff7043"/>${eye(14, 12, 2.6)}${eye(26, 12, 2.6)}`
  };
  const colour = { red: '#dc3f32', green: '#5bbf8d', purple: '#a596e6', blue: '#5fb0e6', yellow: '#fac81e' };
  const all = Object.keys(art).flatMap(a => Object.keys(colour).map(c => [a, c]));
  const box = $('#deck'); let cards, last, chain, best = 0, open = false, run = 0;
  const face = (b, up) => { const c = cards[b.dataset.i]; if (up) { b.dataset.c = c[1]; b.style.setProperty('--c', colour[c[1]]); b.innerHTML = `<svg viewBox="0 0 40 40">${art[c[0]]}</svg>`; b.setAttribute('aria-label', `${c[1]} ${c[0]}`); } else { delete b.dataset.c; b.className = ''; b.innerHTML = ''; b.setAttribute('aria-label', 'Face-down card'); } };
  const deal = () => {
    cards = all.slice(); for (let i = cards.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [cards[i], cards[j]] = [cards[j], cards[i]]; }
    box.innerHTML = Array.from({ length: 25 }, (_, i) => i === 12 ? '<span></span>' : `<button type="button" data-i="${i}"></button>`).join('');
  };
  const round = async () => {
    const me = ++run; open = false; last = null; chain = 0; $$('button', box).forEach(b => face(b, false));
    const front = [21, 22, 23].map(i => $(`[data-i="${i}"]`, box)); front.forEach(b => face(b, true));
    say('#ct2', 'Memorize the three cards in front of you.'); await wait(2600); if (me !== run) return;
    front.forEach(b => face(b, false)); open = true; say('#ct2', 'Flip a card. Each one must match the last by animal or by colour.');
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !open || b.dataset.c) return;
    const c = cards[b.dataset.i]; face(b, true);
    if (last && c[0] !== last[0] && c[1] !== last[1]) { open = false; b.className = 'bad'; best = Math.max(best, chain); return say('#ct2', `No match, so you're out with a chain of ${chain}. Best so far: ${best}. The cards stay put, so use what you saw.`); }
    last = c; chain++; say('#ct2', `Chain of ${chain}. Next: any ${c[0]}, or anything ${c[1]}.`);
  });
  $('#cn').onclick = round; deal();
  $$('button', box).forEach((b, i) => face(b, [2, 7, 11, 16].includes(i))); say('#ct2', 'Start a round to play.');
}

/* ---------- pump linkage: dimensions in cm from our report ---------- */
{
  const solve = (t, al) => {
    const B = [6.3 * Math.cos(t), 6.3 * Math.sin(t)], D = [25, -11], H = [40, 24], G = [H[0] - 16 * Math.cos(al), H[1] - 16 * Math.sin(al)];
    const dx = D[0] - B[0], dy = D[1] - B[1], d = Math.hypot(dx, dy), a = (27 ** 2 - 19.2 ** 2 + d * d) / (2 * d), h = Math.sqrt(27 ** 2 - a * a);
    const C = [B[0] + (a * dx - h * dy) / d, B[1] + (a * dy + h * dx) / d], u = [(C[0] - D[0]) / 19.2, (C[1] - D[1]) / 19.2];
    const w = [D[0] - G[0], D[1] - G[1]], b = u[0] * w[0] + u[1] * w[1], e = -b - Math.sqrt(b * b - (w[0] ** 2 + w[1] ** 2 - 29.1 ** 2));
    const E = [D[0] + e * u[0], D[1] + e * u[1]], F = [E[0] + Math.sqrt(31.1 ** 2 - (E[1] + 6) ** 2), -6];
    return { A: [0, 0], B, C, D, E, F, G, H, u };
  };
  const P = p => [24 + (p[0] + 8) * 8, 350 - (p[1] + 14) * 8], bar = (a, b, c, w) => `<path d="${line([P(a), P(b)])}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const pin = (p, r = 6) => { const q = P(p); return `<circle cx="${n1(q[0])}" cy="${n1(q[1])}" r="${r}" fill="#10282f"/>`; };
  const arm = $('#la'); let th = 0, lo = 0, hi = 0;
  const draw = () => {
    const k = solve(th, rad(+arm.value)), f = P(k.F), tip = [k.D[0] + k.u[0] * 21, k.D[1] + k.u[1] * 21], tail = [k.D[0] + k.u[0] * 2.5, k.D[1] + k.u[1] * 2.5], al = rad(+arm.value);
    const X = v => P([v, 0])[0], a = P([0, 0]), dd = P(k.D), h = P(k.H);
    $('#lk').innerHTML = `<rect y="346" width="700" height="14" fill="#10282f"/><path d="M${a[0] - 26} 346V${a[1]}h52V346zM${dd[0] - 24} 346V${dd[1]}h48V346zM${h[0] - 14} 346V${h[1]}h28V346z" fill="#c59a57"/>
      <rect x="${X(51) - 4}" y="${f[1] - 30}" width="150" height="9" fill="#28454f"/><rect x="${X(51) - 4}" y="${f[1] + 21}" width="150" height="9" fill="#28454f"/>
      <rect x="${n1(f[0] - 8)}" y="${f[1] - 21}" width="58" height="42" fill="#fff"/><rect x="${n1(f[0] - 8)}" y="${f[1] + 5}" width="58" height="16" fill="#d5e1e5"/>
      <circle cx="${a[0]}" cy="${a[1]}" r="62" fill="#fff"/><circle cx="${a[0]}" cy="${a[1]}" r="62" fill="none" stroke="#d5e1e5" stroke-width="8"/>
      <g fill="none">${bar(k.D, tip, '#fff', 30)}${bar(tail, [k.D[0] + k.u[0] * 17, k.D[1] + k.u[1] * 17], '#10282f', 11)}${bar(k.G, k.E, '#1a6f87', 11)}${bar([k.H[0] + 13 * Math.cos(al), k.H[1] + 13 * Math.sin(al)], k.G, '#1a6f87', 14)}${bar(k.A, k.B, '#10282f', 14)}${bar(k.B, k.C, '#f0522b', 13)}${bar(k.E, k.F, '#fac81e', 13)}</g>
      ${pin(k.A, 9)}${pin(k.B)}${pin(k.C)}${pin(k.D, 8)}${pin(k.E, 7)}${pin(k.F)}${pin(k.G)}${pin(k.H, 8)}
      <path d="M${n1(X(lo))} ${f[1] + 44}v14M${n1(X(hi))} ${f[1] + 44}v14M${n1(X(lo))} ${f[1] + 51}H${n1(X(hi))}" stroke="#10282f" stroke-width="3" fill="none"/>`;
  };
  const measure = () => {
    lo = 1e9; hi = -1e9; for (let t = 0; t < 360; t += 2) { const x = solve(rad(t), rad(+arm.value)).F[0]; lo = Math.min(lo, x); hi = Math.max(hi, x); }
    $('#la-v').textContent = arm.value + '°'; say('#ls', `The piston now travels ${(hi - lo).toFixed(1)} cm per turn.${+arm.value === -4 ? ' This is the setting from our report.' : ''}`); draw();
  };
  arm.addEventListener('input', measure); measure();
  if (!calm) animate($('#lk'), dt => { th += dt * 2.09; draw(); }); // 20 rpm, as in the report
}

/* ---------- Venturi: what mesh size does to the answer ---------- */
{
  const wall = x => x < 150 ? 5 : x < 158.34 ? 5 - (x - 150) / 8.34 * 3.2 : x < 168.34 ? 1.8 : x < 181.17 ? 1.8 + (x - 168.34) / 12.83 * 3.2 : 5;
  const ramp = [[24, 58, 143], [42, 127, 198], [99, 195, 216], [185, 220, 122], [251, 224, 74], [245, 147, 49], [224, 50, 28], [143, 29, 16]];
  const shade = v => { const q = clamp(v / .43, 0, .999) * 7, i = q | 0, f = q - i; return `rgb(${ramp[i].map((c, k) => Math.round(c + (ramp[i + 1][k] - c) * f)).join()})`; };
  const x0 = 147, S = 700 / 37, X = x => (x - x0) * S, Y = y => 118 - y * 21;
  const speed = (x, y) => { const h = wall(x), q = y / h; return q >= 1 ? 0 : .1004 * 5 / h * 1.5 * (1 - q * q); };
  const outline = line([[147, 0], [147, 5], [150, 5], [158.34, 1.8], [168.34, 1.8], [181.17, 5], [184, 5], [184, 0]].map(p => [X(p[0]), Y(p[1])])) + 'z';
  const notes = {
    1: 'My pick. It solved in 16 seconds and showed water speeding up from 0.10 to about 0.43 m/s in the throat.',
    2: 'Too coarse. One cell covers most of the throat, and the speed came out more than 100% too high.',
    .5: 'Most accurate, in 23 seconds. It changed the key numbers by 20 to 30%.'
  };
  const draw = m => {
    const d = +m; let h = '';
    for (let x = x0; x < 184; x += d) for (let y = 0; y < 5; y += d) {
      let s = 0, n = 0; for (let i = .5; i < 4; i++) for (let j = .5; j < 4; j++) { const a = x + i * d / 4, b = y + j * d / 4; if (b < wall(a)) { s += speed(a, b); n++; } }
      if (n) h += `<rect x="${n1(X(x))}" y="${n1(Y(y + d))}" width="${n1(d * S)}" height="${n1(d * 21)}" fill="${shade(s / n)}"/>`;
    }
    $('#vn').innerHTML = `<clipPath id="vc"><path d="${outline}"/></clipPath><g clip-path="url(#vc)" stroke="#10282f" stroke-opacity=".5" stroke-width="1">${h}</g><path d="${outline}" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M0 118H700" stroke="currentColor" stroke-width="2" stroke-dasharray="14 8"/>`;
    say('#vs', notes[m]);
  };
  choose('#vm', draw); draw('1');
}

/* ---------- airfoil: curves redrawn from my XFLR5 results ---------- */
{
  const herm = (x, a, ya, ma, b, yb, mb) => { const h = b - a, t = (x - a) / h; return (2 * t ** 3 - 3 * t * t + 1) * ya + (t ** 3 - 2 * t * t + t) * h * ma + (3 * t * t - 2 * t ** 3) * yb + (t ** 3 - t * t) * h * mb; };
  const foil = {
    2415: { a0: -2.08, peak: '1.78 near 18.5°', stall: 18.5, cl: a => a < 8 ? .114 * (a + 2.15) : a < 18.5 ? herm(a, 8, 1.157, .114, 18.5, 1.78, 0) : herm(a, 18.5, 1.78, 0, 24, 1.52, -.05), m: .02, t: .15 },
    '0009': { a0: 0, peak: '1.46 near 14°', stall: 14, cl: a => a < 9 ? .114 * a : a < 14 ? herm(a, 9, 1.026, .114, 14, 1.46, 0) : a < 18 ? herm(a, 14, 1.46, 0, 18, .98, -.05) : .98 - (a - 18) * .03, m: 0, t: .09 }
  };
  const X = a => 34 + (a + 4) / 26 * 510, Y = c => 276 - c * 96, ang = $('#aa');
  const shape = ({ m, t }) => { const u = [], l = []; for (let i = 0; i <= 30; i++) { const x = (1 - Math.cos(Math.PI * i / 30)) / 2, y = 5 * t * (.2969 * Math.sqrt(x) - .126 * x - .3516 * x ** 2 + .2843 * x ** 3 - .1036 * x ** 4), c = x < .4 ? m / .16 * (.8 * x - x * x) : m / .36 * (.2 + .8 * x - x * x); u.push([(x - .3) * 130, -(c + y) * 130]); l.unshift([(x - .3) * 130, -(c - y) * 130]); } return line([...u, ...l]) + 'z'; };
  const now = choose('#af', () => draw());
  const draw = () => {
    const f = foil[now()], a = +ang.value, th = .1097 * (a - f.a0), cl = f.cl(a), p = []; for (let x = -4; x <= 22; x += .5) p.push([X(x), Y(f.cl(x))]);
    $('#ac').innerHTML = `<path d="M${X(0)} 12V300M34 276H544" stroke="#fff" stroke-opacity=".45" stroke-width="2"/><path d="${line([[X(-4), Y(.1097 * (-4 - f.a0))], [X(22), Y(.1097 * (22 - f.a0))]])}" stroke="#9fc4cf" stroke-width="3" stroke-dasharray="9 8"/><path d="${line(p)}" fill="none" stroke="#ff7043" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="${line([[X(a), Y(th)], [X(a), Y(cl)]])}" stroke="#fac81e" stroke-width="3"/><circle cx="${n1(X(a))}" cy="${n1(Y(cl))}" r="9" fill="#fac81e"/><g transform="translate(440 222) rotate(${a})"><path d="${shape(f)}" fill="#fff"/></g><g font-weight="700"><text x="${n1(X(12.5 + f.a0))}" y="${n1(Y(1.72))}" text-anchor="end" fill="#9fc4cf">Thin airfoil theory</text><text x="544" y="${n1(Y(f.cl(22)) + 28)}" text-anchor="end" fill="#ff9a78">XFLR5</text><text x="${X(0) + 8}" y="24" fill="#fff">Lift coefficient</text></g>`;
    $('#aa-v').textContent = a + '°';
    say('#as', a > f.stall ? `Stalled. Theory still says ${th.toFixed(2)}, but the simulated wing peaked at ${f.peak}.` : Math.abs(th - cl) < .08 ? `Theory says ${th.toFixed(2)} and the simulation says ${cl.toFixed(2)}, so they agree. Tilt it further.` : `Theory says ${th.toFixed(2)}, the simulation says ${cl.toFixed(2)}. The gap is the air starting to separate.`);
  };
  ang.addEventListener('input', draw); draw();
}

/* ---------- flow meters: readings from our lab, in litres per second ---------- */
{
  const M = [['Contraction', 1.37, 'Our reference. It follows straight from Bernoulli\'s equation and has no moving parts.'],
    ['Electromagnetic', 1.47, 'My pick: 7% above the reference, with no moving parts to wear out and nothing to convert by hand.'],
    ['Turbine', 1.42, '4% above the reference. Good at high flow, but friction on the rotor hurts it at low flow.'],
    ['Venturi', 1.42, '4% above the reference. At low flow the pressure difference gets too small to read well.'],
    ['Rotameter', 1.58, '15% above the reference. Simple and cheap, but you read it by eye.'],
    ['Balance valve', .92, '33% below the reference. It relies on an angle setting and a paper calculator.'],
    ['Ultrasonic 1 in', 1.88, '37% above the reference. It needs smooth, settled flow, and nearby fittings upset that.'],
    ['Ultrasonic 1.5 in', .89, '35% below the reference. Same meter as above, different pipe.'],
    ['Ultrasonic 2 in', 1.42, '4% above the reference. Same meter again, so where you mount it matters most.']];
  const box = $('#mb');
  box.innerHTML = M.map(([n, v], i) => `<button type="button" data-i="${i}" aria-pressed="${i === 1}"><span>${n}</span><i style="--w:${v / 2 * 100}%;--ref:${1.37 / 2 * 100}%"></i><em>${v.toFixed(2)}</em></button>`).join('');
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; for (const x of box.children) x.setAttribute('aria-pressed', x === b); say('#mbt', M[b.dataset.i][2]); });
  say('#mbt', M[1][2]);
}

/* ---------- pull tests: break points from our lab ---------- */
{
  const S = [['Epoxy', .00995, '1%'], ['Acrylic', .038, '4%'], ['Polyethylene', 1.54, '154%']], r = $('#pp');
  const draw = () => {
    const strain = 1.62 * (r.value / 100) ** 3; let h = '<rect width="640" height="10" fill="#10282f"/>';
    S.forEach(([n, end, pc], i) => {
      const x = 110 + i * 210, broke = strain >= end, e = Math.min(strain, end), L = 112 * (1 + e) + (broke ? 10 : 0), y0 = 40, y1 = y0 + L, thin = 15 - 10 * clamp((e - .05) / 1.1, 0, 1), mid = (y0 + y1) / 2;
      // one end of the sample, from its wide grip to the narrow middle
      const end_ = (y, s) => [`M${x - 24} ${y}H${x + 24}C${x + 24} ${y + s * 18} ${x + thin} ${y + s * 16} ${x + thin} ${y + s * 30}`, `L${x - thin} ${y + s * 30}C${x - thin} ${y + s * 16} ${x - 24} ${y + s * 18} ${x - 24} ${y}z`];
      const crack = (y, s) => `L${x + thin} ${y}l${-thin * .7} ${-6 * s}l${-thin * .6} ${9 * s}l${-thin * .7} ${-6 * s}`;
      const [ta, tb] = end_(y0, 1), [ba, bb] = end_(y1, -1);
      const d = broke ? ta + crack(mid - 6, 1) + tb + ba + crack(mid + 6, 1) + bb
        : `${ta}L${x + thin} ${y1 - 30}C${x + thin} ${y1 - 16} ${x + 24} ${y1 - 18} ${x + 24} ${y1}H${x - 24}C${x - 24} ${y1 - 18} ${x - thin} ${y1 - 16} ${x - thin} ${y1 - 30}${tb}`;
      h += `<path d="${d}" fill="${['#e9b949', '#dff1f7', '#fff'][i]}" stroke="#10282f" stroke-width="2.6" stroke-linejoin="round"/>`;
      h += `<rect x="${x - 38}" y="10" width="76" height="30" fill="#28454f"/><rect x="${x - 38}" y="${n1(y1)}" width="76" height="26" fill="#28454f"/>`;
      h += `<text x="${x}" y="381" text-anchor="middle" style="--fs:19px" font-weight="800">${n}</text><text x="${x}" y="410" text-anchor="middle" font-weight="600">${broke ? 'broke at ' + pc : 'holding'}</text>`;
    });
    $('#pu').innerHTML = `<g fill="#10282f">${h}</g>`;
    $('#pp-v').textContent = `stretched ${strain < .1 ? (strain * 100).toFixed(1) : Math.round(strain * 100)}%`;
    say('#pus', strain < .00995 ? 'Drag to pull all three at once.' : strain < .038 ? 'Epoxy goes first. It was the stiffest of the three, at 4.6 GPa.' : strain < .1 ? 'Acrylic snaps at 4%, with no warning.' : strain < 1.54 ? 'Polyethylene thins out and keeps stretching.' : 'Polyethylene lasted until it was two and a half times its length.');
  };
  r.addEventListener('input', draw); draw();
}

/* ---------- op-amp on the oscilloscope ---------- */
{
  const r = $('#sv');
  const draw = () => {
    const vin = +r.value, out = Math.min(vin * 15.3, 28.3), wave = f => { const p = []; for (let x = 0; x <= 440; x += 2) p.push([20 + x, 150 - f(Math.sin(x / 440 * 10 * Math.PI))]); return line(p); };
    let grid = ''; for (let i = 0; i <= 10; i++) grid += `M${20 + i * 44} 14V286`; for (let i = 0; i <= 8; i++) grid += `M20 ${14 + i * 34}H460`;
    $('#sc').innerHTML = `<rect width="480" height="300" rx="8" fill="#ece6da"/><rect x="12" y="6" width="456" height="288" fill="#050f13"/><path d="${grid}" stroke="#2c4a55" stroke-width="1"/><path d="M20 150H460M240 14V286" stroke="#4d707c" stroke-width="1.5"/><g fill="none" stroke-width="4" stroke-linejoin="round"><path d="${wave(s => clamp(s * vin * 15.3 / 2, -14.15, 14.15) / 5 * 34)}" stroke="#4fe06b"/><path d="${wave(s => s * vin / 2 * 34)}" stroke="#ffd23c"/></g>`;
    $('#sv-v').textContent = vin.toFixed(2) + ' V';
    say('#ss', vin * 15.3 < 28.3 ? `In: ${vin.toFixed(2)} V. Out: ${out.toFixed(1)} V. That's a gain of 15.3, as we measured.` : `In: ${vin.toFixed(2)} V. Out: stuck at 28.3 V, because the supply is only ±15 V.`);
  };
  r.addEventListener('input', draw); draw();
}

/* ---------- gear cutting ---------- */
{
  let n = 7, turn = 0, dip = 0, busy = false, spin = 0;
  const shape = () => { const p = []; for (let i = 0; i < 24; i++) for (const [f, d] of i < n ? [[-.5, 0], [-.24, 0], [-.13, 1], [.13, 1], [.24, 0]] : [[-.5, 0], [-.25, 0], [0, 0], [.25, 0]]) { const a = (i + f) * Math.PI / 12, q = 92 - d * 17; p.push([q * Math.sin(-a), -q * Math.cos(a)]); } return line(p) + 'z'; };
  const cutter = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `L${n1(44 * Math.cos(a))} ${n1(44 * Math.sin(a))}L${n1(34 * Math.cos(a + .3))} ${n1(34 * Math.sin(a + .3))}`; }).join('').replace('L', 'M') + 'z';
  const draw = () => {
    $('#gr').innerHTML = `<rect y="282" width="400" height="18" fill="#10282f"/><path d="M150 282V196h100v86z" fill="#28454f"/><g transform="translate(200 190) rotate(${n1(turn)})"><path d="${shape()}" fill="#9fb4bb"/><path d="${shape()}" transform="translate(-3 -4)" fill="#eef3f5"/><circle r="58" fill="#fff"/><circle r="19" fill="#10282f"/><rect x="-6" y="-27" width="12" height="14" fill="#10282f"/></g><g transform="translate(200 ${n1(44 + dip)})"><rect x="-11" y="-60" width="22" height="60" fill="#28454f"/><g transform="rotate(${n1(spin)})"><path d="${cutter}" fill="#10282f"/></g><circle r="10" fill="#ff7043" stroke="#fff" stroke-width="4"/></g>`;
    say('#gct', n >= 24 ? 'All 24 teeth cut. We ran our cutter at 900 rpm.' : `${n} of 24 teeth. After each cut the blank turns 15°.`);
    $('#gc').textContent = n >= 24 ? 'Start a new blank' : 'Cut a tooth'; $('#ga').disabled = n >= 24 || busy;
  };
  const cut = async fast => {
    if (n >= 24) { n = 0; turn = 0; return draw(); }
    const f = fast ? 3 : 9;
    if (!calm) for (let i = 1; i <= f; i++) { dip = 14 * i / f; spin += 14; draw(); await wait(16); }
    n++;
    if (!calm) for (let i = 1; i <= f; i++) { dip = 14 * (1 - i / f); turn += 15 / f; spin += 14; draw(); await wait(16); } else turn += 15;
    dip = 0; draw();
  };
  $('#gc').onclick = async () => { if (busy) return; busy = true; await cut(); busy = false; draw(); };
  $('#ga').onclick = async () => { if (busy) return; busy = true; while (n < 24) await cut(true); busy = false; draw(); };
  turn = n * 15; draw();
}

/* ---------- 4-bit arithmetic unit ---------- */
{
  const val = { a: 6, b: 3 }, ops = {
    add: (a, b) => [a + b, '+'], sub: (a, b) => [a + (~b & 15) + 1, '−'], and: (a, b) => [a & b, 'AND'], or: (a, b) => [a | b, 'OR'], xor: (a, b) => [a ^ b, 'XOR'], shl: a => [a << 1, 'shifted left']
  };
  // seven-segment digits, like the ones on the lab board
  const seg = ['M7 4H27', 'M31 8V26', 'M31 34V52', 'M7 56H27', 'M3 34V52', 'M3 8V26', 'M7 30H27'], lit = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
  const digits = n => [n / 10 | 0, n % 10].map((d, i) => `<g transform="translate(${48 + i * 50} 14)" fill="none" stroke-width="6" stroke-linecap="round">${seg.map((p, k) => `<path d="${p}" stroke="${lit[d] >> k & 1 ? '#ff4a2e' : '#2a1311'}"/>`).join('')}</g>`).join('');
  const reg = (id, name, bit) => $(id).innerHTML = `<b>${name}</b><svg viewBox="0 0 180 88" aria-hidden="true"></svg><div class="bits">${[3, 2, 1, 0].map(bit).join('')}</div>`;
  for (const [id, k] of [['#ra', 'a'], ['#rb', 'b']]) {
    reg(id, `Number ${k.toUpperCase()}`, i => `<button type="button" data-b="${i}" aria-label="Number ${k.toUpperCase()}, bit worth ${1 << i}"></button>`);
    $(id).addEventListener('click', e => { const i = e.target.dataset.b; if (i === undefined) return; val[k] ^= 1 << i; draw(); });
  }
  reg('#ro', 'Result', i => `<i data-b="${i}"></i>`);
  const op = choose('#op', () => draw());
  const draw = () => {
    const [raw, sign] = ops[op()](val.a, val.b), out = raw & 15, carry = raw > 15;
    for (const [id, v] of [['#ra', val.a], ['#rb', val.b], ['#ro', out]]) {
      $('svg', $(id)).innerHTML = digits(v);
      $$('[data-b]', $(id)).forEach(b => { const on = v >> b.dataset.b & 1; if (b.tagName === 'I') b.classList.toggle('on', !!on); else { b.dataset.n = on; b.setAttribute('aria-pressed', !!on); } });
    }
    $('#rb').style.opacity = op() === 'shl' ? .35 : 1;
    $('#fc').classList.toggle('on', carry); $('#fz').classList.toggle('on', !out);
    say('#at', `${val.a} ${op() === 'shl' ? sign : sign + ' ' + val.b} gives ${out}.${op() === 'add' && carry ? ' The real answer needs a fifth bit, so the carry light comes on.' : ''}${op() === 'sub' && !carry ? ' The real answer is below zero, so it wraps around.' : ''}`);
  };
  draw();
}

/* ---------- nail file: shorter and rounder the more you rub ---------- */
{
  const raw = [16, 30, 25, 44, 37, 50, 34, 41, 22], goal = raw.map((_, i) => 8 + 15 * Math.sqrt(1 - ((i - 4) / 4.6) ** 2));
  const r = $('#nr'); let last = +r.value, rub = 0, run = 0;
  const draw = () => {
    const p = clamp(rub / 520, 0, 1), dx = (r.value - 50) * 1.5, len = raw.map((v, i) => v + (goal[i] - v) * p), top = 118 - Math.max(...len);
    const edge = len.map((l, i) => [290 + i * 7, top + l]);
    let dust = ''; for (let i = 0; i < p * 26; i++) dust += `<circle cx="${n1(236 + (i * 47 % 168))}" cy="${n1(236 - (i * 13 % 7))}" r="${2 + i % 3 * .6}" fill="#d9778a"/>`;
    $('#nf').innerHTML = `<path d="M0 242H640" stroke="currentColor" stroke-width="4"/>${dust}<g transform="translate(${n1(dx)})">
      <path d="M186 148v22q0 22 22 22h34" fill="none" stroke="#8d9aa9" stroke-width="22"/><ellipse cx="330" cy="193" rx="102" ry="22" fill="#aab6c4"/><path d="M228 196q102 30 204 0q-8 19-102 19t-102-19z" fill="#8d9aa9"/>
      <rect x="110" y="129" width="420" height="22" fill="#aab6c4"/><rect x="110" y="142" width="420" height="9" fill="#8d9aa9"/><rect x="140" y="118" width="360" height="11" fill="#f3d7a8"/><rect x="140" y="118" width="150" height="11" fill="#e2476a"/><rect x="98" y="110" width="44" height="30" rx="2" fill="#dbe2ea"/><rect x="498" y="110" width="44" height="30" rx="2" fill="#dbe2ea"/></g>
      <path d="M276 ${n1(top - 130)}V${n1(top - 18)}q0 30 42 30t42-30V${n1(top - 130)}z" fill="#c58a5c"/><path d="M340 ${n1(top - 130)}V${n1(top + 7)}q20-6 20-25V${n1(top - 130)}z" fill="#a86f45"/><path d="M296 ${n1(top - 92)}q22 9 44 0M298 ${n1(top - 82)}q20 8 40 0" fill="none" stroke="#a86f45" stroke-width="3" stroke-linecap="round"/>
      <path d="M290 ${n1(top)}V${n1(top - 24)}q0-22 28-22t28 22V${n1(top)}z" fill="#f2c4b3"/><path d="M290 ${n1(top)}${line(edge).replace('M', 'L')}L346 ${n1(top)}z" fill="#fff" stroke="#c9a093" stroke-width="2" stroke-linejoin="round"/>`;
    say('#ns', p >= 1 ? 'Smooth. A thick handle is much easier to hold than a bare nail file.' : p ? `${Math.round(p * 100)}% filed. Keep going.` : 'Slide it back and forth under the nail.');
    $('#na').textContent = p >= 1 ? 'Start over' : 'File it for me';
  };
  r.addEventListener('pointerdown', () => run++);
  r.addEventListener('input', () => { rub += Math.abs(r.value - last); last = +r.value; draw(); });
  $('#na').onclick = async () => {
    const me = ++run;
    if (rub >= 520) { rub = 0; return draw(); }
    if (!calm) for (let t = 0; rub < 520; t += .11) { if (me !== run) return; const v = Math.round(50 + 48 * Math.sin(t)); rub += Math.abs(v - last); last = v; set(r, v); draw(); await wait(16); }
    rub = 520; draw();
  };
  draw();
}
}
