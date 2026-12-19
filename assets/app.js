{
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], main = $('#main');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* [[idempotency]], [[caching|a cache]], [[q:chat-app|the chat app]] */
const L = s => String(s ?? '').replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, k, t) => {
  if (k.startsWith('q:')) { const q = SD.byId[k.slice(2)]; return q ? `<a href="#q-${q.id}">${t || q.title}</a>` : t || k; }
  const c = SD.cmeta[k]; return c ? `<a class="k" data-c="${k}" href="#c-${k}">${t || c.title.toLowerCase()}</a>` : t || k;
});
const pre = s => `<pre><code>${esc(s)}</code></pre>`;

/* ---------- saved progress ---------- */
const KEY = 'sd-course-v1';
let S = { seen: {}, conf: {}, notes: {}, cards: {}, plan: {}, all: false, last: '' };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const DAY = 864e5, isDone = id => !!S.conf[id];
const due = () => SD.qs.filter(q => S.conf[q.id] && S.conf[q.id].due <= Date.now());

/* ---------- numbers ---------- */
const sig = (n, d = 3) => +Number(n).toPrecision(d);
function fmt(n, u) {
  if (!Number.isFinite(n)) return '-';
  if (u === 'B') { const U = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB']; let i = 0; while (n >= 1000 && i < 6) { n /= 1000; i++; } return sig(n) + ' ' + U[i]; }
  const a = Math.abs(n); let s;
  if (a >= 1e12) s = sig(n / 1e12) + ' trillion'; else if (a >= 1e9) s = sig(n / 1e9) + ' billion'; else if (a >= 1e6) s = sig(n / 1e6) + ' million';
  else s = (a >= 100 ? Math.round(sig(n)) : sig(n)).toLocaleString('en');
  return u ? s + (u === '%' ? '%' : ' ' + u) : s;
}

/* ---------- loading question files on demand ---------- */
const wait = {};
const loadQ = id => wait[id] ||= new Promise(r => { if (SD.content[id]) return r(SD.content[id]); const e = document.createElement('script'); e.src = `data/q/${id}.js`; e.onload = () => r(SD.content[id]); e.onerror = () => { delete wait[id]; r(null); }; document.head.append(e); });
const loadAll = () => Promise.all(SD.qs.map(q => loadQ(q.id)));
/* the story layer: data/story/<id>.js, optional */
const loadT = id => wait['t:' + id] ||= new Promise(r => { if (SD.tales[id]) return r(SD.tales[id]); const e = document.createElement('script'); e.src = `data/story/${id}.js`; e.onload = () => r(SD.tales[id] || null); e.onerror = () => r(null); document.head.append(e); });

const STEPS = [['Understand', 'What is really being asked'], ['Ask', 'Questions before answers'], ['Scope', 'What we promise, and what we leave out'], ['Size', 'Rough numbers that steer the design'], ['Contract', 'The API and the data'], ['Draw', 'Start naive, then fix what breaks'], ['Go deep', 'The parts that deserve real thought'], ['Code', 'The low-level design: classes and code'], ['Break it', 'Assume everything fails'], ['Explain', 'Say it, get questioned, remember it']];
const refs = q => q.refs.map(r => r === '+' ? 'Added for learning' : `List ${r[0] === 'A' ? 1 : 2}, no. ${r.slice(1)}`).join(' and ');
const set = (html, o = {}) => { main.innerHTML = html; document.title = (o.title ? o.title + ' - ' : '') + 'System design course'; main.style.setProperty('--lc', o.lc || '#e6261f'); main.style.setProperty('--lo', o.lo || '#fff'); if (!o.keep) scrollTo(0, 0); };
const srcs = a => `<ul>${a.map(s => `<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join('')}</ul>`;

/* ---------- home ---------- */
const qItem = q => `<li><a href="#q-${q.id}" class="${isDone(q.id) ? 'done' : ''}" style="--lc:${q.line.color}"><i></i><b>${esc(q.title)}</b><span>${esc(q.about)}</span><span class="mut sm">${SD.levels[q.level]}, ${q.mins} min. ${refs(q)}${isDone(q.id) ? '. Done' : ''}</span></a></li>`;
const qList = f => SD.lines.map(l => { const a = SD.qs.filter(q => q.line === l && f(q)); return a.length ? `<div class="lineh" style="--lc:${l.color};--lo:${l.on}"><h3>${l.name}</h3><p>${l.about}</p></div><ul class="qs">${a.map(qItem).join('')}</ul>` : ''; }).join('') || '<p>No question matches. Clear the search or choose "Any".</p>';
const cList = () => `<div class="cs">${SD.cgroups.map(([g, t]) => `<div><h3>${t}</h3><ul>${SD.clist.filter(c => c[2] === g).map(c => `<li><a href="#c-${c[0]}">${c[1]}</a></li>`).join('')}</ul></div>`).join('')}</div>`;
const qSection = () => `<section class="band" id="qsec"><h2>All ${SD.qs.length} questions</h2><p>Every question from both of your lists is here. Where two entries asked the same thing, they share one page. The rest were added because they teach something the lists missed. Work from the top: the first line is the gentlest.</p>
<div class="filters"><input type="search" id="f-text" placeholder="Search questions, companies or concepts" aria-label="Search questions"><select id="f-level" aria-label="Level"><option value="">Any level</option>${[1, 2, 3, 4].map(i => `<option value="${i}">${SD.levels[i]}</option>`).join('')}</select><select id="f-src" aria-label="Source"><option value="">Any source</option><option value="A">My first list</option><option value="B">My second list</option><option value="+">Added for learning</option></select><select id="f-st" aria-label="Progress"><option value="">Any progress</option><option value="new">Not started</option><option value="open">Started</option><option value="done">Done</option></select></div><div id="qlist">${qList(() => 1)}</div></section>`;
function bindFilters() {
  const go = () => { const t = $('#f-text').value.toLowerCase().trim(), lv = $('#f-level').value, sr = $('#f-src').value, st = $('#f-st').value;
    $('#qlist').innerHTML = qList(q => (!t || (q.title + ' ' + q.about + ' ' + q.asked.join(' ') + ' ' + q.concepts.map(c => SD.cmeta[c].title).join(' ') + ' ' + q.line.name).toLowerCase().includes(t)) && (!lv || q.level == lv) && (!sr || q.refs.some(r => r[0] === sr)) && (!st || (st === 'done' ? isDone(q.id) : st === 'open' ? !isDone(q.id) && S.seen[q.id]?.length : !isDone(q.id) && !S.seen[q.id]?.length))); };
  ['#f-text', '#f-level', '#f-src', '#f-st'].forEach(s => $(s).addEventListener('input', go));
}
let mapRO;
function drawMap() {
  const svg = $('#map'); if (!svg) return; const W = svg.clientWidth, wide = W > 640, n = SD.lines.length, gap = wide ? 50 : 54, H = gap * n + 16; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
  const mid = H / 2 + 6; let a = '', b = '';
  SD.lines.forEach((l, i) => {
    const y = 34 + i * gap, yb = mid + (i - (n - 1) / 2) * 7, dy = Math.abs(y - yb), x1 = wide ? 70 + dy : 12, qs = SD.qs.filter(q => q.line === l), x0 = wide ? 270 : 12, step = (W - 16 - x0) / Math.max(11.2, Math.max(...SD.lines.map(m => SD.qs.filter(q => q.line === m).length)) - 1),
 xe = x0 + step * (qs.length - 1);
    a += `<path d="${wide ? `M14 ${yb}H70L${x1} ${y}` : `M12 ${y}`}H${xe}" fill="none" stroke="${l.color}" stroke-width="7" stroke-linejoin="round"/><text x="${wide ? x0 - 9 : 4}" y="${y - 15}">${l.name}</text>`;
    qs.forEach((q, k) => b += `<a href="#q-${q.id}" data-q="${q.id}" aria-label="${esc(q.title)}"><circle cx="${x0 + step * k}" cy="${y}" r="17" fill="transparent"/><circle class="st ${isDone(q.id) ? 'done' : ''}" cx="${x0 + step * k}" cy="${y}" r="${wide ? 8 : 7}"/></a>`);
  });
  svg.innerHTML = a + (wide ? `<rect x="6" y="${mid - 36}" width="18" height="72" rx="9" class="st"/>` : '') + b;
}
function home(sec) {
  const d = due(), n = SD.qs.filter(q => isDone(q.id)).length, last = SD.byId[S.last], first = SD.byId['scale-an-app'];
  set(`<section class="band hero"><h1>Learn system design one stop at a time</h1><p>${SD.qs.length} design questions and ${SD.clist.length} concepts, worked through the way an experienced engineer thinks: ask, size, draw, break it, fix it. Each one covers both levels: the high-level design of the whole system, and the low-level design of the classes and code inside it.</p>

<div class="row"><a class="btn go" href="#method">Start with the method</a>${last ? `<a class="btn" href="#q-${last.id}">Continue: ${esc(last.title)}</a>` : `<a class="btn" href="#q-${first.id}">Open the first question</a>`}</div>
<svg id="map" role="group" aria-label="Map of all questions, one coloured line per topic"></svg><div class="read" id="read" aria-live="polite"><b>Each circle is a question.</b> Point at one to see its name, or open it. Dark circles are the ones you have finished.</div></section>
<section class="band soft"><h2>Your progress</h2><p>${n ? `You have finished <b>${n} of ${SD.qs.length}</b> questions.` : 'Nothing finished yet. A question counts as done when you rate your confidence at its last stop.'} Progress is saved in this browser only.</p>
${d.length ? `<h3>Review today</h3><p>You rated these a while ago. Try to draw each one from memory before you open it.</p><ul class="qs">${d.slice(0, 6).map(qItem).join('')}</ul>` : ''}<div class="row"><a class="btn" href="#mindmap">Open the mind map</a><a class="btn" href="#plan">See the 12-week study plan</a>
<a class="btn" href="#practice">Practise with flashcards</a></div></section>
<section class="band"><h2>Every question has the same ten stops</h2><p>The order is the lesson. Most beginners jump straight to the sixth stop. Experienced engineers spend real time on the first five. The first seven are high-level design (HLD): the boxes and how they talk. The Code stop is low-level design (LLD): the classes and code inside one box.</p><p>Each stop opens with a chapter of the design story: what we are trying to achieve there, the first idea that comes to mind and why it is not enough, and what we do instead. At the forks in the road you see every serious option, choose one yourself, then read why we picked ours and not the others, and what would change our mind. If you prefer to read from start to finish, every question also has a "Read the whole design as one story" button.</p>
<ol class="stops">${STEPS.map(s => `<li><b>${s[0]}</b>${s[1]}</li>`).join('')}</ol></section>
${qSection()}<section class="band soft" id="csec"><h2>${SD.clist.length} concepts</h2><p>You do not need these before you start. Open one when a question uses it. Dotted words inside a question show a short explanation when you select them.</p>${cList()}</section>`, { keep: !!sec });
  bindFilters(); drawMap(); mapRO?.disconnect();
 mapRO = new ResizeObserver(drawMap); mapRO.observe($('#map'));
  const show = e => { const a = e.target.closest('[data-q]'); if (a) { const q = SD.byId[a.dataset.q]; $('#read').innerHTML = `<b>${esc(q.title)}</b> <span class="mut">${SD.levels[q.level]}, ${q.mins} min</span><br>${esc(q.about)}`; } };
  $('#map').addEventListener('pointerover', show); $('#map').addEventListener('focusin', show);
  if (sec) $(sec).scrollIntoView();
}

/* ---------- diagram ---------- */
function shape(k, w, h) {
  const x = -w / 2, y = -h / 2;
  if (k === 'db' || k === 'blob') return `<path class="sh" d="M${x} ${y + 7}a${w / 2} 7 0 0 1 ${w} 0v${h - 14}a${w / 2} 7 0 0 1 ${-w} 0zM${x} ${y + 7}a${w / 2} 7 0 0 0 ${w} 0"/>`;
  if (k === 'queue') return `<path class="sh" d="M${x} ${y}h${w}v${h}h${-w}zM${x + 7} ${y}v${h}M${x + 14} ${y}v${h}M${-x - 7} ${y}v${h}M${-x - 14} ${y}v${h}"/>`;
  const r = k === 'client' ? h / 2 : k === 'lb' ? 4 : 10;
  return `<rect class="sh" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${k === 'cache' || k === 'external' ? 'stroke-dasharray="' + (k === 'cache' ? '3 3' : '10 5') + '"' : ''}/>` + (k === 'worker' ? `<path class="sh" d="M${x + 10} ${-y}v5h${w - 20}v-5" style="fill:none"/>` : k === 'lb' ? `<path class="sh" d="M${x} ${y}v${h}" style="stroke-width:7"/>` : '');
}
const KIND = { client: 'Client', lb: 'Load balancer', service: 'Service', worker: 'Background worker', db: 'Database', cache: 'Cache (in memory)', queue: 'Queue or log', blob: 'Object storage', external: 'Outside system' };
function diagram(box, d) {
  const CW = 216, CH = 108, w = 138, h = 56, N = Object.fromEntries(d.nodes.map(n => [n.id, { ...n, x0: n.c * CW + 100, y0: n.r * CH + 54 }])), V = Object.values(N);
  const minX = Math.min(...V.map(n => n.x0)) - 84, maxX = Math.max(...V.map(n => n.x0)) + 84, minY = Math.min(...V.map(n => n.y0)) - 44, maxY = Math.max(...V.map(n => n.y0)) + 44, W = maxX - minX, H = maxY - minY;
  const clip = (a, b, g) => { const dx = b.x0 - a.x0, dy = b.y0 - a.y0, t = Math.min((w / 2 + g) / Math.abs(dx || 1e-9), (h / 2 + g) / Math.abs(dy || 1e-9)); return [a.x0 + dx * t, a.y0 + dy * t]; };
  const eid = (a, b) => [a, b].sort().join('|'), uid = 'm' + Math.random().toString(36).slice(2, 7);
  let es = '', ls = '';
  for (const [f, t, l, as] of d.edges) { const A = N[f], B = N[t], [x1, y1] = clip(A, B, 2), [x2, y2] = clip(B, A, 7); es += `<line class="ed ${as ? 'as' : ''}" data-e="${eid(f, t)}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#${uid})"/>`;
    if (l) { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, flat = Math.abs(y1 - y2) < 4; const sp = l.lastIndexOf(' '), two = Math.abs(x1 - x2) < 100 && Math.abs(x1 - x2) > 10 && l.length > 9 && sp > 0 ? [l.slice(0, sp), l.slice(sp + 1)] : [l]; ls += two.map((s, i) => `<text class="e" x="${mx}" y="${flat ? my - 11 - (two.length - 1 - i) * 14 : my + (i - (two.length - 1) / 2) * 14}"
>${esc(s)}</text>`).join(''); } }
  const ns = V.map(n => { const t = n.l.split('\n'); return `<g class="n" data-n="${n.id}" transform="translate(${n.x0} ${n.y0})" tabindex="0" role="button" aria-label="${esc(n.l.replace('\n', ' '))}">${shape(n.kind, w, h)}${t.map((s, i) => `<text y="${(i - (t.length - 1) / 2) * 16 + (n.kind === 'db' || n.kind === 'blob' ? 4 : 0)}">${esc(s)}</text>`).join('')}</g>`; }).join('');
  box.innerHTML = `<div class="dia"><div class="scroll"><svg viewBox="${minX} ${minY} ${W} ${H}" style="min-width:${Math.round(W * .86)}px;max-width:${Math.round(W * 1.18)}px" role="group" aria-label="Architecture diagram"><defs><marker id="${uid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--mut)"/></marker></defs>${es}${ns}${ls}<circle r="8" fill="var(--lc)" stroke="var(--bg)" stroke-width="2" hidden class="dot"/></svg></div>
<div class="bar">${d.flows.map((f, i) => `<button data-f="${i}" aria-pressed="false">Play: ${esc(f.n)}</button>`).join('')}</div><div class="say" aria-live="polite"><p><b>Select any box</b> to see why it exists and what happens if it dies. Or play a request and follow it step by step. Dashed lines are work that happens later, in the background.</p></div></div>`;
  const svg = $('svg', box), say = $('.say', box), dot = $('.dot', box); let F = null, k = 0, raf;
  const clear = () => { $$('.on,.sel', svg).forEach(e => e.classList.remove('on', 'sel')); cancelAnimationFrame(raf); dot.setAttribute('hidden', ''); };
  const pick = id => { F = null; $$('[data-f]', box).forEach(b => b.setAttribute('aria-pressed', false)); clear(); const n = N[id]; $(`[data-n="${id}"]`, svg).classList.add('on'); $$('.ed', svg).forEach(e => e.dataset.e.split('|').includes(id) && e.classList.add('on')); say.innerHTML = `<p><b>${esc(n.l.replace('\n', ' '))}</b> <span class="mut">${KIND[n.kind]}</span></p><p>${L(n.d)}</p><p><b>If it dies:</b> ${L(n.x)}</p>`; };
  const step = () => { clear(); const [a, b, t] = F.steps[k], A = N[a], B = N[b]; $(`[data-n="${b}"]`, svg).classList.add('on'); $(`[data-n="${a}"]`, svg).classList.add('sel'); $(`[data-e="${eid(a, b)}"]`, svg)?.classList.add('on');
    const sc = svg.parentElement; if (sc.scrollWidth > sc.clientWidth) sc.scrollLeft = ((A.x0 + B.x0) / 2 - minX) / W * sc.scrollWidth - sc.clientWidth / 2;
    say.innerHTML = `<p class="mut">${esc(F.n)}, step
 ${k + 1} of ${F.steps.length}: ${esc(A.l.replace('\n', ' '))} to ${esc(B.l.replace('\n', ' '))}</p><p>${L(t)}</p><div class="row"><button data-s="-1" ${k ? '' : 'disabled'}>Back</button><button class="go" data-s="1">${k < F.steps.length - 1 ? 'Next step' : 'Play again'}</button></div>`;
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) { dot.removeAttribute('hidden'); const [x1, y1] = clip(A, B, 2), [x2, y2] = clip(B, A, 7), t0 = performance.now(); const tick = now => { const p = Math.min(1, (now - t0) / 800), e = p * p * (3 - 2 * p); dot.setAttribute('cx', x1 + (x2 - x1) * e); dot.setAttribute('cy', y1 + (y2 - y1) * e); if (p < 1) raf = requestAnimationFrame(tick); else dot.setAttribute('hidden', ''); }; raf = requestAnimationFrame(tick); } };
  box.onclick = e => { const n = e.target.closest('[data-n]'), f = e.target.closest('[data-f]'), s = e.target.closest('[data-s]');
    if (n) pick(n.dataset.n); else if (f) { F = d.flows[f.dataset.f]; k = 0; $$('[data-f]', box).forEach(b => b.setAttribute('aria-pressed', b === f)); step(); }
    else if (s) { const back = s.dataset.s === '-1'; k = back ? k - 1 : k < F.steps.length - 1 ? k + 1 : 0; step(); ($(back ? '[data-s="-1"]:not(:disabled)' : '[data-s="1"]', say) || $('[data-s="1"]', say)).focus({ preventScroll: true }); } };
  box.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.n) { e.preventDefault(); pick(e.target.dataset.n); } };
}

/* ---------- estimate ---------- */
function estimate(box, est) {
  const v = Object.fromEntries(est.inputs.map(i => [i.k, i.v])), log = i => i.max / i.min >= 50;
  const pos = i => log(i) ? Math.log(i.v / i.min) / Math.log(i.max / i.min) * 1000 : (i.v - i.min) / ((i.max - i.min) || 1) * 1000;
  box.innerHTML = `<div class="est"><div><h3 style="margin-top:0">Drag to change the assumptions</h3>${est.inputs.map(i => `<label><span>${i.l}<output id="o-${i.k}"></output></span><input type="range" id="r-${i.k}" min="0" max="1000" value="${pos(i)}" aria-label="${esc(i.l)}"></label>`).join('')}<button data-reset>Reset to our assumptions</button></div><ol></ol></div>`;
  const draw = () => { for (const i of est.inputs) { const t = fmt(v[i.k], i.u); $('#o-' + i.k, box).textContent = t; $('#r-' + i.k, box).setAttribute('aria-valuetext', t); } $('ol', box).innerHTML = est.rows.map(r => `<li>${r.l}<b>${fmt(r.f(v), r.u)}</b><span>${L(r.n)}</span></li>`).join(''); };
  est.inputs.forEach(i => $('#r-' + i.k, box).addEventListener('input', e => { const t = e.target.value / 1000; let x = log(i) ? i.min * (i.max / i.min) ** t : i.min + (i.max - i.min) * t; x = sig(x, 2); if (Number.isInteger(i.v) && Number.isInteger(i.min)) x = Math.round(x); v[i.k] = Math.min(i.max, Math.max(i.min, x)); draw(); }));
  $('[data-reset]', box).onclick = () => { est.inputs.forEach(i => { v[i.k] = i.v; $('#r-' + i.k, box).value = pos(i); }); draw(); };
  draw();
}

/* ---------- quiz ---------- */
const quizHTML = qz => qz.map((z, i) => `<fieldset class="qz" data-z="${i}"><legend>${L(z.q)}</legend>${z.o.map((o, k) => `<button data-o="${k}">${L(o)}</button>`).join('')}<p hidden></p></fieldset>`).join('');
function bindQuiz(box, qz, onEnd) {
  let right = 0, n = 0;
  box.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; const f = b.closest('[data-z]'), z = qz[f.dataset.z]; if (f.dataset.d) return; f.dataset.d = 1; n++; const ok = +b.dataset.o === z.a; right += ok; b.classList.add(ok ? 'yes' : 'no'); $$('button', f)[z.a].classList.add('yes'); const p = $('p', f); p.hidden = false; p.innerHTML = `<b>${ok ? 'Right.' : 'Not quite.'}</b> ${L(z.why)}`; if (n === qz.length) onEnd?.(right, n); });
}

/* ---------- question page ---------- */
const DT = (s, b, o) => `<details ${o ? 'open' : ''}><summary>${s}</summary><div>${b}</div></details>`;
const para = s => /<(p|ul|ol|table)\b/.test(s || '') ? L(s) : `<p>${L(s)}</p>`;
const verdict = f => `<p class="fpick">We chose: ${L(f.opts[f.pick].n)}</p>${para(f.because)}<h4>What would change our mind</h4>${para(f.change)}`;
const forkHTML = (f, i, open) => `<div class="fork" data-fork="${i}"><p class="fk">Fork in the road</p><h3>${L(f.q)}</h3>${para(f.ctx)}<div class="fopts">${f.opts.map((o, k) => `<div class="fopt${open && k === f.pick ? ' yes' : ''}" data-fo="${k}"><h4>${L(o.n)}</h4><p>${L(o.how)}</p><dl><dt>Where it shines</dt><dd>${L(o.wins)}</dd><dt>Where it hurts</dt><dd>${L(o.hurts)}</dd><dt>Pick it when</dt><dd>${L(o.fits)}</dd></dl>${open ? '' : `<button data-fp="${k}">I would pick this</button>`}</div>`).join('')}</div>${open ? '' : '<div class="row"><button data-fshow>Show our reasoning</button></div>'}<div class="fverdict"${open ? '' : ' hidden'}>${open ? verdict(f) : ''}</div></div>`;
const readMins = t => Math.max(1, Math.round((t.aim + t.ch.join(' ') + t.forks.map(f => [f.q, f.ctx, f.because, f.change, ...f.opts.flatMap(o => [o.n, o.how, o.wins, o.hurts, o.fits])].join(' ')).join(' ')).replace(/<[^>]+>/g, ' ').split(/\s+/).length / 200));
function lldHTML(c) {
  const d = c.lld; if (!d) return '<p class="lead">The low-level design for this question is not written yet.</p>';
  const names = d.classes.map(k => k.n).sort((a, b) => b.length - a.length), rx = names.length ? new RegExp('\\b(' + names.map(n => n.replace(/[^\w]/g, '')).join('|') + ')\\b', 'g') : null;
  const mark = s => rx ? s.replace(rx, '<b class="cn" data-cn="$1" tabindex="0">$1</b>') : s;
  const card = k => `<div class="cls" data-card="${esc(k.n)}"><p class="clk">${esc(k.kind || 'class')}${k.is ? ` <span>${/interface/.test(k.kind || '') ? 'extends' : 'implements or extends'} ${mark(esc(k.is))}</span>` : ''}</p><h4>${esc(k.n)}</h4><p>${L(k.role)}</p>${k.has?.length ? `<p class="clh">Holds</p><ul>${k.has.map(x => `<li><code>${mark(esc(x))}</code></li>`).join('')}</ul>` : ''}${k.does?.length ? `<p class="clh">Does</p><ul>${k.does.map(x => `<li><code>${mark(esc(x))}</code></li>`).join('')}</ul>` : ''}</div>`;
  return `<p class="lead">High-level design draws the boxes. Low-level design opens one box and decides the classes, interfaces and code inside it. In a high-level interview you may only sketch this. In a low-level interview it is the main event.</p>
<div class="key"><h3 style="margin:0">Where we zoom in</h3><p>${L(d.zoom)}</p></div>
<h3>The classes</h3><p>Select a highlighted name to jump to its class.</p><div class="clss">${d.classes.map(card).join('')}</div>
<h3>How one request moves through the objects</h3><ol class="flowl">${d.flow.map(s => `<li>${mark(L(s))}</li>`).join('')}</ol>
<h3>Design patterns used</h3><table class="stack"><thead><tr><th style="width:20%">Pattern</th><th style="width:22%">Where</th><th>Why it helps here</th></tr></thead><tbody>${d.patterns.map(p => `<tr><td data-l="Pattern"><b>${L(p.p)}</b></td><td data-l="Where">${mark(L(p.where))}</td><td data-l="Why">${L(p.why)}</td></tr>`).join('')}</tbody></table>
<h3>The code that matters</h3><p class="mut sm">${esc(d.code.lang || 'Java')}. Only the core logic, not the whole program.</p><div class="row" style="justify-content:flex-end"><button data-copy>Copy the code</button></div>${pre(d.code.src)}
<div class="two"><div><h3>Threads and shared state</h3><div>${/<p|<ul/.test(d.conc) ? L(d.conc) : `<p>${L(d.conc)}</p>`}</div></div><div><h3>Changing it later</h3><div>${/<p|<ul/.test(d.extend) ? L(d.extend) : `<p>${L(d.extend)}</p>`}</div></div></div>
<h3>Testing it</h3><div>${/<p|<ul/.test(d.test) ? L(d.test) : `<p>${L(d.test)}</p>`}</div>`;
}
function sections(q, c, t) {
  const fk = t?.forks?.length, decs = fk ? '' : `<h3 style="font-size:26px;margin-top:2em">Decisions: choose before you read</h3><p>Pick an option, then compare your reason with ours. The reason matters more than the pick.</p>${c.decisions.map((d, i) => `<div data-dec="${i}"><h3>${L(d.q)}</h3><div class="opts">${d.options.map((o, k) => `<button data-p="${k}"><b>${L(o.n)}</b><span class="g">${L(o.good)}</span><span class="b">${L(o.bad)}</span></button>`).join('')}</div><div class="verdict" hidden></div></div>`).join('')}`;
  const base = [
    `<p class="quote">${L(c.story)}</p><div class="key"><h3 style="margin:0">What is actually hard</h3><p>${L(c.core)}</p></div>
<h3>Try it first</h3><p>Give yourself five minutes. Write what you would build and what worries you. It will be wrong in places, and that is what makes the rest stick: a guess you made gives the answer somewhere to land.</p><textarea id="n-${q.id}" aria-label="Your first attempt" placeholder="My first idea is...">${esc(S.notes[q.id] || '')}</textarea><p class="mut sm">Saved in this browser as you type. Come back and compare at the last stop.</p>
${(SD.scen || []).some(s => s.qs.includes(q.id)) ? `<h3>Situations it trains</h3><p>The same situations come back in many questions. See them all on the <a href="#mindmap">mind map</a>.</p><ul class="chips">${SD.scen.filter(s => s.qs.includes(q.id)).map(s => `<li><a href="#mindmap-${s.id}">${s.name}</a></li>`).join('')}</ul>` : ''}<h3>Concepts you will meet</h3><p>No need to study these first. Open one if the word is new.</p><ul class="chips">${q.concepts.map(k => `<li><a data-c="${k}" href="#c-${k}">${SD.cmeta[k].title}</a></li>`).join('')}</ul>`,
    `<p class="lead">A vague request has many right answers. These questions make it have one. For each, think about why you would ask before you open it.</p>${c.clarify.map(x => DT(L(x.q), `<dl><dt>We will assume</dt><dd>${L(x.a)}</dd><dt>Why it changes the design</dt><dd>${L(x.why)}</dd></dl>`)).join('')}`,
    `<div class="two"><div><h3>It must</h3><ul>${c.fr.map(x => `<li>${L(x)}</li>`).join('')}</ul></div><div><h3>We leave out, on purpose</h3><ul>${c.out.map(x => `<li>${L(x)}</li>`).join('')}</ul></div></div><h3>How good it must be</h3><p>These are called non-functional requirements. They decide the architecture more than the features do.</p><table class="stack"><thead><tr><th>Quality</th><th>Target</th><th>Why we care</th></tr></thead><tbody>${c.nfr.map(x => `<tr><td data-l="Quality"><b>${L(x.k)}</b></td><td data-l="Target">${L(x.v)}</td><td data-l="Why">${L(x.why)}</td></tr>`).join('')}</tbody></table>`,
    c.est ? `<p class="lead">The goal is the right number of zeros, not the right number. Change an assumption and see which results move.</p><div data-est></div><div class="key"><h3 style="margin:0">So what?</h3><p>${L(c.est.so)}</p></div>` : `<p class="lead">${L(c.noest)}</p>`,
    `<p class="lead">Agree on the edges before drawing the middle.</p><h3>The interface</h3>${c.api.map(a => `${pre(a.sig)}<p>${L(a.d)}</p>`).join('')}<h3>The data</h3>${c.data.map(t => `<div class="tbl"><h4><code>${esc(t.t)}</code> <span class="mut">${L(t.store)}</span></h4><table><tbody>${t.cols.map(k => `<tr><td><code>${esc(k[0])}</code></td><td>${L(k[1])}</td><td>${L(k[2] || '')}</td></tr>`).join('')}</tbody></table><p>${L(t.why)}</p></div>`).join('')}`,
    `<p class="lead">Nobody designs the final version first. Walk through the versions in order and, before you move on, say what you think will break.</p><div class="evo" role="group" aria-label="Versions">${c.evolve.map((e, i) => `<button data-v="${i}" aria-pressed="${!i}">${i + 1}. ${e.n}</button>`).join('')}</div><div class="evop" id="evop" aria-live="polite"></div><h3>The design we end up with</h3><div data-dia></div>`,
    `<div class="big">${c.deep.map((d, i) => DT(L(d.t), L(d.h) + (d.code ? pre(d.code) : ''), !i)).join('')}</div>${decs}`,
    lldHTML(c),
    `<p class="lead">For each event, say what the user would see. Then open the answer.</p>${c.failures.map(f => DT(L(f.if), `<p>${L(f.then)}</p>`)).join('')}<h3 style="font-size:26px;margin-top:2em">Mistakes beginners make here</h3><table class="stack"><thead><tr><th style="width:42%">The mistake</th><th>Do this instead</th></tr></thead><tbody>${c.mistakes.map(m => `<tr><td data-l="Mistake">${L(m.m)}</td><td data-l="Instead">${L(m.fix)}</td></tr>`).join('')}</tbody></table>`,
    `<h3>The one-minute version</h3><p>Cover this and try to say it yourself first. Aloud, not in your head.</p>${DT('Show a spoken example', `<p class="quote">${L(c.pitch)}</p>`)}${c.twists ? `<h3>The interviewer changes the rules</h3><p>Memorised designs break here. Before you open each one, say which stop you would go back to and what would change.</p>${c.twists.map(t => DT(L(t.q), `<p>${L(t.a)}</p>`)).join('')}` : ''}<h3>What a senior engineer will ask next</h3>
${c.asks.map(a => DT(L(a.q), `<p>${L(a.a)}</p>`)).join('')}<h3>Check yourself</h3><div data-quiz>${quizHTML(c.quiz)}</div><p data-score class="lead" aria-live="polite"></p>
<h3>What to carry to other designs</h3><ul>${c.recap.map(r => `<li>${L(r)}</li>`).join('')}</ul>${S.notes[q.id] ? DT('Compare with your first attempt', `<p style="white-space:pre-wrap">${esc(S.notes[q.id])}</p>`) : ''}
<div class="key"><h3 style="margin:0">Could you draw this tomorrow without looking?</h3><p>Your answer sets when this question comes back for review on the home page.</p><div class="row" data-conf><button data-r="1">Not yet</button><button data-r="2">Roughly</button><button data-r="3">Yes</button></div><p data-confsay aria-live="polite"></p></div><h3>Read more</h3>${srcs(c.sources)}`
  ];
  if (!t) return base;
  return base.map((h, k) => {
    const here = t.forks.map((f, i) => [f, i]).filter(([f]) => f.at === k);
    return (k ? '' : `<div class="key"><h3 style="margin:0">What we are trying to achieve</h3>${para(t.aim)}</div>`) + `<div class="tale"><p class="fk">The story</p>${para(t.ch[k])}</div><p class="fk ref">Work through it</p>` + h +
      (here.length ? `<h3 class="forksh">Forks in the road</h3><p>Each fork is a choice we had to make here. Read the options, decide what you would pick and why, then open our reasoning.</p>${here.map(([f, i]) => forkHTML(f, i)).join('')}` : '');
  });
}

/* ---------- the whole design as one story ---------- */
async function storyPage(id) {
  const q = SD.byId[id]; if (!q) return home(); const [c, t] = await Promise.all([loadQ(id), loadT(id)]); if (location.hash !== '#story-' + id) return;
  if (!c || !t) return location.replace('#q-' + id);
  const nx = SD.qs[SD.qs.indexOf(q) + 1];
  set(`<header class="band qh"><a href="#q-${id}">${esc(q.title)}: interactive version</a><h1>${esc(q.title)}: the design story</h1><p>${esc(q.about)}</p><div class="sm">About ${readMins(t)} minutes of reading. Every fork shows all the options, our choice and the reasons. For the sliders, the diagram tour, the quiz and your notes, open the <a href="#q-${id}">interactive version</a>.</div></header>
<article class="step storyp"><nav class="toc" aria-label="Contents"><h2>Contents</h2><ol><li><a href="#" data-to="aim">What we are trying to achieve</a></li>${STEPS.map((s, k) => `<li><a href="#" data-to="ch${k}">${s[0]}: ${s[1]}</a></li>`).join('')}<li><a href="#" data-to="carry">What to carry to other designs</a></li></ol></nav>
<section id="aim" class="chap"><h2>What we are trying to achieve</h2><div class="tale">${para(t.aim)}</div></section>
${STEPS.map((s, k) => `<section id="ch${k}" class="chap"><p class="fk">Stop ${k + 1} of ${STEPS.length}</p><h2>${s[0]}: ${s[1]}</h2><div class="tale">${para(t.ch[k])}</div>${k === 5 ? '<h3>The design we end up with</h3><div data-dia></div>' : ''}${t.forks.map((f, i) => [f, i]).filter(([f]) => f.at === k).map(([f, i]) => forkHTML(f, i, 1)).join('')}<p class="sm"><a href="#q-${id}" data-stop="${k}">Practise this stop in the interactive version</a></p></section>`).join('')}
<section id="carry" class="chap"><h2>What to carry to other designs</h2><ul>${c.recap.map(r => `<li>${L(r)}</li>`).join('')}</ul><h3>Read more</h3>${srcs(c.sources)}</section></article>
<div class="nextbar"><a class="btn" href="#q-${id}">Interactive version</a>${nx ? `<a class="btn go" href="#story-${nx.id}">Next story: ${esc(nx.title)}</a>` : ''}</div>`, { title: q.title + ': the design story', lc: q.line.color, lo: q.line.on });
  diagram($('[data-dia]'), c.diagram);
  main.onclick = e => { const a = e.target.closest('[data-stop]'); if (a) { (S.at ||= {})[id] = +a.dataset.stop; save(); return; } const to = e.target.closest('[data-to]'); if (to) { e.preventDefault(); $('#' + to.dataset.to).scrollIntoView(); } };
}
async function question(id) {
  const q = SD.byId[id]; if (!q) return home(); const [c, T] = await Promise.all([loadQ(id), loadT(id)]); if (location.hash !== '#q-' + id) return;
  if (!c) return set(`<section class="band"><h1>${esc(q.title)}</h1><p>This page could not be loaded. Check that the file <code>data/q/${id}.js</code> is there, then reload.</p></section>`);
  S.last = id; save(); const i = SD.qs.indexOf(q), nx = SD.qs[i + 1], secs = sections(q, c, T); let cur = Math.min(S.at?.[id] ?? 0, STEPS.length - 1);
  set(`<header class="band qh"><a href="#line-${q.line.id}">${q.line.name}</a><h1>${esc(q.title)}</h1><p>${esc(q.about)}</p><div class="sm">${SD.levels[q.level]}, about ${q.mins} minutes. ${refs(q)}.${q.asked.length ? ` You listed it as asked at ${esc(q.asked.join(', '))}.` : ''}</div>${T ? `<div class="row" style="margin-top:14px"><a class="btn" href="#story-${id}">Read the whole design as one story, about ${readMins(T)} minutes</a></div>` : ''}</header>
<div class="steps scroll" role="group" aria-label="Stops">${STEPS.map((s, k) => `<button data-go="${k}"><i></i>${s[0]}</button>`).join('')}</div>
${secs.map((h, k) => `<section class="step" data-step="${k}"><h2>${STEPS[k][1]}</h2>${h}</section>`).join('')}
<div class="nextbar"><button data-mv="-1">Back</button><button data-all aria-pressed="${!!S.all}">Show all stops on one page</button><button class="go" data-mv="1"></button></div>`, { title: q.title, lc: q.line.color, lo: q.line.on });
  if (c.est) estimate($('[data-est]'), c.est); diagram($('[data-dia]'), c.diagram);
  const evo = k => { const e = c.evolve[k]; $$('[data-v]').forEach((b, j) => b.setAttribute('aria-pressed', j === k)); $('#evop').innerHTML = `<h3 style="margin-top:0">${e.n}</h3><p>${L(e.how)}</p>${DT(k === c.evolve.length - 1 ? 'Where does this stop being enough?' : 'What breaks?', `<p>${L(e.breaks)}</p>${k < c.evolve.length - 1 ? `<button data-v2="${k + 1}">Fix it: ${c.evolve[k + 1].n}</button>` : ''}`)}`; }; evo(0);
  bindQuiz($('[data-quiz]'), c.quiz, (r, n) => { $('[data-score]').textContent = `${r} of ${n} right. ${r === n ? 'You understand this one.' : 'Reread the stops behind the ones you missed, then try again tomorrow.'}`; });
  $('#n-' + id).addEventListener('input', e => { S.notes[id] = e.target.value; save(); });
  const conf = () => { const f = S.conf[id]; $$('[data-r]').forEach(b => b.setAttribute('aria-pressed', f?.c == b.dataset.r)); $('[data-confsay]').innerHTML = f ? `Saved. It comes back on ${new Date(f.due).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}.${nx ? ` Next on the map: <a href="#q-${nx.id}">${esc(nx.title)}</a>.` : ''}` : ''; }; conf();
  const show = (k, top) => { cur = k; (S.at ||= {})[id] = k; const s = S.seen[id] ||= []; if (!s.includes(k)) s.push(k); save();
    $$('[data-step]').forEach((e, j) => { e.hidden = !S.all && j !== k; }); $$('[data-go]').forEach((b, j) => { b.classList.toggle('seen', s.includes(j)); j === k ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
    const bar = $('.steps'), b = $$('[data-go]')[k]; bar.scrollLeft = b.offsetLeft - bar.clientWidth / 2 + b.offsetWidth / 2;
    $('[data-mv="-1"]').disabled = !k; $('.nextbar [data-mv="1"]').textContent = k < STEPS.length - 1 ? `Next: ${STEPS[k + 1][0]}` : nx ? `Next question: ${nx.title}` : 'Back to the map';
    if (top) S.all ? $(`[data-step="${k}"]`).scrollIntoView() : scrollTo(0, Math.min(scrollY, $('.steps').previousElementSibling.offsetTop + $('.qh').offsetHeight - 57)); };
  show(cur);
  const jump = cn => { const k = $(`[data-card="${cn.dataset.cn}"]`); if (!k) return; k.scrollIntoView({ block: 'center' }); k.classList.remove('flash'); void k.offsetWidth; k.classList.add('flash'); };
  main.onkeydown = e => { const cn = e.target.closest?.('.cn'); if (cn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); jump(cn); } };
  main.onclick = e => { const cn = e.target.closest('.cn'); if (cn) return jump(cn); const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
    if ('copy' in d) { navigator.clipboard?.writeText(c.lld.code.src).then(() => t.textContent = 'Copied', () => t.textContent = 'Select the code and copy it'); return; }

    if (d.go) show(+d.go, 1); else if (d.mv) { const n = cur + +d.mv; n >= STEPS.length ? location.hash = nx ? 'q-' + nx.id : 'home' : show(n, 1); }
    else if ('all' in d) { S.all = !S.all; t.setAttribute('aria-pressed', S.all); show(cur, 1); }
    else if (d.v) evo(+d.v); else if (d.v2) evo(+d.v2);
    else if (d.p) { const b = t.closest('[data-dec]'), x = c.decisions[b.dataset.dec]; $$('[data-p]', b).forEach((o, j) => { o.classList.toggle('yes', j === x.pick); o.classList.toggle('no', j === +d.p && j !== x.pick); }); const v = $('.verdict', b); v.hidden = false; v.innerHTML = `<p><b>We chose ${L(x.options[x.pick].n)}.</b> ${L(x.why)}</p><p><b>What would change our mind:</b> ${L(x.flip)}</p>`; }
    else if (d.fp || 'fshow' in d) { const b = t.closest('[data-fork]'), f = T.forks[b.dataset.fork], mine = d.fp ? +d.fp : -1; $$('[data-fo]', b).forEach((o, j) => { o.classList.toggle('yes', j === f.pick); o.classList.toggle('no', j === mine && j !== f.pick); }); const v = $('.fverdict', b); v.hidden = false; v.innerHTML = (mine < 0 ? '' : `<p><b>${mine === f.pick ? 'Same choice as ours.' : 'We chose differently.'}</b> Check whether your reasons match ours. A different pick with a good reason is still good thinking.</p>`) + verdict(f); const sb = $('[data-fshow]', b); if (sb) sb.hidden = true; }
    else if (d.r) { const n = (S.conf[id]?.n || 0) + 1, days = { 1: 1, 2: 4, 3: Math.min(60, 7 * 2 ** (n - 1)) }[d.r]; S.conf[id] = { c: +d.r, n: +d.r === 1 ? 0 : n, due: Date.now() + days * DAY }; save(); conf(); } };
}

/* ---------- concept page ---------- */
function concept(id) {
  const m = SD.cmeta[id], c = SD.concepts[id]; if (!m) return home('#csec');
  if (!c) return set(`<section class="band"><h1>${m.title}</h1><p>This concept could not be loaded. Check the files in the <code>data</code> folder.</p></section>`);
  const i = SD.clist.findIndex(x => x[0] === id), pv = SD.clist[i - 1], nx = SD.clist[i + 1], used = SD.qs.filter(q => q.concepts.includes(id)), g = SD.cgroups.find(x => x[0] === m.group)[1];
  set(`<header class="band qh" style="--lc:var(--ink);--lo:var(--bg)"><a href="#concepts">${g}</a><h1>${m.title}</h1><p style="max-width:56ch">${L(c.short)}</p></header><div class="step"><h2>Picture it</h2><p class="quote">${L(c.picture)}</p><h2 style="margin-top:1.2em">The problem it solves</h2><p>${L(c.why)}</p><div data-lab></div><h2 style="margin-top:1.2em">How it works</h2><div>${/<(p|ul|ol|table)/.test(c.how) ? L(c.how) : `<p>${L(c.how)}</p>`}</div>${c.code ? pre(c.code) : ''}
<div class="two" style="margin-top:30px"><div><h3>Reach for it when</h3><ul>${c.use.map(x => `<li>${L(x)}</li>`).join('')}</ul></div><div><h3>Think twice when</h3><ul>${c.avoid.map(x => `<li>${L(x)}</li>`).join('')}</ul></div></div>
<h3>Easy to get wrong</h3><table class="stack"><thead><tr><th style="width:42%">People say</th><th>The truth</th></tr></thead><tbody>${c.confuse.map(x => `<tr><td data-l="People say">${L(x.m)}</td><td data-l="The truth">${L(x.fix)}</td></tr>`).join('')}</tbody></table>
<h3>When a senior says this</h3><table class="stack"><thead><tr><th style="width:42%">You hear</th><th>They mean</th></tr></thead><tbody>${c.senior.map(x => `<tr><td data-l="You hear">"${L(x.say)}"</td><td data-l="They mean">${L(x.mean)}</td></tr>`).join('')}</tbody></table>
<div class="key"><h3 style="margin:0">Try it at work this week</h3><p>${L(c.work)}</p></div><h3>Recall without looking</h3>${c.check.map(x => DT(L(x.q), `<p>${L(x.a)}</p>`)).join('')}${used.length ? `<h3>Questions that use it</h3><ul class="qs">${used.map(qItem).join('')}</ul>` : ''}<h3>Read more</h3>${srcs(c.sources)}</div>
<div class="nextbar">${pv ? `<a class="btn" href="#c-${pv[0]}">${pv[1]}</a>` : '<span></span>'}${nx ? `<a class="btn go" href="#c-${nx[0]}">${nx[1]}</a>` : ''}</div>`, { title: m.title, lc: '#0a5cff' });
  const lab = window.LABS?.[id]; if (lab) { const b = $('[data-lab]'); b.className = 'lab'; lab(b, { $, $$, fmt }); }
}

/* ---------- pop-up for concept words ---------- */
const pop = $('#pop'), hide = () => { pop.hidden = true; };
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-c]');
  if (!a) { if (!e.target.closest('#pop') || e.target.closest('#pop a')) hide(); return; }
  if (e.ctrlKey || e.metaKey || e.shiftKey) return; const c = SD.concepts[a.dataset.c]; if (!c) return; e.preventDefault(); e.stopPropagation();
  pop.innerHTML = `<b>${SD.cmeta[a.dataset.c].title}</b><p>${c.short}</p><a href="#c-${a.dataset.c}">Read the full concept</a>`; pop.hidden = false;
  const r = a.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth; pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left)) + 'px'; pop.style.top = (r.bottom + h + 12 < innerHeight ? r.bottom + 8 : Math.max(12, r.top - h - 8)) + 'px'; $('a', pop).focus({ preventScroll: true });
}, true);
addEventListener('keydown', e => e.key === 'Escape' && hide()); addEventListener('scroll', hide, { passive: true });

/* ---------- routes ---------- */
window.APP = { $, $$, L, esc, fmt, sig, pre, set, S, save, loadAll, loadQ, loadT, DT,
 STEPS, KEY, refs, srcs, bindQuiz };
function route() {
  hide(); main.onclick = null; window.PAGES?.stop?.(); const h = location.hash.slice(1) || 'home';
  const tab = h.startsWith('q-') || h.startsWith('story-') || h.startsWith('line-') ? 'questions' : h.startsWith('c-') ? 'concepts' : h.startsWith('mindmap') ? 'mindmap' : h; $$('#nav a').forEach(a => a.getAttribute('href') === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (h.startsWith('q-')) question(h.slice(2)); else if (h.startsWith('story-')) storyPage(h.slice(6)); else if (h.startsWith('c-')) concept(h.slice(2));
  else if (h.startsWith('line-')) { set(qSection(), { title: 'Questions' }); bindFilters(); const l = SD.lines.find(l => 'line-' + l.id === h); $$('.lineh h3').find(e => e.textContent === l?.name)?.scrollIntoView(); }
  else if (h === 'questions') { set(qSection(), { title: 'Questions' }); bindFilters(); }
  else if (h === 'concepts') set(`<section class="band"><h1>${SD.clist.length} concepts</h1><p>The vocabulary of every design discussion. Read them in any order. The ones with a hands-on lab are marked below.</p>${cList()}</section>`, { title: 'Concepts' });
  else if (h === 'mindmap' || h.startsWith('mindmap-')) window.PAGES.mindmap(h.slice(8));
  else if (window.PAGES?.[h]) window.PAGES[h](); else home();
  if (h === 'concepts') $$('.cs li a').forEach(a => { if (window.LABS?.[a.hash.slice(3)]) a.insertAdjacentHTML('beforeend', ' <span class="mut sm">lab</span>'); });
}
addEventListener('hashchange', route); route();
}
