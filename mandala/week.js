// LifeGame 주간 — 항목별 루틴(요일·시간·반복)과 캘린더 파일(.ics). 네트워크는 쓰지 않음
(() => {
'use strict';
const KEY = 'lifegame.week.v1', $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const plus = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return keyOf(d); };
const monday = (k) => plus(k, -((parse(k).getDay() + 6) % 7));
const gap = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const today = () => keyOf(new Date());
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && keyOf(parse(s)) === s;
const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
const WD = ['일', '월', '화', '수', '목', '금', '토'], ORDER = [1, 2, 3, 4, 5, 6, 0], BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const SUBS = [0, 1, 2, 3, 5, 6, 7, 8];
const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ── 저장 ── routines: { id, src('q:퀘스트' | 's:세부목표 번호' | ''), name, stat, days[0–6], start, end(없으면 하루 일정), every(주), yearly(true면 해마다 from의 월·일), alarm(분 전 | d0·d1·d7 = 당일·하루·일주일 전 오전 9시), from, until, memo, skip[], rev } */
function load() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  const rs = (Array.isArray(s.routines) ? s.routines : []).filter((r) => r && r.id && Array.isArray(r.days) && isDay(r.from));
  rs.forEach((r) => {
    r.days = [...new Set(r.days.filter((d) => Number.isInteger(d) && d >= 0 && d < 7))];
    if (!isTime(r.start) || !isTime(r.end)) { r.start = ''; r.end = ''; }
    r.yearly = r.yearly === true; if (r.yearly) r.days = [];
    r.every = !r.yearly && [1, 2, 4].includes(r.every) ? r.every : 1; r.until = isDay(r.until) ? r.until : '';
    r.skip = (Array.isArray(r.skip) ? r.skip : []).filter(isDay); r.rev = r.rev | 0;
  });
  return { routines: rs.filter((r) => r.yearly || r.days.length), plan: !!s.plan };
}
let state = load(), week = monday(today());
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { alert('브라우저 저장 공간이 부족해서 저장하지 못했어요.'); } }

/* ── 항목 ── */
const S = () => window.LifeGame.data;
function sources() {
  const s = S(), subs = SUBS.map((b) => ({ src: 's:' + b, name: String(s.mandala[4][b].t || '').trim(), stat: s.subStat[b], goal: (s.subWeek || {})[b] ?? 3 })).filter((x) => x.name);
  return { subs, acts: subs.flatMap((x) => SUBS.map((c) => ({ c, cell: s.mandala[+x.src.slice(2)][c] })).filter(({ cell }) => cell.t.trim() && !cell.d).map(({ c, cell }) => ({ src: `a:${x.src.slice(2)}-${c}`, name: cell.t.trim(), stat: x.stat, hook: x.name, plan: cell.p === 'd' ? 7 : cell.p === 'y' ? 1 : cell.n || 1 }))),
    quests: s.quests.filter((q) => !q.archivedAt && !q.act).map((q) => { const h = subs.find((x) => x.src === 's:' + q.sub); return { src: 'q:' + q.id, name: q.name, stat: q.stat, hook: h ? h.name : '', plan: h ? h.goal : 0 }; }) };
}
const findSrc = (src) => { const a = sources(); return [...a.subs, ...a.acts, ...a.quests].find((x) => x.src === src); };
const info = (r) => { const x = r.src && findSrc(r.src), st = S().stats.find((t) => t.id === (x || r).stat); return { name: (x || r).name, stat: (x || r).stat, statName: st ? st.name : '', color: st ? st.color : '#D97757' }; };
const didIt = (r, k) => { const s = S(); if (r.src.startsWith('a:')) { const [b, c] = r.src.slice(2).split('-'), x = s.mandala[b][c]; return !!x.q && (s.log[k] || []).includes(x.q); } return r.src.startsWith('q:') ? (s.log[k] || []).includes(r.src.slice(2)) : r.src.startsWith('s:') ? ((s.subLog || {})[k] || []).includes(+r.src.slice(2)) : false; };

// 첫 일정이 있는 날. 몇 주마다의 기준도 이 날이 있는 주
// 2월 29일은 해마다 2월의 마지막 날로 봄
const leap = (r) => r.from.slice(5) === '02-29';
const onYear = (r, y) => (leap(r) ? keyOf(new Date(y, 2, 0)) : `${y}-${r.from.slice(5)}`);
function nextYearly(r) { for (let y = Math.max(+today().slice(0, 4), +r.from.slice(0, 4)), i = 0; i < 40; i++, y++) { const k = onYear(r, y); if (r.until && k > r.until) return ''; if (k >= today() && !r.skip.includes(k)) return k; } return ''; }
function firstDay(r) { if (r.yearly) return r.from; for (let i = 0; i < 7; i++) { const k = plus(r.from, i); if (r.days.includes(parse(k).getDay())) return k; } }
function occurs(r, k) {
  if (r.yearly) return k >= r.from && (!r.until || k <= r.until) && k === onYear(r, +k.slice(0, 4)) && !r.skip.includes(k);
  const f = firstDay(r);
  return k >= f && (!r.until || k <= r.until) && r.days.includes(parse(k).getDay()) && !r.skip.includes(k) && (gap(monday(f), monday(k)) / 7) % r.every === 0;
}
const overnight = (r) => r.start && mins(r.end) <= mins(r.start);
function planItems() {
  let p = {}; try { p = JSON.parse(localStorage.getItem('lifegame.plan.v1')) || {}; } catch (e) {}
  return (Array.isArray(p.items) ? p.items : []).filter((x) => x && x.name && (parseInt(x.progress, 10) || 0) < 100)
    .map((x) => ({ id: String(x.id), name: x.type === 'ms' ? x.name : `${x.name} 마감`, at: x.type === 'ms' ? x.start : x.end })).filter((x) => isDay(x.at));
}

/* ── 시간표 ── */
// 겹치는 일정은 나란히 놓음
function lanes(evs) {
  evs.sort((a, b) => a.a - b.a || b.b - a.b);
  let group = [], end = -1;
  const close = () => { const n = Math.max(0, ...group.map((e) => e.lane)) + 1; group.forEach((e) => { e.n = n; }); group = []; };
  evs.forEach((e) => { if (e.a >= end) { close(); end = -1; } let l = 0; while (group.some((g) => g.lane === l && g.b > e.a)) l++; e.lane = l; group.push(e); end = Math.max(end, e.b); });
  close(); return evs;
}
function renderGrid() {
  const days = Array.from({ length: 7 }, (_, i) => plus(week, i)), t = today(), cols = days.map(() => []), all = days.map(() => []);
  state.routines.forEach((r) => {
    const x = info(r);
    for (let i = -1; i < 7; i++) {
      const k = plus(week, i); if (!occurs(r, k)) continue;
      if (!r.start) { if (i >= 0) all[i].push({ r, x, k }); continue; }
      const a = mins(r.start), b = mins(r.end);
      if (!overnight(r)) { if (i >= 0) cols[i].push({ r, x, k, a, b }); continue; }
      if (i >= 0) cols[i].push({ r, x, k, a, b: 1440 });
      if (i < 6 && b > 0) cols[i + 1].push({ r, x, k, a: 0, b, cont: true });
    }
  });
  const pl = state.plan ? planItems() : [], evs = cols.flat();
  const lo = Math.floor(Math.min(8 * 60, ...evs.map((e) => e.a)) / 60), hi = Math.ceil(Math.max(20 * 60, ...evs.map((e) => e.b)) / 60);
  const btn = (e, style, body) => `<button type="button" class="wk-ev${didIt(e.r, e.k) ? ' done' : ''}${e.r.start && e.b - e.a < 45 ? ' short' : ''}" data-r="${esc(e.r.id)}" data-k="${e.k}" style="--c:${esc(e.x.color)};${style}" title="${esc(e.x.name)}">${body}</button>`;
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
  $('wkGrid').style.setProperty('--n', hi - lo);
  $('wkGrid').innerHTML = '<div></div>' + days.map((k) => `<div class="wk-h${k === t ? ' now' : ''}">${WD[parse(k).getDay()]}<b>${parse(k).getDate()}</b></div>`).join('')
    + '<div class="wk-lab"></div>' + days.map((k, i) => `<div class="wk-ad">${all[i].map((e) => btn(e, '', esc(e.x.name))).join('')}${pl.filter((p) => p.at === k).map((p) => `<span class="wk-ev ro" style="--c:#6B6A64">${esc(p.name)}</span>`).join('')}</div>`).join('')
    + `<div class="wk-hours">${Array.from({ length: hi - lo }, (_, i) => `<span style="top:calc(${i} * var(--hh) + 4px)">${lo + i}</span>`).join('')}</div>`
    + cols.map((c, i) => `<div class="wk-col">${lanes(c).map((e) => btn(e, `top:calc(${(e.a - lo * 60) / 60} * var(--hh));height:max(18px, calc(${(e.b - e.a) / 60} * var(--hh)));left:${e.lane / e.n * 100}%;width:${100 / e.n}%`,
      `<span>${esc(e.x.name)}</span>${e.b - e.a >= 45 && !e.cont ? `<small>${e.r.start}–${e.r.end}</small>` : ''}`)).join('')}${days[i] === t && nm >= lo * 60 && nm <= hi * 60 ? `<div class="wk-nowline" style="top:calc(${(nm - lo * 60) / 60} * var(--hh))"></div>` : ''}</div>`).join('');
  const a = parse(days[0]), b = parse(days[6]);
  $('wkTitle').textContent = `${a.getMonth() + 1}월 ${a.getDate()}일 – ${a.getMonth() === b.getMonth() ? '' : `${b.getMonth() + 1}월 `}${b.getDate()}일`;
  $('wkNow').hidden = week === monday(t);
  $('wkHint').textContent = state.routines.length ? '일정을 누르면 루틴을 고치거나 그날만 쉴 수 있어요. 체크한 날은 줄이 그어져요.' : '아래 항목에서 ‘루틴 정하기’를 누르면 시간표가 채워져요.';
}

/* ── 항목 목록 ── */
function ruleText(r) {
  if (r.yearly) return [`매년 ${leap(r) ? '2월 마지막 날' : `${+r.from.slice(5, 7)}월 ${+r.from.slice(8)}일`}`, r.start ? `${r.start}–${overnight(r) ? '다음 날 ' : ''}${r.end}` : '하루 일정', r.until && `${r.until.replace(/-/g, '.')}까지`].filter(Boolean).join(', ');
  const ds = ORDER.filter((d) => r.days.includes(d)), s = ds.join('');
  const d = s === '1234560' ? (r.every === 1 ? '매일' : '모든 요일') : s === '12345' ? '평일' : s === '60' ? '주말' : ds.map((x) => WD[x]).join('·');
  return [r.every > 1 ? `${r.every}주마다 ${d}` : d, r.start ? `${r.start}–${overnight(r) ? '다음 날 ' : ''}${r.end}` : '하루 일정', r.until && `${r.until.replace(/-/g, '.')}까지`].filter(Boolean).join(', ');
}
function renderList() {
  const { subs, acts, quests } = sources(), used = new Set();
  const line = (x, rs) => {
    const st = S().stats.find((t) => t.id === x.stat), n = rs.filter((r) => r.every === 1).reduce((a, r) => a + r.days.length, 0);
    const short = x.goal && rs.length && rs.every((r) => r.every === 1) && n !== x.goal ? `주 ${x.goal}번이 목표인데 ${n}번 잡혀 있어요` : '';
    const first = `<li style="--c:${esc(st ? st.color : '#D97757')}"><i></i><div>${esc(x.name)}${x.hook ? `<p>세부 목표: ${esc(x.hook)}</p>` : ''}<p>${rs.length ? esc(ruleText(rs[0])) : x.goal ? `주 ${x.goal}번 목표, 아직 시간이 없어요` : '아직 시간이 없어요'}</p>${short ? `<p>${short}</p>` : ''}</div>
      ${rs.length ? `<button class="btn ghost small" type="button" data-edit="${esc(rs[0].id)}">고치기</button>` : `<button class="btn small" type="button" data-new="${esc(x.src)}">루틴 정하기</button>`}</li>`;
    return first + rs.slice(1).map((r) => `<li style="--c:transparent"><i></i><div><p>${esc(ruleText(r))}</p></div><button class="btn ghost small" type="button" data-edit="${esc(r.id)}">고치기</button></li>`).join('');
  };
  const block = (title, xs) => (xs.length ? `<li class="hd">${title}</li>` + xs.map((x) => { const rs = state.routines.filter((r) => r.src === x.src && !r.yearly); rs.forEach((r) => used.add(r.id)); return line(x, rs); }).join('') : '');
  const a = block('만다라트 세부 목표', subs) + block('실천', acts.filter((x) => state.routines.some((r) => r.src === x.src && !r.yearly))) + block('퀘스트', quests);
  const rest = state.routines.filter((r) => !r.yearly && !used.has(r.id));
  $('wkList').innerHTML = a + (rest.length ? '<li class="hd">그 밖의 루틴</li>' + rest.map((r) => line({ name: r.name, stat: r.stat }, [r])).join('') : '') || '<li class="hd">아직 항목이 없어요. ‘루틴 추가’를 눌러 시작하세요.</li>';
  const ys = state.routines.filter((r) => r.yearly).map((r) => ({ r, x: info(r), k: nextYearly(r) })).sort((p, q) => (p.k || '9').localeCompare(q.k || '9'));
  $('wkYear').innerHTML = ys.map(({ r, x, k }) => { const n = k ? gap(today(), k) : -1;
    return `<li style="--c:${esc(x.color)}"><i></i><div>${esc(x.name)}<p>${esc(ruleText(r))}</p></div><span class="wk-d${n >= 0 && n <= 7 ? ' near' : ''}">${n < 0 ? '끝남' : n === 0 ? '오늘' : `${n}일 남음`}</span><button class="btn ghost small" type="button" data-edit="${esc(r.id)}">고치기</button></li>`; }).join('') || '<li class="hd">아직 없어요. 연말 복권 당첨 확인, 건강검진, 기념일 같은 일을 넣어 보세요.</li>';
  const sel = $('wkStat').value;
  $('wkStat').innerHTML = '<option value="">전체</option>' + S().stats.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  $('wkStat').value = [...$('wkStat').options].some((o) => o.value === sel) ? sel : '';
  $('wkPlan').checked = state.plan;
}
const changed = () => document.dispatchEvent(new Event('lifegame:week'));
document.addEventListener('lifegame:week', () => window.LifeGame.redrawToday());
function render() { renderGrid(); renderList(); $('wkOutNote').textContent = ''; }

/* ── 루틴 편집 ── */
let edit = null, editDay = '';
// 주 n번 목표면 요일을 고르게 나눠 제안
const SPREAD = { 1: [6], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6] };
function openDlg(r, day = '') {
  const { subs, acts, quests } = sources(), old = state.routines.some((x) => x.id === r.id);
  edit = r; editDay = day;
  const opt = (x) => `<option value="${esc(x.src)}">${esc(x.name)}</option>`;
  $('wdSrc').innerHTML = '<option value="">직접 입력</option>' + (subs.length ? `<optgroup label="만다라트 세부 목표">${subs.map(opt).join('')}</optgroup>` : '') + subs.map((s) => { const xs = acts.filter((x) => x.hook === s.name); return xs.length ? `<optgroup label="${esc(s.name)}의 실천">${xs.map(opt).join('')}</optgroup>` : ''; }).join('') + (quests.length ? `<optgroup label="퀘스트">${quests.map(opt).join('')}</optgroup>` : '');
  $('wdSrc').value = findSrc(r.src) ? r.src : '';
  $('wdStat').innerHTML = S().stats.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  $('wdStat').value = S().stats.some((t) => t.id === r.stat) ? r.stat : S().stats[0].id;
  $('wdName').value = r.name || '';
  $('wdDays').innerHTML = ORDER.map((d) => `<button type="button" data-d="${d}" aria-pressed="${r.days.includes(d)}" aria-label="${WD[d]}요일">${WD[d]}</button>`).join('');
  $('wdAll').checked = !r.start; $('wdStart').value = r.start || '07:00'; $('wdEnd').value = r.end || '07:30';
  $('wdEvery').value = r.yearly ? 'y' : r.every; $('wdAlarm').value = r.start ? r.alarm ?? '' : ''; $('wdAlarmD').value = r.start ? '' : r.alarm ?? ''; $('wdFrom').value = r.from; $('wdUntil').value = r.until; $('wdMemo').value = r.memo || '';
  $('wdTitle').textContent = old ? '루틴 고치기' : '루틴 정하기'; $('wdErr').textContent = '';
  $('wdDel').hidden = !old; $('wdSkip').hidden = !old || !day;
  if (day) $('wdSkip').textContent = `${parse(day).getMonth() + 1}월 ${parse(day).getDate()}일만 쉬기`;
  sync(); $('wkDlg').showModal();
}
function sync() { $('wdFree').hidden = !!$('wdSrc').value; $('wdTimes').hidden = $('wdAll').checked; $('wdAlarm').closest('label').hidden = $('wdAll').checked; $('wdAlarmD').closest('label').hidden = !$('wdAll').checked;
  const y = $('wdEvery').value === 'y'; $('wdWeek').hidden = y; $('wdFromL').textContent = y ? '날짜 (해마다 이날)' : '시작하는 날'; }
function blank(src = '') {
  const x = findSrc(src);
  return { id: uid(), src, name: x ? x.name : '', stat: x ? x.stat : S().stats[0].id, days: x ? (SPREAD[x.goal || x.plan] || [0, 1, 2, 3, 4, 5, 6]) : [], start: '07:00', end: '07:30', every: 1, alarm: '', from: monday(today()), until: '', memo: '', skip: [], rev: 0 };
}
$('wdSrc').addEventListener('change', sync); $('wdAll').addEventListener('change', sync); $('wdEvery').addEventListener('change', sync);
let lastStart = '';
$('wdStart').addEventListener('focus', () => { lastStart = $('wdStart').value; });
$('wdStart').addEventListener('change', () => {          // 시작을 옮기면 길이는 그대로
  const s = $('wdStart').value, e = $('wdEnd').value; if (!isTime(s) || !isTime(e) || !isTime(lastStart)) return;
  const n = (mins(s) + ((mins(e) - mins(lastStart) + 1440) % 1440)) % 1440; $('wdEnd').value = `${pad(Math.floor(n / 60))}:${pad(n % 60)}`; lastStart = s;
});
$('wdDays').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); });
document.querySelector('.wd-quick').addEventListener('click', (e) => { const s = e.target.dataset.set; if (s) $('wdDays').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(s.includes(b.dataset.d)))); });
$('wdCancel').addEventListener('click', () => $('wkDlg').close());
$('wkForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const src = $('wdSrc').value, x = findSrc(src), all = $('wdAll').checked, start = $('wdStart').value, end = $('wdEnd').value;
  const days = [...$('wdDays').querySelectorAll('[aria-pressed="true"]')].map((b) => +b.dataset.d), from = $('wdFrom').value, until = $('wdUntil').value, name = x ? x.name : $('wdName').value.trim(), yearly = $('wdEvery').value === 'y';
  const next = { ...edit, src, name, stat: x ? x.stat : $('wdStat').value, days: yearly ? [] : days, yearly, start: all ? '' : start, end: all ? '' : end, every: yearly ? 1 : +$('wdEvery').value, alarm: all ? $('wdAlarmD').value : $('wdAlarm').value, from, until, memo: $('wdMemo').value.trim() };
  const err = !name ? '이름을 적어 주세요.' : !yearly && !days.length ? '요일을 하나 이상 골라 주세요.' : !all && (!isTime(start) || !isTime(end)) ? '시작과 끝 시간을 정해 주세요.' : !all && start === end ? '끝 시간을 시작 시간과 다르게 정해 주세요.'
    : !isDay(from) ? (yearly ? '날짜를 골라 주세요.' : '시작하는 날을 골라 주세요.') : until && until < firstDay(next) ? '마지막 날이 첫 일정보다 빨라요.' : '';
  $('wdErr').textContent = err; if (err) return;
  next.rev++;
  const i = state.routines.findIndex((r) => r.id === next.id); if (i < 0) state.routines.push(next); else state.routines[i] = next;
  save(); $('wkDlg').close(); render(); changed();
});
$('wdDel').addEventListener('click', () => { if (!confirm('이 루틴을 지울까요? 지금까지 체크한 기록은 그대로 남아요.')) return; state.routines = state.routines.filter((r) => r.id !== edit.id); save(); $('wkDlg').close(); render(); changed(); });
$('wdSkip').addEventListener('click', () => { const r = state.routines.find((x) => x.id === edit.id); r.skip.push(editDay); r.rev++; save(); $('wkDlg').close(); render(); changed(); });
$('wkAdd').addEventListener('click', () => openDlg(blank()));
$('wkAddY').addEventListener('click', () => openDlg({ ...blank(), yearly: true, days: [], start: '', end: '', from: today() }));
$('wkGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) openDlg(state.routines.find((r) => r.id === b.dataset.r), b.dataset.k); });
['wkList', 'wkYear'].forEach((id) => $(id).addEventListener('click', (e) => { const n = e.target.closest('[data-new]'), d = e.target.closest('[data-edit]'); if (n) openDlg(blank(n.dataset.new)); else if (d) openDlg(state.routines.find((r) => r.id === d.dataset.edit)); }));
$('wkPrev').addEventListener('click', () => { week = plus(week, -7); renderGrid(); changed(); });
$('wkNext').addEventListener('click', () => { week = plus(week, 7); renderGrid(); changed(); });
$('wkNow').addEventListener('click', () => { week = monday(today()); renderGrid(); changed(); });
$('wkPlan').addEventListener('change', (e) => { state.plan = e.target.checked; save(); renderGrid(); });

/* ── ICS (RFC 5545) ── */
const txt = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const enc = new TextEncoder();
function fold(line) {                                     // 한 줄은 75바이트까지, 글자 중간에서 자르지 않음
  let out = '', n = 0;
  for (const ch of line) { const w = enc.encode(ch).length; if (n + w > 75) { out += '\r\n '; n = 1; } out += ch; n += w; }
  return out;
}
const ymd = (k) => k.replace(/-/g, ''), hms = (t) => t.replace(':', '') + '00';
const utc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
function zone() {                                         // 서머타임이 없는 곳(도쿄·서울 등)은 시간대를 적고, 있는 곳은 기기 현지 시각으로 둠
  const id = Intl.DateTimeFormat().resolvedOptions().timeZone, y = new Date().getFullYear(), off = Array.from({ length: 12 }, (_, m) => -new Date(y, m, 1).getTimezoneOffset());
  if (!id || off.some((o) => o !== off[0])) return null;
  const o = `${off[0] < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(off[0]) / 60))}${pad(Math.abs(off[0]) % 60)}`;
  return { id, lines: ['BEGIN:VTIMEZONE', `TZID:${id}`, 'BEGIN:STANDARD', 'DTSTART:19700101T000000', `TZOFFSETFROM:${o}`, `TZOFFSETTO:${o}`, 'END:STANDARD', 'END:VTIMEZONE'] };
}
function buildIcs(stat = '') {
  const z = zone(), stamp = utc(new Date()), at = (k, t) => `${z ? `;TZID=${z.id}` : ''}:${ymd(k)}T${hms(t)}`, out = [];
  const st = S().stats.find((t) => t.id === stat);
  let n = 0;
  state.routines.forEach((r) => {
    const x = info(r), f = firstDay(r); if ((stat && x.stat !== stat) || (r.until && f > r.until)) return;
    n++;
    const until = !r.until ? '' : ';UNTIL=' + (!r.start ? ymd(r.until) : z ? utc(new Date(parse(r.until).setHours(23, 59, 59))) : `${ymd(r.until)}T235959`);
    out.push('BEGIN:VEVENT', `UID:${r.id}@lifegame`, `DTSTAMP:${stamp}`, `SEQUENCE:${r.rev}`, `SUMMARY:${txt(x.name)}`,
      ...(r.start ? [`DTSTART${at(f, r.start)}`, `DTEND${at(overnight(r) ? plus(f, 1) : f, r.end)}`] : [`DTSTART;VALUE=DATE:${ymd(f)}`, `DTEND;VALUE=DATE:${ymd(plus(f, 1))}`, 'TRANSP:TRANSPARENT']),
      r.yearly ? `RRULE:FREQ=YEARLY${until};${leap(r) ? 'BYMONTH=2;BYMONTHDAY=-1' : `BYMONTH=${+r.from.slice(5, 7)};BYMONTHDAY=${+r.from.slice(8)}`}` : `RRULE:FREQ=WEEKLY;INTERVAL=${r.every}${until};BYDAY=${ORDER.filter((d) => r.days.includes(d)).map((d) => BY[d]).join(',')};WKST=MO`,
      ...r.skip.map((k) => (r.start ? `EXDATE${at(k, r.start)}` : `EXDATE;VALUE=DATE:${ymd(k)}`)),
      ...(x.statName ? [`CATEGORIES:${txt(x.statName)}`] : []), ...(r.memo ? [`DESCRIPTION:${txt(r.memo)}`] : []),
      ...(r.alarm !== '' && r.alarm != null ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(x.name)}`, `TRIGGER:${{ d0: 'PT9H', d1: '-PT15H', d7: '-P6DT15H' }[r.alarm] || `${+r.alarm ? '-' : ''}PT${+r.alarm}M`}`, 'END:VALARM'] : []), 'END:VEVENT');
  });
  if (state.plan && !stat) planItems().forEach((p) => { n++; out.push('BEGIN:VEVENT', `UID:plan-${p.id}@lifegame`, `DTSTAMP:${stamp}`, `SUMMARY:${txt(p.name)}`, `DTSTART;VALUE=DATE:${ymd(p.at)}`, `DTEND;VALUE=DATE:${ymd(plus(p.at, 1))}`, 'TRANSP:TRANSPARENT', 'END:VEVENT'); });
  const name = st ? `LifeGame ${st.name}` : 'LifeGame';
  return { n, name, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LifeGame//Week//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${txt(name)}`, ...(z ? [`X-WR-TIMEZONE:${z.id}`, ...z.lines] : []), ...out, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n' };
}
$('wkExport').addEventListener('click', () => {
  const c = buildIcs($('wkStat').value);
  if (!c.n) { $('wkOutNote').textContent = '담을 루틴이 없어요. 먼저 항목에 루틴을 정하거나 ‘담을 루틴’을 바꿔 주세요.'; return; }
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([c.text], { type: 'text/calendar;charset=utf-8' }));
  a.href = u; a.download = `${c.name.replace(/[^\p{L}\p{N} _-]/gu, '')}.ics`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  $('wkOutNote').textContent = `일정 ${c.n}개를 담은 파일을 만들었어요. 파일을 열어 ‘LifeGame’ 캘린더에 넣으세요.`;
});

window.addEventListener('storage', (e) => { if (e.key === KEY) state = load(); if (String(e.key).startsWith('lifegame.') && !$('wkDlg').open) render(); });
document.addEventListener('lifegame:refreshed', render);
// 연간 화면이 그날의 매년 하는 일과 로드맵 날짜를 읽어 감
window.LifeGameWeek = { start: () => week,
  today: () => Object.fromEntries(state.routines.filter((r) => r.src && occurs(r, today())).map((r) => [r.src, r.start])),
  plan: (src) => { const r = state.routines.find((x) => x.src === src && !x.yearly); openDlg(r || blank(src)); },
  yearEvents: (y) => [
  ...state.routines.filter((r) => r.yearly).map((r) => ({ k: onYear(r, y), name: info(r).name, r })).filter((x) => occurs(x.r, x.k)),
  ...planItems().filter((p) => p.at.startsWith(`${y}-`)).map((p) => ({ k: p.at, name: p.name })),
].map(({ k, name }) => ({ k, name })) };
setInterval(() => { if (!$('wkDlg').open) renderGrid(); }, 60000);
render();
window.LifeGame.redrawToday();
})();
