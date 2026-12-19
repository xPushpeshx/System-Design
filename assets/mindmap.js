/* Scenario mind maps: system level (HLD) and code level (LLD). Routes: #mindmap, #mindmap-<id>, #mindmap-code */
{
const sets = () => ({ hld: { fams: SD.families, list: SD.scen, title: 'System level (HLD)', centre: ['Which situation', 'are you in?'] }, lld: { fams: SD.lldFamilies || [], list: SD.lldScen || [], title: 'Code level (LLD)', centre: ['What is your', 'code facing?'] } });
const find = id => [...SD.scen, ...(SD.lldScen || [])].find(s => s.id === id);
const two = s => { const w = s.split(' '); let best = [s, ''], d = 1e9; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), x = Math.abs(a.length - b.length); if (x < d) { d = x; best = [a, b]; } } return best.filter(Boolean); };
const strip = h => String(h).replace(/\[\[[^\]|]+\|?([^\]]*)\]\]/g, '$1').replace(/<[^>]+>/g, '').toLowerCase();

function detail(s, mode) {
  const { L, esc, pre } = APP, S2 = sets()[mode], f = S2.fams.find(x => x.id === s.f), qs = s.qs.filter(id => SD.byId[id]), tools = s.tools.filter(id => SD.cmeta[id]), ex = s.explain || SD.scenExplain?.[s.id];
  return `<div class="mmd" style="--fc:${f.color}"><p class="mut sm" style="margin:0">${S2.title}: ${f.name}</p><h3>${s.name}</h3>${ex ? `<p class="mmx">${L(ex)}</p>` : ''}
<div class="two"><div><h4>You will hear</h4><ul>${s.hear.map(h => `<li>${esc(h)}</li>`).join('')}</ul><h4>Ask first</h4><p>${L(s.ask)}</p></div>
<div><h4>First move</h4><p class="mmf">${L(s.first)}</p>${s.pats ? `<h4>Pattern names</h4><p>${s.pats.map(esc).join(', ')}</p>` : ''}<h4>Reach for</h4><ul class="chips">${tools.map(k => `<li><a data-c="${k}" href="#c-${k}">${SD.cmeta[k].title}</a></li>`).join('')}</ul></div></div>
${s.code ? `<h4>What it looks like in code</h4>${pre(s.code)}` : ''}
<h4>Watch out</h4><ul>${s.watch.map(w => `<li>${L(w)}</li>`).join('')}</ul><h4>Practise on</h4><ul class="chips">${qs.map(id => `<li><a href="#q-${id}">${esc(SD.byId[id].title)}</a></li>`).join('')}</ul>${s.pats ? `<div class="mmalso" data-pats="${esc(s.pats.join('|'))}"></div>` : ''}</div>`;
}
async function also(box) {
  const el = box.querySelector('.mmalso'); if (!el) return; const pats = el.dataset.pats.toLowerCase().split('|');
  el.innerHTML = '<p class="mut sm">Looking for this pattern in every question...</p>'; await APP.loadAll(); if (!el.isConnected) return;
  const hits = SD.qs.filter(q => SD.content[q.id]?.lld?.patterns?.some(p => pats.some(n => strip(p.p).includes(n))));
  el.innerHTML = hits.length ? `<h4>Also used in the Code stop of</h4><ul class="chips">${hits.map(q => `<li><a href="#q-${q.id}">${APP.esc(q.title)}</a></li>`).join('')}</ul>` : '';
}
function svg(mode) {
  const S2 = sets()[mode], W = 1200, H = 740, cx = 600, cy = 370, r1 = 170, r2 = 300, n = S2.list.length, ang = i => (-90 + 360 / n * (i + .5)) * Math.PI / 180;
  const P = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  let edges = '', fams = '', scs = '';
  S2.fams.forEach(f => {
    const idx = S2.list.map((s, i) => s.f === f.id ? i : -1).filter(i => i >= 0); if (!idx.length) return;
    const a = idx.reduce((t, i) => t + ang(i), 0) / idx.length, [fx, fy] = P(r1, a);
    edges += `<path class="mmf0" d="M${cx} ${cy}L${fx} ${fy}" stroke="${f.color}"/>`;
    fams += `<g class="mmfam" transform="translate(${fx} ${fy})"><rect x="-82" y="-27" width="164" height="54" rx="27" fill="${f.color}"/>${two(f.name).map((t, k, A) => `<text y="${(k - (A.length - 1) / 2) * 17 + 1}" class="mmw">${t}</text>`).join('')}</g>`;
    idx.forEach(i => { const s = S2.list[i], b = ang(i), [sx, sy] = P(r2, b), [qx, qy] = P(r1 + 60, b), c = Math.cos(b), right = c > 0.02 || (Math.abs(c) <= 0.02 && Math.sin(b) < 0), tx = sx + (right ? 19 : -19), lines = two(s.name);
      edges += `<path class="mme" data-e="${s.id}" d="M${fx} ${fy}Q${qx} ${qy} ${sx} ${sy}" stroke="${f.color}"/>`;
      scs += `<g class="mmsc" data-s="${s.id}" tabindex="0" role="button" aria-label="${s.name}"><circle cx="${sx}" cy="${sy}" r="24" fill="transparent"/><circle class="mmdot" cx="${sx}" cy="${sy}" r="10" stroke="${f.color}"/>${lines.map((t, k) => `<text x="${tx}" y="${sy + (k - (lines.length - 1) / 2) * 18}" text-anchor="${right ? 'start' : 'end'}">${t}</text>`).join('')}</g>`; });
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Mind map: ${S2.title}">${edges}<circle cx="${cx}" cy="${cy}" r="74" class="mmc"/>${S2.centre.map((t, k) => `<text x="${cx}" y="${cy + (k ? 12 : -10)}" class="mmct">${t}</text>`).join('')}${fams}${scs}</svg>`;
}

window.PAGES.mindmap = arg => {
  const { set, $, $$, esc, L } = APP; let mode = arg === 'code' || (SD.lldScen || []).some(s => s.id === arg) ? 'lld' : 'hld';
  set(`<header class="band qh" style="--lc:#101216;--lo:#fff"><h1>Mind maps of design situations</h1><p style="max-width:62ch">Interview questions differ, but the situations repeat. Spot which ones you are in, and you already know the first move, the tools and the traps. There are two maps: one for the whole system (high-level design) and one for the code inside a service (low-level design).</p></header>
<section class="band mm"><div class="row mmtabs" role="group" aria-label="Which map"><button data-m="hld">System level (HLD)</button><button data-m="lld">Code level (LLD)</button></div><p id="mmabout" class="lead"></p><div class="mmsvg"></div><div class="mmlist"></div><div id="mmp" aria-live="polite"></div></section>
<section class="band soft"><h2>Which situation is this?</h2><p>Read what someone says in a meeting and pick the situation. Most real problems are two or three at once, so the answer names the main one. The drill uses the map that is open above.</p><div class="card" style="background:var(--bg);min-height:0" id="mmq"></div></section>
<section class="band"><h2>How HLD and LLD fit together</h2><div class="two"><div><h3>High-level design</h3><p>Which boxes exist, what each one stores, how they talk, and what happens when one dies. You draw services, databases, caches and queues. The questions are about scale, consistency and failure. Each question's first seven stops are HLD.</p></div><div><h3>Low-level design</h3><p>What is inside one box: classes, interfaces, data structures, state and threads. You draw a class diagram and write the core code. The questions are about clarity, correctness under concurrency, and how easily the code absorbs change. Each question's Code stop is LLD.</p></div></div><p>In practice you move between them. A high-level decision ("codes can be counter-based or random") becomes a low-level shape (a <code>CodeGenerator</code> interface with two strategies). A high-level failure ("two servers sell one seat") becomes a low-level rule (one conditional update, never read-then-write).</p>
<h3>How to use the maps</h3><ol><li><b>While you listen.</b> Match the words you hear to the "You will hear" lines. Two or three situations usually apply.</li><li><b>Before you draw.</b> Ask the "Ask first" question of each situation. The answers decide your first move.</li><li><b>When you are stuck.</b> Walk the five branches of each map in turn. One of them is usually the part you have not thought about.</li><li><b>When the rules change.</b> A twist usually moves you into a new situation. Its first move tells you what to add.</li></ol><p>The <a href="#cheat">cheat sheet</a> has both maps as tables.</p></section>`, { title: 'Mind maps', lc: '#101216' });
  const pick = (id, go) => { const s = find(id); if (!s) return; $$('.mmsc').forEach(g => g.classList.toggle('on', g.dataset.s === id)); $$('.mme').forEach(e => e.classList.toggle('on', e.dataset.e === id));
    const p = $('#mmp'); p.innerHTML = detail(s, mode) + '<p><button id="mmb">Back to the map</button></p>'; $('#mmb').onclick = () => $('.mmsvg').scrollIntoView(); also(p);
    try { history.replaceState(null, '', '#mindmap-' + id); } catch {} if (go) { const r = p.getBoundingClientRect(); if (r.top > innerHeight * .55 || r.top < 60) p.scrollIntoView({ block: 'start' }); } };
  const draw = sel => { const S2 = sets()[mode]; $$('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode));
    $('#mmabout').textContent = mode === 'hld' ? 'Situations about the whole system: traffic, correctness, distance, data and operations.' : 'Situations inside one service: creating objects, shaping code, choosing behaviour, passing work along, and staying correct under threads and failures.';
    $('.mmsvg').innerHTML = svg(mode);
    $('.mmlist').innerHTML = S2.fams.map(f => `<h3 style="border-color:${f.color}">${f.name}</h3><p class="mut sm">${f.about}</p>${S2.list.filter(s => s.f === f.id).map(s => `<details data-s2="${s.id}"><summary>${s.name}</summary><div>${detail(s, mode)}</div></details>`).join('')}`).join('');
    if (sel && find(sel) && S2.list.includes(find(sel))) { pick(sel); const d = $(`[data-s2="${sel}"]`); if (d) d.open = true; (getComputedStyle($('.mmsvg')).display === 'none' ? d : $('.mmsvg'))?.scrollIntoView(); }
    else { $('#mmp').innerHTML = '<p class="mmhint">Select a situation on the map to see the explanation, what you will hear, what to ask first, the first move, the tools and the traps.</p>'; try { history.replaceState(null, '', mode === 'lld' ? '#mindmap-code' : '#mindmap'); } catch {} }
    ask(); };
  $$('[data-m]').forEach(b => b.onclick = () => { if (mode !== b.dataset.m) { mode = b.dataset.m; draw(); } });
  const box = $('.mmsvg');
  box.onclick = e => { const g = e.target.closest('[data-s]'); if (g) pick(g.dataset.s, true); };
  box.onkeydown = e => { const g = e.target.closest('[data-s]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(g.dataset.s, true); } };
  $('.mmlist').addEventListener('toggle', e => { if (e.target.open) also(e.target); }, true);
  /* drill */
  let score = 0, tries = 0;
  function ask() { const list = sets()[mode].list, pool = list.flatMap(s => s.hear.map(h => [h, s])), [h, s] = pool[Math.floor(Math.random() * pool.length)], opts = [s, ...list.filter(x => x !== s).sort(() => Math.random() - .5).slice(0, 3)].sort(() => Math.random() - .5);
    const q = $('#mmq'); delete q.dataset.done; q.innerHTML = `<p class="q">${esc(h)}</p><div class="opts">${opts.map(o => `<button data-o="${o.id}"><b>${o.name}</b></button>`).join('')}</div><p id="mmr" aria-live="polite"></p>`;
    $$('#mmq [data-o]').forEach(b => b.onclick = () => { if (q.dataset.done) return; q.dataset.done = 1; tries++; const ok = b.dataset.o === s.id; score += ok; $$('#mmq [data-o]').forEach(x => x.classList.toggle('yes', x.dataset.o === s.id)); if (!ok) b.classList.add('no');
      $('#mmr').innerHTML = `<b>${ok ? 'Right.' : 'Not this time.'}</b> It is mainly "${s.name}". First move: ${L(s.first)} <span class="mut">${score} of ${tries} so far.</span><br><button id="mmn" class="go" style="margin-top:12px">Another one</button>`; $('#mmn').onclick = ask; }); }
  draw(arg && arg !== 'code' ? arg : null);
};
}
