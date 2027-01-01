// LifeGame 만다라트 탭 — 만다라트·연간·주간·오늘 전환과 연간 화면. 기록은 읽기만 하고 네트워크는 쓰지 않음
(() => {
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const key = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const today = () => { const d = new Date(); return key(d.getFullYear(), d.getMonth(), d.getDate()); };
const SUBS = [0, 1, 2, 3, 5, 6, 7, 8], WD = ['일', '월', '화', '수', '목', '금', '토'];
let year = new Date().getFullYear(), picked = '';

/* ── 전환: 주소 뒤 #map, #year, #week, #today 로 바로 열 수 있고, 없으면 마지막에 본 화면 ── */
const VIEWS = ['map', 'year', 'week', 'today'], VKEY = 'lifegame.mandala.view';
const last = () => { try { const v = localStorage.getItem(VKEY); return VIEWS.includes(v) ? v : 'map'; } catch (e) { return 'map'; } };
const viewOf = () => (VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : last());
function show() {
  const v = viewOf();
  try { localStorage.setItem(VKEY, v); } catch (e) {}
  document.querySelectorAll('[data-view]').forEach((x) => { x.hidden = !x.dataset.view.split(' ').includes(v); });
  document.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  if (v === 'year') render();
}
document.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
  history.replaceState(null, '', location.pathname + location.search + '#' + b.dataset.v); show();
}));

/* ── 연간 ── */
function events() {
  const by = {};
  window.LifeGameWeek.yearEvents(year).forEach((e) => (by[e.k] = by[e.k] || []).push(e.name));
  return by;
}
function render() {
  const S = window.LifeGame.data, C = window.LifeGame.ctx;
  if (!C) return;
  const t = today(), ev = events(), now = new Date().getFullYear();
  $('yrTitle').textContent = `${year}년`; $('yrNow').hidden = year === now;
  $('yrGrid').innerHTML = Array.from({ length: 12 }, (_, m) => {
    const lead = (new Date(year, m, 1).getDay() + 6) % 7, n = new Date(year, m + 1, 0).getDate();
    return `<div class="yr-m"><h3>${m + 1}월</h3><div class="yr-ds">${Array.from({ length: n }, (_, i) => {
      const k = key(year, m, i + 1), c = C.countByDay[k] || 0;
      const cls = [c ? (c > 5 ? 'y3' : c > 2 ? 'y2' : 'y1') : S.rest[k] ? 'yrest' : k > t ? 'yfut' : '', ev[k] && 'yev', k === t && 'ynow', k === picked && 'ysel'].filter(Boolean).join(' ');
      return `<button type="button" data-k="${k}" class="${cls}"${i ? '' : ` style="grid-column:${lead + 1}"`} aria-label="${m + 1}월 ${i + 1}일${c ? `, ${c}개` : ''}${ev[k] ? `, ${esc(ev[k].join(', '))}` : ''}"><i></i></button>`;
    }).join('')}</div></div>`;
  }).join('');
  const ds = Object.keys(C.countByDay).filter((k) => k.startsWith(`${year}-`)), notes = Object.keys(S.notes).filter((k) => k.startsWith(`${year}-`)).length;
  const left = Math.round((new Date(year + 1, 0, 1) - new Date(new Date().setHours(0, 0, 0, 0))) / 864e5) - 1;
  $('yrSum').textContent = [`기록한 날 ${ds.length}일`, `한 줄 ${notes}개`, year === now && `올해 남은 날 ${left}일`].filter(Boolean).join(' · ') + '. 점을 누르면 그날 한 일이 보여요.';
  const names = SUBS.filter((b) => S.mandala[4][b].t.trim());
  $('yrSubs').innerHTML = names.length ? `<div class="yr-row yr-hd"><span></span>${Array.from({ length: 12 }, (_, m) => `<span>${m + 1}</span>`).join('')}<span>합계</span></div>` + names.map((b) => {
    const ms = Array(12).fill(0);
    Object.entries(S.subLog).forEach(([k, ids]) => { if (k.startsWith(`${year}-`) && ids.includes(b)) ms[+k.slice(5, 7) - 1]++; });
    const st = S.stats.find((x) => x.id === S.subStat[b]), goal = S.subWeek[b] ?? 3;
    return `<div class="yr-row" style="--c:${esc(st ? st.color : '#D97757')}"><span title="${esc(S.mandala[4][b].t)}">${esc(S.mandala[4][b].t)}</span>${ms.map((n, m) => `<i title="${m + 1}월 ${n}일" style="--a:${n ? Math.round(25 + 75 * Math.min(1, n / Math.max(1, goal * 4.3))) : 0}%">${n || ''}</i>`).join('')}<b>${ms.reduce((a, x) => a + x, 0)}</b></div>`;
  }).join('') : '<p class="sub"><a href="#map">만다라트</a>에 세부 목표를 적으면 여기에 쌓여요.</p>';
  window.LifeGameTrack.year(year);
  renderDay(ev);
}
function renderDay(ev) {
  const S = window.LifeGame.data, k = picked;
  if (!k || !k.startsWith(`${year}-`)) { $('yrDay').innerHTML = ''; return; }
  const d = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8));
  const line = (h, xs) => (xs.length ? `<p><span>${h}</span>${esc(xs.join(', '))}</p>` : '');
  const html = line('일정', ev[k] || []) + line('세부 목표', (S.subLog[k] || []).map((b) => S.mandala[4][b].t.trim()).filter(Boolean))
    + line('실천·퀘스트', (S.log[k] || []).map((id) => (S.quests.find((q) => q.id === id) || {}).name).filter(Boolean))
    + line('끝낸 실천', SUBS.flatMap((b) => SUBS.map((c) => S.mandala[b][c]).filter((x) => x.t.trim() && x.d === k).map((x) => x.t.trim())))
    + line('한 줄', S.notes[k] ? [S.notes[k]] : []) + (S.rest[k] ? '<p>쉼으로 표시한 날이에요.</p>' : '');
  $('yrDay').innerHTML = `<b>${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일</b>${html || '<p>기록이 없어요.</p>'}`;
}
$('yrGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; picked = picked === b.dataset.k ? '' : b.dataset.k; render(); const f = $('yrGrid').querySelector(`[data-k="${b.dataset.k}"]`); if (f) f.focus({ preventScroll: true }); });
$('yrPrev').addEventListener('click', () => { year--; picked = ''; render(); });
$('yrNext').addEventListener('click', () => { year++; picked = ''; render(); });
$('yrNow').addEventListener('click', () => { year = new Date().getFullYear(); picked = ''; render(); });
['lifegame:refreshed', 'lifegame:week'].forEach((n) => document.addEventListener(n, () => { if (viewOf() === 'year') render(); }));
window.addEventListener('hashchange', show);
show();
})();
