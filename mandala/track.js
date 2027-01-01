// LifeGame 만다라트 탭 — 세부 목표와 실천을 주간·연간으로 이어서 챙기는 목록. 기록은 오늘 화면과 같은 곳에 저장됨
(() => {
'use strict';
const $ = (id) => document.getElementById(id), G = window.LifeGame, T = G.track, W = window.LifeGameWeek;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const WD = ['월', '화', '수', '목', '금', '토', '일'];
const named = () => T.BLOCKS.filter((b) => G.data.mandala[4][b].t.trim());
const actsOf = (b) => T.BLOCKS.map((c) => ({ b, c, cell: G.data.mandala[b][c] })).filter((a) => a.cell.t.trim());
const EMPTY = '<p class="sub"><a href="#map">만다라트</a>에 세부 목표를 적으면 여기에 올라와요.</p>';

/* ── 주간: 시간표와 같은 주의 월–일. 지난 날도 고칠 수 있음 ── */
function week() {
  const S = G.data, t = today(), days = T.weekDays(W.start());
  const row = (cls, color, name, sub, attr, did, n, goal) => `<div class="tk-r ${cls}" style="--c:${esc(color)}"><div class="nm">${esc(name)}${sub ? `<small>${sub}</small>` : ''}</div>${days.map((k, i) =>
    `<button type="button" class="dd" ${attr} data-day="${k}" aria-pressed="${did(k)}"${k > t ? ' disabled' : ''} aria-label="${esc(name)} ${WD[i]}요일"><i></i></button>`).join('')}<span class="ct${goal && n >= goal ? ' met' : ''}">${goal ? `${n}/${goal}` : n || ''}</span></div>`;
  const list = named();
  $('tkWeek').innerHTML = list.length ? `<div class="tk-r hd"><span></span>${days.map((k, i) => `<span class="${k === t ? 'now' : ''}">${WD[i]}</span>`).join('')}<span></span></div><div class="tk">` + list.map((b) => {
    const cnt = (f) => days.filter(f).length, sd = (k) => T.subDid(b, k);
    const acts = actsOf(b).map((a) => ({ ...a, per: T.periodOf(a.cell), did: (k) => T.didAct(a.cell, k) }))
      .filter((a) => (!a.cell.d || a.cell.d >= days[0]) && (a.per.p !== 'y' || cnt(a.did)))     // 연간 실천은 이번 주에 한 것만
      .sort((x, y) => 'dwy'.indexOf(x.per.p) - 'dwy'.indexOf(y.per.p));
    const qs = S.quests.filter((q) => !q.archivedAt && !q.act && T.hookOf(q) === b);
    return row('s', T.color(b), S.mandala[4][b].t.trim(), '', `data-s="${b}"`, sd, cnt(sd), T.goal(b))
      + acts.map((a) => row('a', T.color(b), a.cell.t.trim(), a.cell.d ? '끝냄' : a.per.p === 'd' ? '매일' : a.per.p === 'y' ? '연간' : '', `data-a="${b}-${a.c}"`, a.did, cnt(a.did), a.per.p === 'y' ? 0 : a.per.n)).join('')
      + qs.map((q) => { const did = (k) => (S.log[k] || []).includes(q.id); return row('a', T.color(b), q.name, '퀘스트', `data-q="${esc(q.id)}"`, did, cnt(did), 0); }).join('');
  }).join('') + '</div>' : EMPTY;
}
$('tkWeek').addEventListener('click', (e) => {
  const x = e.target.closest('.dd'); if (!x) return;
  const k = x.dataset.day, sel = ['s', 'a', 'q'].filter((n) => x.dataset[n] != null).map((n) => `[data-${n}="${x.dataset[n]}"][data-day="${k}"]`)[0];
  if (x.dataset.s != null) T.sub(+x.dataset.s, k);
  else if (x.dataset.a != null) T.act(...x.dataset.a.split('-').map(Number), k);
  else T.quest(x.dataset.q, k);
  const f = $('tkWeek').querySelector(sel); if (f) f.focus({ preventScroll: true });
});

/* ── 연간: 매일·주간에서 한 것도 더해서 보여 줌 ── */
function year(y) {
  const S = G.data, Y = `${y}-`, now = today().startsWith(Y), t = today();
  const bar = (n, goal) => `<div class="pb"><i style="width:${Math.min(100, goal ? n / goal * 100 : 0)}%"></i></div>`;
  $('tkYear').innerHTML = named().map((b) => {
    const n = Object.entries(S.subLog).filter(([k, ids]) => k.startsWith(Y) && ids.includes(b)).length, goal = T.goal(b) * 52;
    const acts = actsOf(b).map((a) => ({ ...a, per: T.periodOf(a.cell), n: T.yearCount(a.cell, Y) })).filter((a) => !a.cell.d || a.cell.d.startsWith(Y));
    const ys = acts.filter((a) => a.per.p === 'y'), rest = acts.filter((a) => a.per.p !== 'y' && a.n);
    return `<div class="ty" style="--c:${esc(T.color(b))}"><div class="ty-h"><b>${esc(S.mandala[4][b].t.trim())}</b><span>${goal ? `${n}/${goal}일 (주 ${T.goal(b)}번)` : `${n}일`}</span></div>${bar(n, goal)}`
      + ys.map((a) => { const fin = !!a.cell.d, one = a.per.n === 1, id = `${b}-${a.c}`, on = T.didAct(a.cell, t), c = fin ? Math.max(a.n, one ? 1 : a.n) : a.n;
        return `<div class="ty-a${fin ? ' fin' : ''}"><div><span>${esc(a.cell.t.trim())}</span>${bar(fin ? 1 : c, fin ? 1 : a.per.n)}</div><span class="ct">${fin ? '끝냄' : `${c}/${a.per.n}번`}</span>
          ${now && !fin ? `<button type="button" class="lnk" data-do="${id}">${on ? '오늘 한 것 취소' : '오늘 했음'}</button>` : ''}${now ? `<button type="button" class="lnk" data-end="${id}">${fin ? '취소' : '끝냄'}</button>` : ''}</div>`; }).join('')
      + (rest.length ? `<p class="ty-s">${rest.map((a) => `${esc(a.cell.t.trim())} ${a.n}번${a.cell.d ? ' (끝냄)' : ''}`).join(', ')}</p>` : '') + '</div>';
  }).join('') || EMPTY;
}
$('tkYear').addEventListener('click', (e) => {
  const d = e.target.closest('[data-do]'), f = e.target.closest('[data-end]');
  if (d) T.act(...d.dataset.do.split('-').map(Number), today());
  else if (f) T.finish(...f.dataset.end.split('-').map(Number));
});

window.LifeGameTrack = { week, year };
['lifegame:refreshed', 'lifegame:week'].forEach((n) => document.addEventListener(n, () => { if (G.ctx) week(); }));
if (G.ctx) week();
})();
