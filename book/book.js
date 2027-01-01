// LifeGame 연간 책 — 다른 탭의 기록은 읽기만 하고, 글·설정만 따로 저장함. 네트워크는 쓰지 않음
(() => {
'use strict';
const KEY = 'lifegame.book.v1', KEEP = 'lifegame.book.keep.v1', IMG_DB = 'lifegame-book';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d || 1); };
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const nextDay = (k) => { const d = parse(k); d.setDate(d.getDate() + 1); return keyOf(d); };
const arr = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const read = (key) => { try { return obj(JSON.parse(localStorage.getItem(key))); } catch (e) { return {}; } };
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const num = (v) => Number(v).toLocaleString('ko-KR');
const md = (k) => { const d = parse(k); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const MM = Array.from({ length: 12 }, (_, i) => pad(i + 1));
const BLOCKS = [0, 1, 2, 3, 5, 6, 7, 8];
const thisYear = () => String(new Date().getFullYear());

const SIZES = { A5: [148, 210], B6: [128, 182] };
// [id, 이름, 기본으로 담을지]
const PARTS = [['year', '한 해를 한눈에', 1], ['days', '매일의 한 줄', 1], ['photos', '달마다의 사진', 1], ['mandala', '만다라트', 1], ['goals', '목표', 1], ['stats', '능력치', 1],
  ['plan', '로드맵에서 끝낸 일', 1], ['travel', '여행', 1], ['trophy', '트로피', 1], ['closet', '자주 입은 옷', 0], ['body', '몸 (체중·단식)', 0], ['wealth', '부 (점수만, 금액 제외)', 0]];

/* ── 저장 ── { size, mask, by, parts, years: { '2026': { title, pre, end, next, m: { '01': 글 }, ph: { '01': [너비, 높이] } } } } */
function load() {
  const s = read(KEY);
  if (!SIZES[s.size]) s.size = 'A5';
  s.mask = String(s.mask || ''); s.by = String(s.by || '');
  s.parts = obj(s.parts);
  PARTS.forEach(([id, , on]) => { if (typeof s.parts[id] !== 'boolean') s.parts[id] = !!on; });
  s.years = obj(s.years);
  return s;
}
let state = load(), saveFailed = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; }
  catch (e) { if (!saveFailed) alert('브라우저 저장 공간이 부족해서 방금 쓴 글을 저장하지 못했어요. 글을 다른 곳에 복사해 두세요.'); saveFailed = true; }
}
function Y(y) {
  const e = state.years[y] = obj(state.years[y]);
  e.m = obj(e.m); e.ph = obj(e.ph);
  return e;
}

/* ── 사진 (IndexedDB) ── */
const openDb = () => new Promise((res, rej) => {
  const r = indexedDB.open(IMG_DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('images');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function idb(mode, run) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const t = db.transaction('images', mode), q = run(t.objectStore('images'));
    t.oncomplete = () => { db.close(); res(q && q.result); };
    t.onerror = t.onabort = () => { db.close(); rej(t.error); };
  });
}
const urls = {};
async function loadPhotos(y) {
  for (const m of Object.keys(Y(y).ph)) {
    const k = `${y}-${m}`;
    if (!urls[k]) try { const b = await idb('readonly', (s) => s.get(k)); if (b) urls[k] = URL.createObjectURL(b); } catch (e) {}
  }
}
// 캔버스에 다시 그려 저장 → 촬영 위치·기기 같은 EXIF 정보가 남지 않음
async function cleanPhoto(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', .9));
  if (!blob) throw new Error('blob');
  return { blob, size: [c.width, c.height] };
}

/* ── 한 해의 기록 모으기 ── */
function collect(y) {
  const S = window.LifeGame.data, inY = (k) => isDay(k) && k.startsWith(y + '-');
  const snap = y === thisYear() ? null : obj(read(KEEP))[y];
  const P = read('lifegame.plan.v1'), live = { goals: S.goals, mandala: S.mandala, items: arr(P.items) };
  const K = snap ? { goals: arr(snap.goals), mandala: snap.mandala || S.mandala, items: arr(snap.items) } : live;
  const Q = Object.fromEntries(S.quests.map((q) => [q.id, q]));
  const day = {}, D = (k) => day[k] || (day[k] = { q: 0, note: '' }), qn = {}, xp = {};
  const addXp = (stat, v) => { xp[stat] = (xp[stat] || 0) + v; };
  Object.entries(S.log).forEach(([k, ids]) => { if (inY(k)) arr(ids).forEach((id) => { const q = Q[id]; if (!q) return; D(k).q++; qn[id] = (qn[id] || 0) + 1; addXp(q.stat, q.xp); }); });
  Object.entries(obj(S.subLog)).forEach(([k, bs]) => { if (inY(k)) arr(bs.map(String)).forEach((b) => { D(k).q++; addXp(S.subStat[b], 10); }); });
  Object.entries(S.notes).forEach(([k, v]) => { if (inY(k) && String(v).trim()) D(k).note = String(v).trim(); });
  const M = arr(K.mandala).length === 9 ? K.mandala : null;
  if (M) BLOCKS.forEach((b) => BLOCKS.forEach((c) => { const x = M[b][c]; if (x && x.t && inY(x.d)) { D(x.d).q++; addXp(S.subStat[b], 20); } }));
  const rest = new Set(Object.keys(S.rest).filter(inY));
  let best = 0, run = 0;
  for (let k = `${y}-01-01`; k.startsWith(y); k = nextDay(k)) { if (day[k] && day[k].q) best = Math.max(best, ++run); else if (!rest.has(k)) run = 0; }
  const items = K.items.filter((x) => x.name && (parseInt(x.progress, 10) || 0) >= 100).map((x) => ({ name: x.name, ms: x.type === 'ms', at: x.type === 'ms' ? x.start : x.end })).filter((x) => inY(x.at)).sort((a, b) => a.at.localeCompare(b.at));
  const trophies = window.LifeGame.trophies.filter((t) => inY(t.at)).sort((a, b) => a.at.localeCompare(b.at));
  const T = obj(S.travel), names = (() => { try { return new Intl.DisplayNames(['ko'], { type: 'region' }); } catch (e) { return null; } })();
  const cName = (ck) => { const c = obj(obj(T.countries)[ck]), iso = String(c.iso || ck).toUpperCase(); try { if (names && /^[A-Z]{2}$/.test(iso)) return names.of(iso); } catch (e) {} return c.name || iso; };
  const places = [...new Set([...Object.keys(obj(T.countries)), ...Object.keys(obj(T.regions))])].map((ck) => ({
    name: cName(ck), isNew: inY(obj(obj(T.countries)[ck]).at), n: Object.values(obj(obj(T.regions)[ck])).filter(inY).length })).filter((p) => p.isNew || p.n);
  const assess = {}; Object.entries(S.assess).forEach(([m, v]) => { if (m.startsWith(y + '-') && Object.keys(obj(v)).length) assess[m.slice(5)] = v; });
  const W = read('lifegame.wardrobe.v1'), worn = {}, wlog = arr(W.log).filter((e) => inY(e.date));
  wlog.forEach((e) => arr(e.ids).forEach((id) => { worn[id] = (worn[id] || 0) + 1; }));
  const clothes = arr(W.items).filter((i) => worn[i.id]).map((i) => ({ name: i.name, n: worn[i.id] })).sort((a, b) => b.n - a.n).slice(0, 8);
  const B = read('lifegame.body.v1'), hrs = (f) => (new Date(f.end) - new Date(f.start)) / 36e5;
  const weights = Object.entries(obj(B.weights)).filter(([k, v]) => inY(k) && v > 0).sort((a, b) => a[0].localeCompare(b[0]));
  const fasts = arr(B.fasts).filter((f) => f.start && f.end && inY(keyOf(new Date(f.end))));
  const L = read('lifegame.wealth.v1');
  const five = [['time', '시간'], ['social', '사회'], ['mental', '정신'], ['physical', '신체'], ['financial', '재정']].map(([id, name]) => {
    const v = Object.entries(obj(L.checks)).filter(([m, c]) => m.startsWith(y + '-') && Array.isArray(obj(c)[id]) && obj(c)[id].some((x) => x != null))
      .map(([, c]) => c[id].reduce((s, x) => s + (x || 0), 0) / 8 * 10);
    return { name, v: v.length ? avg(v) : null };
  }).filter((x) => x.v != null);
  const nospend = Object.entries(obj(L.nospend)).filter(([k, v]) => inY(k) && v === 'n').length;
  return { y, S, day, rest, best, qn, Q, xp, M, goals: arr(K.goals), items, trophies, places, assess, clothes, outfits: wlog.length, weights, fasts, hrs, five, nospend, snap,
    active: Object.keys(day).filter((k) => day[k].q).length, checks: Object.values(day).reduce((s, d) => s + d.q, 0), notes: Object.keys(day).filter((k) => day[k].note).sort() };
}
function monthFacts(R, m) {
  const pre = `${R.y}-${m}-`, ks = Object.keys(R.day).filter((k) => k.startsWith(pre));
  const as = Object.values(obj(R.assess[m])).filter((v) => typeof v === 'number');
  return { q: ks.reduce((s, k) => s + R.day[k].q, 0), act: ks.filter((k) => R.day[k].q).length, notes: ks.filter((k) => R.day[k].note).sort(),
    rest: [...R.rest].filter((k) => k.startsWith(pre)).length, trophies: R.trophies.filter((t) => t.at.startsWith(pre)), items: R.items.filter((x) => x.at.startsWith(pre)), score: as.length ? avg(as) : null };
}
const factLine = (f) => [f.q && `퀘스트 ${f.q}번`, f.act && `움직인 날 ${f.act}일`, f.notes.length && `한 줄 ${f.notes.length}개`, f.rest && `쉰 날 ${f.rest}일`, f.score != null && `상태 점수 평균 ${n1(f.score)}`].filter(Boolean).join(', ');

/* ── 책 내용 ── 각 장은 { toc, html: [블록…] } */
let mask = (s) => s;
function setMask() {
  const ws = state.mask.split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
  const re = ws.length ? new RegExp(ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi') : null;
  mask = (s) => (re ? String(s ?? '').replace(re, '○○') : String(s ?? ''));
}
const u = (s) => esc(mask(s));
const H = (t) => `<h3 class="ch keep">${t}</h3>`, SH = (t) => `<h4 class="sh keep">${t}</h4>`;
const row = (a, b = '') => `<div class="row"><span>${a}</span><span>${b}</span></div>`;
const bars = (a, v, max, b) => `<div class="bars"><span>${a}</span><u><i style="width:${max ? Math.max(0, Math.min(100, v / max * 100)) : 0}%"></i></u><span>${b}</span></div>`;
const paras = (s) => String(s).split(/\n/).filter((x) => x.trim()).map((x) => `<p class="p" data-split>${u(x.trim())}</p>`);
const dot = (R, k) => (R.day[k] ? 'a' : R.rest.has(k) ? 'r' : '');
function yearDots(R) {
  let h = '';
  MM.forEach((m, i) => { const n = new Date(+R.y, i + 1, 0).getDate(); for (let d = 1; d <= 31; d++) h += `<i class="${d > n ? 'x' : dot(R, `${R.y}-${m}-${pad(d)}`)}"></i>`; });
  return `<div class="yr">${h}</div>`;
}
const defTitle = (y) => `${y}년의 나`;

function compose(R) {
  const E = Y(R.y), on = state.parts, ch = [], S = R.S, [pw, ph] = SIZES[state.size];
  if (E.pre && E.pre.trim()) ch.push({ toc: '여는 글', html: [H('여는 글'), ...paras(E.pre)] });

  if (on.year) {
    const top = Object.entries(R.qn).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const rows = [['퀘스트를 한 날', R.active && `${num(R.active)}일`], ['완료한 퀘스트', R.checks && `${num(R.checks)}번`], ['가장 길게 이어 간 기록', R.best && `${num(R.best)}일`], ['남긴 한 줄', R.notes.length && `${num(R.notes.length)}개`],
      ['일부러 쉰 날', R.rest.size && `${num(R.rest.size)}일`], ['얻은 트로피', R.trophies.length && `${num(R.trophies.length)}개`], ['끝낸 일', R.items.length && `${num(R.items.length)}개`]].filter((r) => r[1]);
    if (rows.length) ch.push({ toc: '한 해를 한눈에', html: [H('한 해를 한눈에'), ...rows.map(([a, b]) => row(a, b)), ...(top.length ? [SH('가장 많이 한 퀘스트'), ...top.map(([id, n]) => row(u(R.Q[id].name), `${num(n)}번`))] : [])] });
  }

  MM.forEach((m, i) => {
    const f = monthFacts(R, m), text = String(E.m[m] || '').trim(), pic = on.photos && E.ph[m] && urls[`${R.y}-${m}`];
    const notes = on.days ? f.notes : [];
    if (!text && !pic && !notes.length && !f.q && !f.trophies.length && !f.items.length) return;
    const first = new Date(+R.y, i, 1).getDay(), n = new Date(+R.y, i + 1, 0).getDate();
    const cal = '<i class="x"></i>'.repeat(first) + Array.from({ length: n }, (_, d) => `<i class="${dot(R, `${R.y}-${m}-${pad(d + 1)}`)}"></i>`).join('');
    const html = [`<div class="month keep"><b>${i + 1}<small>월</small></b><div class="cal">${cal}</div></div>`];
    const line = factLine(f); if (line) html.push(`<p class="q">${line}</p>`);
    if (pic) {
      const [w, h] = E.ph[m], k = Math.min((pw - 34) / w, ph * .42 / h);
      html.push(`<div class="pic"><img src="${pic}" alt="" style="width:${(w * k).toFixed(2)}mm;height:${(h * k).toFixed(2)}mm"></div>`);
    }
    html.push(...paras(text));
    if (notes.length) { if (text || pic) html.push(SH('매일의 한 줄')); notes.forEach((k) => html.push(`<div class="day"><i>${parse(k).getDate()}일</i><span data-split>${u(R.day[k].note)}</span></div>`)); }
    const got = [...(on.plan ? f.items.map((x) => [x.at, u(x.name)]) : []), ...(on.trophy ? f.trophies.map((t) => [t.at, `트로피 ‘${u(t.name)}’`]) : [])].sort((a, b) => a[0].localeCompare(b[0]));
    if (got.length) html.push(SH('이달에 이룬 것'), ...got.map(([k, t]) => row(t, `${parse(k).getDate()}일`)));
    ch.push({ toc: `${i + 1}월`, html });
  });

  if (on.mandala && R.M) {
    const cards = BLOCKS.map((b) => {
      const acts = BLOCKS.map((c) => R.M[b][c]).filter((x) => x && String(x.t || '').trim());
      const name = String(R.M[4][b].t || '').trim();
      return name || acts.length ? `<div class="card"><h4>${u(name || '이름 없는 세부 목표')}</h4><ul>${acts.map((x) => `<li class="${x.d ? 'd' : ''}">${u(x.t.trim())}</li>`).join('')}</ul></div>` : '';
    }).filter(Boolean), core = String(R.M[4][4].t || '').trim();
    if (core || cards.length) ch.push({ toc: '만다라트', html: [H(core ? u(core) : '만다라트'), '<p class="q">색이 찬 점은 해낸 실천, 빈 점은 남겨 둔 실천이에요.</p>', ...cards] });
  }
  if (on.goals && R.goals.length) {
    const gs = [...R.goals].sort((a, b) => a.age - b.age), did = gs.filter((g) => g.done && isDay(g.doneAt) && g.doneAt.startsWith(R.y));
    const left = gs.filter((g) => !g.done), html = [H('목표')];
    if (did.length) html.push(SH('이 해에 이룬 목표'), ...did.map((g) => row(u(g.title), md(g.doneAt))));
    if (left.length) html.push(SH('아직 가는 중인 목표'), ...left.map((g) => row(u(g.title), `${+g.age}세까지`)));
    if (html.length > 1) ch.push({ toc: '목표', html });
  }
  if (on.stats) {
    const xs = S.stats.map((s) => ({ name: s.name, v: R.xp[s.id] || 0 })), mx = Math.max(0, ...xs.map((x) => x.v)), ms = Object.keys(R.assess).sort(), html = [H('능력치')];
    if (mx) html.push(SH('이 해에 쌓은 경험치'), ...xs.map((x) => bars(u(x.name), x.v, mx, `${num(x.v)} XP`)));
    if (ms.length) html.push(SH(ms.length > 1 ? `상태 점수, ${+ms[0]}월에서 ${+ms[ms.length - 1]}월까지` : `${+ms[0]}월의 상태 점수`),
      ...S.stats.map((s) => { const a = R.assess[ms[0]][s.id], b = R.assess[ms[ms.length - 1]][s.id]; return a == null && b == null ? '' : bars(u(s.name), b ?? a, 10, ms.length > 1 ? `${a ?? '–'} → ${b ?? '–'}` : `${b}`); }).filter(Boolean));
    if (html.length > 1) ch.push({ toc: '능력치', html });
  }
  if (on.travel && R.places.length) ch.push({ toc: '여행', html: [H('여행'), '<p class="q">지도에 표시한 날을 기준으로 모았어요.</p>', ...R.places.map((p) => row(u(p.name), [p.isNew && '새로 표시한 나라', p.n && `지역 ${p.n}곳`].filter(Boolean).join(', ')))] });
  if (on.closet && R.clothes.length) ch.push({ toc: '자주 입은 옷', html: [H('자주 입은 옷'), `<p class="q">기록한 코디 ${num(R.outfits)}번</p>`, ...R.clothes.map((c) => bars(u(c.name), c.n, R.clothes[0].n, `${num(c.n)}번`))] });
  if (on.body && (R.weights.length || R.fasts.length)) {
    const html = [H('몸')], w = R.weights;
    if (w.length) { html.push(SH('달마다의 평균 체중')); MM.forEach((m, i) => { const v = w.filter(([k]) => k.slice(5, 7) === m).map((x) => x[1]); if (v.length) html.push(row(`${i + 1}월`, `${avg(v).toFixed(1)}kg`)); }); }
    if (R.fasts.length) html.push(SH('단식'), row('기록한 단식', `${num(R.fasts.length)}번`), row('목표를 채운 단식', `${num(R.fasts.filter((f) => R.hrs(f) >= (f.goalH || 16) - 1 / 60).length)}번`));
    ch.push({ toc: '몸', html });
  }
  if (on.wealth && (R.five.length || R.nospend)) ch.push({ toc: '부', html: [H('부'), ...(R.five.length ? [SH('다섯 가지 부, 한 해 평균'), ...R.five.map((x) => bars(x.name, x.v, 10, n1(x.v)))] : []), ...(R.nospend ? [SH('무소비'), row('돈을 쓰지 않은 날', `${num(R.nospend)}일`)] : [])] });
  if (E.end && E.end.trim()) ch.push({ toc: '맺는 글', html: [H('맺는 글'), ...paras(E.end)] });
  if (E.next && E.next.trim()) ch.push({ toc: `${+R.y + 1}년의 나에게`, html: [H(`${+R.y + 1}년의 나에게`), ...paras(E.next)] });
  return ch;
}

/* ── 쪽 나누기 ── 실제 크기의 종이에 블록을 하나씩 얹어 보고 넘치면 다음 쪽으로 */
function paginate(R) {
  const [pw, ph] = SIZES[state.size], box = document.createElement('div'), pages = [];
  box.className = 'bk-measure'; box.style.cssText = `--pw:${pw}mm;--ph:${ph}mm`;
  document.body.appendChild(box);
  const add = (cls = '') => {
    const p = document.createElement('div');
    p.className = `pg ${pages.length % 2 ? 'even' : 'odd'} ${cls}`;
    p.innerHTML = '<div class="in"></div>';
    box.appendChild(p); pages.push(p);
    return p.firstChild;
  };
  const over = (inn) => inn.scrollHeight > inn.clientHeight + 1;
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const E = Y(R.y);
  add('cover').innerHTML = `<div><div class="y">${R.y}</div><div class="t">${u(E.title || defTitle(R.y))}</div></div>${yearDots(R)}<div class="by">${u(state.by)}</div>`;
  const chapters = compose(R), toc = add(), entries = [];

  for (const c of chapters) {
    let inn = add(); entries.push([c.toc, pages.length]);
    const queue = c.html.map(el);
    while (queue.length) {
      const b = queue.shift();
      inn.appendChild(b);
      if (!over(inn)) continue;
      // 긴 글은 들어가는 만큼만 남기고 나머지를 다음 쪽으로
      const t = b.matches('[data-split]') ? b : b.querySelector('[data-split]');
      if (t) {
        const chars = Array.from(t.textContent);
        let lo = 0, hi = chars.length;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; t.textContent = chars.slice(0, mid).join(''); b.classList.add('cut'); if (over(inn)) hi = mid - 1; else lo = mid; }
        let cut = lo;
        while (cut > 0 && cut > lo - 30 && !/\s/.test(chars[cut - 1])) cut--;      // 낱말 중간에서 끊지 않기
        if (cut === 0 || cut === lo - 30) cut = lo;
        const alone = inn.children.length === 1;
        if (cut >= 40 || (alone && cut > 0)) {
          t.textContent = chars.slice(0, cut).join('').trimEnd();
          const rest = b.cloneNode(true); rest.classList.remove('cut'); rest.classList.add('cont');
          (rest.matches('[data-split]') ? rest : rest.querySelector('[data-split]')).textContent = chars.slice(cut).join('').trimStart();
          queue.unshift(rest); inn = add(); continue;
        }
        t.textContent = chars.join(''); b.classList.remove('cut');
      }
      if (inn.children.length === 1) { if (queue.length) inn = add(); continue; }   // 한 쪽보다 큰 블록은 어쩔 수 없이 그대로
      b.remove(); queue.unshift(b);
      const carry = [];
      while (inn.children.length > 1 && inn.lastElementChild.matches('.keep')) { carry.unshift(inn.lastElementChild); inn.lastElementChild.remove(); }  // 제목만 남지 않게
      queue.unshift(...carry);
      inn = add();
    }
  }
  toc.innerHTML = H('차례') + (entries.length ? entries.map(([t, n]) => `<div class="row toc"><span>${t}</span><span>${n}</span></div>`).join('') : '<p class="q">아직 담을 기록이 없어요.</p>');
  // 제본하기 쉽게 4의 배수로 맞추고, 마지막 쪽에 판권을 둠
  while ((pages.length + 1) % 4) add('blank');
  const d = new Date();
  add('end').innerHTML = `<p>${u(E.title || defTitle(R.y))}</p>${state.by ? `<p>지은이 ${u(state.by)}</p>` : ''}<p>엮은 날 ${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일</p>`;
  pages.forEach((p, i) => { if (!/cover|blank|end/.test(p.className)) p.insertAdjacentHTML('beforeend', `<div class="no">${i + 1}</div>`); });
  box.remove();
  return pages;
}

/* ── 화면 ── */
let year = thisYear(), month = pad(new Date().getMonth() + 1), pages = [], R = null;
function yearsWithData() {
  const S = window.LifeGame.data, ys = new Set([thisYear()]);
  const eat = (k) => { const y = String(k).slice(0, 4); if (/^(19|20)\d\d$/.test(y) && y <= thisYear()) ys.add(y); };
  [S.log, obj(S.subLog), S.notes, S.rest, S.assess, obj(read('lifegame.body.v1').weights), obj(read('lifegame.wealth.v1').checks), obj(read('lifegame.wealth.v1').nospend), read(KEEP), state.years].forEach((o) => Object.keys(o).forEach(eat));
  arr(read('lifegame.wardrobe.v1').log).forEach((e) => eat(e.date));
  return [...ys].sort().reverse();
}
function renderYears() {
  $('bkYears').innerHTML = yearsWithData().map((y) => `<button type="button" data-y="${y}" aria-pressed="${y === year}">${y}</button>`).join('');
}
function renderForm() {
  const E = Y(year);
  $('bkTitle').value = E.title || ''; $('bkTitle').placeholder = defTitle(year);
  $('bkBy').value = state.by; $('bkPre').value = E.pre || ''; $('bkEnd').value = E.end || ''; $('bkNext').value = E.next || '';
  $('bkNextL').firstElementChild.textContent = `${+year + 1}년의 나에게`;
  $('bkMask').value = state.mask;
  $('bkParts').innerHTML = PARTS.map(([id, n]) => `<label><input type="checkbox" data-p="${id}"${state.parts[id] ? ' checked' : ''}>${n}</label>`).join('');
  $('bkWipe').textContent = `${year}년 책의 글과 사진 지우기`;
  document.querySelectorAll('#bkSize button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === state.size)));
  const s = R.snap;
  $('bkKeep').textContent = year === thisYear() ? `만다라트, 목표, 로드맵은 ${year}년 마지막으로 연 날의 모습이 자동으로 보관돼요. 새해에 만다라트를 새로 써도 ${year}년 책은 그대로예요.`
    : s && !s.late ? `만다라트, 목표, 로드맵은 ${md(s.at)}의 모습으로 보관돼 있어요.`
    : s ? `${year}년이 지난 뒤(${s.at.replace(/-/g, '.')})에 처음 보관해서, 만다라트와 목표가 그때의 모습과 조금 다를 수 있어요.` : '이 해의 만다라트와 목표는 보관된 것이 없어 지금 모습으로 보여 줘요.';
  renderMonth();
}
function renderMonthSeg() {
  const E = Y(year);
  $('bkMonths').innerHTML = MM.map((m, i) => `<button type="button" data-m="${m}" class="${String(E.m[m] || '').trim() || E.ph[m] ? 'has' : ''}" aria-pressed="${m === month}">${i + 1}월</button>`).join('');
}
function renderMonth() {
  const E = Y(year), f = monthFacts(R, month), src = urls[`${year}-${month}`], has = !!(E.ph[month] && src);
  renderMonthSeg();
  $('bkMonthL').textContent = `${+month}월의 글`;
  $('bkMonthT').value = E.m[month] || '';
  $('bkFacts').textContent = factLine(f) || '이달에 남은 기록이 아직 없어요.';
  $('bkImg').hidden = !has; if (has) $('bkImg').src = src; else $('bkImg').removeAttribute('src');
  $('bkUnpick').hidden = !has;
  $('bkPick').textContent = has ? '사진 바꾸기' : `${+month}월 사진 고르기`;
}
function renderStats() {
  const E = Y(year), w = MM.filter((m) => String(E.m[m] || '').trim()).length, ph = Object.keys(E.ph).length;
  const st = (k, v, s) => `<div class="stat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  $('bkStats').innerHTML = st('책 두께', `${pages.length}쪽`, state.size) + st('퀘스트를 한 날', `${num(R.active)}일`, `퀘스트 ${num(R.checks)}번`) + st('매일의 한 줄', `${num(R.notes.length)}개`, '만다라트 탭의 오늘에서 써요') + st('달마다의 글', `${w}/12`, `사진 ${ph}장`);
}
function fit() {
  const box = $('bkBook'); if (!pages.length || !box.clientWidth) return;
  const [pw, ph] = SIZES[state.size], px = 96 / 25.4, one = box.clientWidth < 560;
  const k = Math.min(1, one ? Math.min((box.clientWidth - 32) / (pw * px), .9) : (box.clientWidth - 48) / (pw * px * 2));
  box.classList.toggle('one', one);
  box.querySelectorAll('.bk-cell').forEach((c) => { c.style.width = `${pw * px * k}px`; c.style.height = `${ph * px * k}px`; c.firstChild.style.transform = `scale(${k})`; });
}
function build() {
  setMask();
  R = collect(year);
  pages = paginate(R);
  const [pw, ph] = SIZES[state.size], box = $('bkBook'), top = box.scrollTop;
  box.style.setProperty('--pw', `${pw}mm`); box.style.setProperty('--ph', `${ph}mm`);
  box.replaceChildren(...pages.map((p) => { const c = document.createElement('div'); c.className = 'bk-cell'; c.appendChild(p); return c; }));
  fit(); box.scrollTop = top;
  $('bkCount').textContent = `모두 ${pages.length}쪽`;
  renderStats();
}
let timer;
const later = () => { clearTimeout(timer); timer = setTimeout(build, 500); };
async function open(y) { year = y; await loadPhotos(y); build(); renderYears(); renderForm(); }

/* ── 입력 ── */
$('bkYears').addEventListener('click', (e) => { const b = e.target.closest('[data-y]'); if (b) open(b.dataset.y); });
$('bkMonths').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) { month = b.dataset.m; renderMonth(); } });
[['bkTitle', 'title'], ['bkPre', 'pre'], ['bkEnd', 'end'], ['bkNext', 'next']].forEach(([id, k]) => $(id).addEventListener('input', (e) => { Y(year)[k] = e.target.value; save(); later(); }));
$('bkMonthT').addEventListener('input', (e) => { const E = Y(year); if (e.target.value.trim()) E.m[month] = e.target.value; else delete E.m[month]; save(); renderMonthSeg(); later(); });
$('bkBy').addEventListener('input', (e) => { state.by = e.target.value; save(); later(); });
$('bkMask').addEventListener('input', (e) => { state.mask = e.target.value; save(); later(); });
$('bkParts').addEventListener('change', (e) => { const p = e.target.dataset.p; if (p) { state.parts[p] = e.target.checked; save(); build(); } });
$('bkSize').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { state.size = b.dataset.s; save(); build(); renderForm(); } });
$('bkPick').addEventListener('click', () => $('bkFile').click());
$('bkFile').addEventListener('change', async (e) => {
  const f = e.target.files[0], k = `${year}-${month}`, y = year, m = month; e.target.value = '';
  if (!f) return;
  try {
    const { blob, size } = await cleanPhoto(f);
    await idb('readwrite', (s) => s.put(blob, k));
    if (urls[k]) URL.revokeObjectURL(urls[k]);
    urls[k] = URL.createObjectURL(blob); Y(y).ph[m] = size; save(); build(); renderMonth();
  } catch (err) { alert('이 사진을 열거나 저장하지 못했어요. JPG나 PNG 사진으로 다시 골라 주세요.'); }
});
async function dropPhoto(y, m) {
  const k = `${y}-${m}`;
  await idb('readwrite', (s) => s.delete(k));
  if (urls[k]) { URL.revokeObjectURL(urls[k]); delete urls[k]; }
  delete Y(y).ph[m];
}
$('bkUnpick').addEventListener('click', async () => { await dropPhoto(year, month); save(); build(); renderMonth(); });
$('bkWipe').addEventListener('click', async () => {
  if (!confirm(`${year}년 책에 쓴 글과 사진을 모두 지울까요? 되돌릴 수 없어요. 매일의 한 줄 같은 다른 탭의 기록은 그대로 남아요.`)) return;
  for (const m of Object.keys(Y(year).ph)) await dropPhoto(year, m);
  delete state.years[year]; save(); open(year);
});

/* ── 인쇄 ── */
const pageRule = document.head.appendChild(document.createElement('style'));
function preparePrint() {
  clearTimeout(timer); build();
  const [pw, ph] = SIZES[state.size], root = $('printRoot');
  pageRule.textContent = `@page { size: ${pw}mm ${ph}mm; margin: 0; }`;
  root.style.setProperty('--pw', `${pw}mm`); root.style.setProperty('--ph', `${ph}mm`);
  root.replaceChildren(...pages.map((p) => { const c = p.cloneNode(true); c.style.transform = ''; return c; }));
}
const pageTitle = document.title;
window.addEventListener('beforeprint', () => { if (R) { preparePrint(); document.title = `LifeGame ${year}`; } });   // PDF 파일 이름이 됨
window.addEventListener('afterprint', () => { $('printRoot').replaceChildren(); document.title = pageTitle; });
$('bkPrint').addEventListener('click', async () => {
  preparePrint();
  await Promise.all([...$('printRoot').querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  window.print();
});

window.addEventListener('resize', fit);
window.addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); open(year); } });
async function start() {
  try { await Promise.all([document.fonts.load('12px "LG Myeongjo"', '가'), document.fonts.load('12px "LG Myeongjo"', 'A')]); } catch (e) {}
  // 1월에는 막 끝난 지난해 책을 먼저 펼침
  const ys = yearsWithData(), last = String(+thisYear() - 1);
  open(new Date().getMonth() === 0 && ys.includes(last) ? last : thisYear());
}
if (window.LifeGame.data.birth) start(); else document.addEventListener('lifegame:refreshed', start, { once: true });
})();
