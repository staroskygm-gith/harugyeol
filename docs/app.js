import * as L from './lib.js';
import { NOTES, TOPICS } from './notes.js';
import { breatheView, stopBreathing } from './breathe.js';

const KEY = 'for-health-v1';
const main = document.getElementById('main');
const RATE = {
  sleepQ: ['나쁨', '별로', '보통', '좋음', '푹 잠'],
  mood: ['힘듦', '가라앉음', '보통', '좋음', '아주 좋음'],
  clear: ['멍함', '흐림', '보통', '맑음', '또렷함'],
  eye: ['아픔', '피로', '보통', '편안', '아주 편안'],
  earVol: ['아주 작게', '작게', '중간', '크게', '아주 크게'],
  rumi: ['없음', '조금', '보통', '많음', '종일'],
  salty: ['아주 싱겁게', '싱겁게', '보통', '짜게', '아주 짜게'],
};

/* ---------- 작은 도구 ---------- */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = v;
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
function s(tag, attrs, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}
let toastTimer;
function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.textContent = ''; }, ms);
}
const dayLabel = key => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
};

/* ---------- 저장 ---------- */
function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return L.emptyDb();
  try { return L.cleanDb(JSON.parse(raw)); }
  catch {
    // 읽지 못한 원본은 덮어쓰지 않고 따로 남긴다
    localStorage.setItem(`${KEY}-broken-${Date.now()}`, raw);
    localStorage.removeItem(KEY);
    toast('저장된 기록을 읽지 못해 원본을 따로 보관했어요. 백업 파일로 복원해 주세요.', 9000);
    return L.emptyDb();
  }
}
// 다른 탭에서 쓴 내용을 지우지 않도록 매번 다시 읽고 바꾼다
function mutate(fn) {
  const db = load();
  fn(db);
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { toast('저장하지 못했어요. 저장 공간을 확인하고 백업해 주세요.', 9000); return false; }
}
let persistAsked = false;
function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

// 켠 기록 항목은 이 기기의 설정으로 따로 둔다
function getItems() {
  try { return L.cleanItems(JSON.parse(localStorage.getItem(`${KEY}-items`))); } catch { return []; }
}
function setItems(ids) {
  try { localStorage.setItem(`${KEY}-items`, JSON.stringify(L.cleanItems(ids))); return true; }
  catch { toast('설정을 저장하지 못했어요.'); return false; }
}

/* ---------- 기록 ---------- */
let curDay = null;
function viewToday(arg) {
  const today = L.todayKey();
  curDay = /^\d{4}-\d{2}-\d{2}$/.test(arg || '') && arg <= today ? arg : today;
  const stored = load().days[curDay];
  const rec = L.cleanDay(stored?.deleted ? {} : stored || {});
  const day = curDay;
  const state = h('p', { class: 'sub' }, stored && !stored.deleted ? '저장된 기록이에요. 고치면 바로 저장돼요.' : '적는 즉시 저장돼요. 채우고 싶은 것만 채우세요.');
  const save = () => {
    askPersist();
    rec.updatedAt = Date.now();
    if (mutate(db => { db.days[day] = L.cleanDay(rec); })) state.textContent = '저장됨';
  };
  const input = (label, key, type, extra = {}) => {
    const id = `f-${key}`;
    return h('div', { class: 'field' }, h('label', { for: id }, label),
      h('input', { id, type, value: rec[key] ?? '', ...extra, oninput: e => {
        if (!e.target.checkValidity()) { state.textContent = `${label}: 값을 확인해 주세요. 아직 저장되지 않았어요.`; return; }
        rec[key] = e.target.value; save(); sleepOut();
      } }));
  };
  const rating = (label, key) => {
    const btns = RATE[key].map((name, i) => h('button', { type: 'button', 'aria-pressed': String(rec[key] === i + 1), onclick: () => {
      rec[key] = rec[key] === i + 1 ? null : i + 1;
      btns.forEach((b, j) => b.setAttribute('aria-pressed', String(rec[key] === j + 1)));
      save();
    } }, name));
    return h('fieldset', {}, h('legend', { class: 'label' }, label), h('div', { class: 'rate' }, btns));
  };
  const out = h('div', { class: 'out', 'aria-live': 'polite' });
  function sleepOut() {
    const n = L.nights({ ...load().days, [day]: rec }, day, day)[0];
    if (!n.span) { out.textContent = '잠든 시각과 일어난 시각을 적으면 수면 시간이 계산돼요.'; return; }
    const gap = n.meal === null ? null : n.span.start - n.meal;
    out.textContent = `${L.fmtDur(n.span.dur)} 잤어요.` + (gap !== null && gap >= 0 ? ` 전날 마지막 식사 후 ${L.fmtDur(gap)} 뒤에 잠들었어요.` : '');
  }
  sleepOut();

  const meals = h('div');
  function drawMeals() {
    meals.replaceChildren(...rec.meals.map((m, i) => h('div', { class: 'meal' },
      h('input', { type: 'time', 'aria-label': `식사 ${i + 1} 시각`, value: m.t, oninput: e => { m.t = e.target.value; save(); } }),
      h('input', { type: 'text', maxlength: 200, 'aria-label': `식사 ${i + 1} 내용`, placeholder: '예: 현미밥, 된장국', value: m.text, oninput: e => { m.text = e.target.value; save(); } }),
      h('button', { type: 'button', 'aria-label': `식사 ${i + 1} 지우기`, onclick: () => { rec.meals.splice(i, 1); save(); drawMeals(); } }, '✕'))));
  }
  drawMeals();
  const addMeal = h('button', { type: 'button', onclick: () => {
    if (rec.meals.length >= 20) return toast('하루에 20개까지 적을 수 있어요.');
    const d = new Date();
    rec.meals.push({ t: day === L.todayKey() ? L.fmtClock(d.getHours() * 60 + d.getMinutes()) : '', text: '' });
    save(); drawMeals();
    meals.lastChild.querySelector('input[type=text]').focus();
  } }, '+ 먹은 것 추가');

  // 최근 60일에 적은 이름을 눌러서 고른다. 기록에서 바로 찾으므로 목록을 따로 저장하지 않는다
  const supps = () => {
    const seen = L.suppNames(load().days, L.addDays(today, -59), today).map(x => x.name).sort((a, b) => a.localeCompare(b, 'ko'));
    const list = [...new Set([...seen, ...rec.supp])];
    const chips = h('div', { class: 'chips', role: 'group', 'aria-label': '먹은 영양제와 약' });
    const flip = name => { rec.supp = rec.supp.includes(name) ? rec.supp.filter(x => x !== name) : [...rec.supp, name]; save(); draw(); };
    const draw = () => chips.replaceChildren(...list.map(name => h('button', { type: 'button', 'aria-pressed': String(rec.supp.includes(name)), onclick: () => {
      flip(name); chips.children[list.indexOf(name)].focus();
    } }, name)));
    const add = () => {
      const typed = box.value.replace(/\s+/g, ' ').trim();
      if (!typed) return;
      const name = list.find(x => x.toLowerCase() === typed.toLowerCase()) || typed;
      if (rec.supp.length >= 30 && !rec.supp.includes(name)) return toast('하루에 30개까지 적을 수 있어요.');
      if (!list.includes(name)) list.push(name);
      if (!rec.supp.includes(name)) flip(name);
      box.value = ''; box.focus();
    };
    const box = h('input', { id: 'f-supp', type: 'text', maxlength: 40, placeholder: '예: 비타민 D 1000IU', onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } } });
    draw();
    return h('section', {}, h('h2', {}, '영양제와 약'), h('p', { class: 'sub' }, '먹은 것을 누르세요. 한 번 적은 이름은 다음 날에도 나와요.'), chips,
      h('label', { for: 'f-supp' }, '새로 추가하기'), h('div', { class: 'addrow' }, box, h('button', { type: 'button', id: 'supp-add', onclick: add }, '추가')));
  };

  // 꺼 둔 항목이라도 그날 적은 값이 있으면 보여준다
  const items = getItems();
  const on = id => items.includes(id) || L.hasItem(rec, L.ITEMS.find(i => i.id === id));
  const minutes = { min: 0, max: 1440, inputmode: 'numeric' };
  const picker = h('details', { class: 'picker', id: 'picker' }, h('summary', {}, `기록 항목 고르기 (${items.length}개 켜짐)`),
    h('p', { class: 'sub' }, '꼭 보고 싶은 한두 가지만 켜 보세요. 꺼도 적어 둔 기록은 지워지지 않아요.'),
    L.ITEMS.map(i => h('label', { class: 'check' }, h('input', { type: 'checkbox', 'data-item': i.id, checked: items.includes(i.id), onchange: e => {
      const now = getItems().filter(x => x !== i.id);
      if (!setItems(e.target.checked ? [...now, i.id] : now)) { e.target.checked = !e.target.checked; return; }
      const y = e.target.getBoundingClientRect().top;
      viewToday(day);
      const p = document.getElementById('picker'); p.open = true;
      const box = p.querySelector(`[data-item=${i.id}]`);
      scrollBy(0, box.getBoundingClientRect().top - y);
      box.focus({ preventScroll: true });
    } }), i.name)));
  const life = [
    on('work') && input('일한 시간(시간)', 'work', 'number', { min: 0, max: 24, step: 0.5, inputmode: 'decimal', placeholder: '예: 8.5' }),
    on('eye') && rating('눈은 어땠나요?', 'eye'),
    on('ear') && input('이어폰 사용 시간(분)', 'earMin', 'number', minutes),
    on('ear') && rating('이어폰 볼륨', 'earVol'),
    on('lang') && input('언어 공부(분)', 'lang', 'number', minutes),
  ].filter(Boolean);

  const go = k => { location.hash = `today/${k}`; };
  main.replaceChildren(
    h('h1', {}, day === today ? '오늘의 기록' : dayLabel(day)),
    state,
    h('div', { class: 'daynav' },
      h('button', { type: 'button', 'aria-label': '이전 날', onclick: () => go(L.addDays(day, -1)) }, '←'),
      h('input', { type: 'date', 'aria-label': '날짜', value: day, max: today, onchange: e => { if (e.target.value && e.target.value <= today) go(e.target.value); } }),
      h('button', { type: 'button', 'aria-label': '다음 날', disabled: day >= today, onclick: () => go(L.addDays(day, 1)) }, '→')),
    h('section', {}, h('h2', {}, '지난밤 잠'),
      h('div', { class: 'grid' }, input('잠든 시각', 'bed', 'time'), input('일어난 시각', 'wake', 'time')),
      out, rating('잘 잤나요?', 'sleepQ'),
      h('div', { class: 'grid' }, on('latency') && input('잠들기까지(분)', 'latency', 'number', { min: 0, max: 720, inputmode: 'numeric' }),
        on('awake') && input('밤중에 깬 횟수', 'awake', 'number', { min: 0, max: 50, inputmode: 'numeric' }))),
    h('section', {}, h('h2', {}, '먹고 마신 것'),
      meals, h('div', { class: 'field' }, addMeal),
      h('div', { class: 'grid' }, input('마지막 카페인 시각', 'caffeine', 'time'),
        h('div', { class: 'field' }, h('span', { class: 'label' }, '음주'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: rec.alcohol, onchange: e => { rec.alcohol = e.target.checked; save(); } }), '술을 마셨어요'))),
      (on('veg') || on('water')) && h('div', { class: 'grid' }, on('veg') && input('채소 먹은 횟수', 'veg', 'number', { min: 0, max: 20, inputmode: 'numeric', placeholder: '예: 3' }),
        on('water') && input('물 마신 양(컵)', 'water', 'number', { min: 0, max: 50, step: 0.5, inputmode: 'decimal', placeholder: '1컵 = 200mL' })),
      on('salty') && rating('얼마나 짜게 먹었나요?', 'salty'),
      h('p', { class: 'sub' }, '자정을 넘겨 먹었어도 새벽 4시 전이면 그날 기록에 적으세요.')),
    on('supp') ? supps() : '',
    h('section', {}, h('h2', {}, '몸 움직임'),
      input('무엇을 했나요?', 'exType', 'text', { maxlength: 100, placeholder: '예: 빠르게 걷기' }),
      h('div', { class: 'grid' }, input('운동 시간(분)', 'exMin', 'number', { min: 0, max: 1440, inputmode: 'numeric' }), input('끝난 시각', 'exEnd', 'time')),
      input('걸음 수', 'steps', 'number', { min: 0, max: 200000, inputmode: 'numeric' })),
    life.length ? h('section', {}, h('h2', {}, '하루 생활'), life) : '',
    h('section', {}, h('h2', {}, '마음과 머리'),
      rating('기분', 'mood'), rating('머리 맑기', 'clear'),
      on('rumi') && [rating('안 좋은 기억이나 걱정을 되새겼나요?', 'rumi'), h('p', { class: 'sub' }, '적는 일이 오히려 생각을 키우면 이 항목은 꺼 두세요.')],
      h('label', { for: 'f-diary' }, '한 줄 일기'),
      h('textarea', { id: 'f-diary', maxlength: 5000, placeholder: '#두통 처럼 태그를 달면 나중에 모아 볼 수 있어요.', value: rec.diary, oninput: e => { rec.diary = e.target.value; save(); } })),
    h('section', {}, picker),
    stored && !stored.deleted ? h('button', { type: 'button', class: 'danger', onclick: () => {
      if (!confirm(`${dayLabel(day)} 기록을 지울까요? 되돌릴 수 없어요.`)) return;
      if (mutate(db => { db.days[day] = { deleted: true, updatedAt: Date.now() }; })) { toast('기록을 지웠어요.'); render(); }
    } }, '이날 기록 지우기') : '',
  );
}

/* ---------- 찾기 ---------- */
const find = { q: '', type: 'all', topic: '', period: '0', mood: '' };
function recText(r) {
  const sp = L.sleepSpan(r);
  return [
    sp && `수면 ${L.fmtDur(sp.dur)} (${r.bed}~${r.wake})`, r.sleepQ && `수면의 질 ${RATE.sleepQ[r.sleepQ - 1]}`,
    r.meals.length && `식사 ${r.meals.map(m => `${m.t} ${m.text}`.trim()).join(', ')}`,
    r.caffeine && `카페인 ${r.caffeine}`, r.alcohol && '음주',
    (r.exType || r.exMin) && `운동 ${[r.exType, r.exMin && `${r.exMin}분`].filter(Boolean).join(' ')}`,
    r.steps !== null && `걸음 ${r.steps.toLocaleString('ko-KR')}보`,
    r.mood && `기분 ${RATE.mood[r.mood - 1]}`, r.clear && `머리 ${RATE.clear[r.clear - 1]}`,
    r.latency !== null && `잠들기까지 ${r.latency}분`, r.awake !== null && `밤중에 깸 ${r.awake}번`,
    r.work !== null && `일한 시간 ${r.work}시간`, r.eye && `눈 상태 ${RATE.eye[r.eye - 1]}`,
    (r.earMin !== null || r.earVol) && `이어폰 ${[r.earMin !== null && `${r.earMin}분`, r.earVol && `볼륨 ${RATE.earVol[r.earVol - 1]}`].filter(Boolean).join(' ')}`,
    r.rumi && `되새김 ${RATE.rumi[r.rumi - 1]}`, r.lang !== null && `언어 공부 ${r.lang}분`,
    r.veg !== null && `채소 ${r.veg}번`, r.salty && `간 ${RATE.salty[r.salty - 1]}`, r.water !== null && `물 ${r.water}컵`,
    r.supp.length && `영양제와 약 ${r.supp.join(', ')}`,
  ].filter(Boolean).join(' · ');
}
function buildIndex() {
  const db = load(), docs = [];
  for (const n of NOTES) docs.push({ kind: 'note', id: n.id, title: n.title, text: `${n.summary}\n${n.body}\n${n.action}`, tags: n.tags, badge: `지식 · ${n.grade}`,
    fields: [[n.title, 3], [n.tags, 2], [n.keys || '', 2], [n.summary, 2], [`${n.body} ${n.action}`, 1]] });
  for (const n of Object.values(db.notes)) if (!n.deleted) docs.push({ kind: 'note', id: n.id, title: n.title, text: n.body, tags: n.tags, badge: n.body ? '내 노트' : '궁금한 것',
    fields: [[n.title, 3], [n.tags, 2], [n.body, 1]] });
  for (const [date, r] of Object.entries(db.days)) if (!r.deleted) {
    const info = recText(r);
    if (!info && !r.diary) continue;
    docs.push({ kind: 'day', date, mood: r.mood, title: dayLabel(date), text: [r.diary, info].filter(Boolean).join('\n'), tags: '', badge: date,
      fields: [[r.diary, 2], [info, 1.2], [`${date} ${dayLabel(date)}`, 2]] });
  }
  return docs.map(L.indexDoc);
}
function marked(text, re) {
  return re ? text.split(re).map((t, i) => (i % 2 ? h('mark', {}, t) : t)) : [text];
}
function snippet(text, re) {
  const flat = text.replace(/\n+/g, ' ');
  let at = 0;
  if (re) { const m = flat.search(re); if (m > 45) at = m - 30; }
  return marked((at ? '…' : '') + flat.slice(at, at + 130) + (flat.length > at + 130 ? '…' : ''), re);
}
function viewSearch() {
  const index = buildIndex();
  const list = h('div'), count = h('p', { class: 'sub', role: 'status' });
  const tagCount = {};
  for (const r of Object.values(load().days)) for (const t of (r.diary || '').match(/#[\p{L}\p{N}_]+/gu) || []) tagCount[t] = (tagCount[t] || 0) + 1;
  const myTags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);

  function draw() {
    const since = +find.period ? L.addDays(L.todayKey(), 1 - find.period) : '';
    const pool = index.filter(({ doc: d }) =>
      (find.type === 'all' || d.kind === find.type) &&
      (!find.topic || (d.kind === 'note' && d.tags.includes(find.topic))) &&
      (!since || (d.kind === 'day' && d.date >= since)) &&
      (!find.mood || (d.kind === 'day' && d.mood && (find.mood === 'low' ? d.mood <= 2 : d.mood >= 4))));
    const q = find.q.trim();
    const res = q ? L.search(pool, q) : pool.map(p => ({ doc: p.doc })).sort((a, b) =>
      (a.doc.kind === b.doc.kind ? String(b.doc.date || '').localeCompare(String(a.doc.date || '')) : a.doc.kind === 'note' ? -1 : 1));
    const re = q ? L.highlightRegex(q) : null;
    count.textContent = q ? `${res.length}개를 찾았어요` : `모두 ${res.length}개`;
    list.replaceChildren(...res.slice(0, 60).map(({ doc: d }) => h('button', { type: 'button', class: 'result', onclick: () => { location.hash = d.kind === 'day' ? `today/${d.date}` : `note/${d.id}`; } },
      h('span', { class: 'sub' }, d.badge), h('h3', {}, marked(d.title, re)), h('p', { class: 'sub' }, snippet(d.text, re)))));
    if (res.length > 60) list.append(h('p', { class: 'sub' }, '먼저 60개만 보여드려요. 검색어나 조건으로 좁혀 보세요.'));
    if (q) list.append(h('section', {}, h('h2', {}, res.length ? '원하는 답이 없나요?' : '아직 답이 없어요'),
      h('p', {}, '궁금한 것으로 저장해 두고, 나중에 답을 찾아 채울 수 있어요.'),
      h('button', { type: 'button', onclick: () => {
        const id = newId();
        if (mutate(db => { db.notes[id] = L.cleanNote({ id, title: q, updatedAt: Date.now() }); })) { toast('궁금한 것으로 저장했어요.'); location.hash = `note/${id}`; }
      } }, `"${q.length > 20 ? q.slice(0, 20) + '…' : q}" 저장`)));
  }
  const box = h('input', { type: 'search', 'aria-label': '검색어나 질문', placeholder: '예: 커피 몇 시까지? / ㅅㅁ / 두통', value: find.q, oninput: e => { find.q = e.target.value; draw(); } });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': '주제' }, TOPICS.map(t => h('button', { type: 'button', 'aria-pressed': String(find.topic === t), onclick: () => {
    find.topic = find.topic === t ? '' : t;
    [...chips.children].forEach(b => b.setAttribute('aria-pressed', String(b.textContent === find.topic)));
    draw();
  } }, t)));
  const sel = (label, key, opts) => h('div', { class: 'field' }, h('label', { for: `s-${key}` }, label),
    h('select', { id: `s-${key}`, onchange: e => { find[key] = e.target.value; draw(); } }, opts.map(([v, n]) => h('option', { value: v, selected: find[key] === v }, n))));
  main.replaceChildren(h('h1', {}, '찾기'), h('p', { class: 'sub' }, '내 기록과 지식 노트를 함께 찾아요.'), box, chips,
    myTags.length ? h('div', { class: 'chips', role: 'group', 'aria-label': '내 태그' }, myTags.map(t => h('button', { type: 'button', onclick: () => { find.q = box.value = t; draw(); } }, t))) : '',
    h('details', { open: find.type !== 'all' || find.period !== '0' || !!find.mood }, h('summary', {}, '조건으로 좁히기'), h('div', { class: 'grid' },
      sel('종류', 'type', [['all', '전체'], ['day', '내 기록'], ['note', '노트']]),
      sel('기록 기간', 'period', [['0', '전체'], ['7', '최근 7일'], ['30', '최근 30일'], ['90', '최근 90일']]),
      sel('그날 기분', 'mood', [['', '전체'], ['low', '힘들었던 날'], ['high', '좋았던 날']]))),
    h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { location.hash = 'edit'; } }, '+ 새 노트')),
    count, list);
  draw();
}

/* ---------- 노트 ---------- */
const newId = () => 'n-' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
const back = () => h('button', { type: 'button', class: 'link', onclick: () => { location.hash = 'search'; } }, '← 찾기로');
function safeLink(text, url) {
  try { if (/^https?:$/.test(new URL(url).protocol)) return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text); } catch { /* 주소가 아니면 글자로 */ }
  return text;
}
function viewNote(id) {
  const k = NOTES.find(n => n.id === id);
  if (k) {
    main.replaceChildren(back(), h('h1', {}, k.title), h('p', { class: 'sub' }, `${k.grade} · ${k.checked} 확인`),
      h('section', {}, h('p', {}, h('strong', {}, k.summary)), h('p', { class: 'pre' }, k.body)),
      h('section', {}, h('h2', {}, '이렇게 해 보기'), h('p', {}, k.action),
        k.id === 'k-slow-breathing' && h('a', { href: '#breathe', class: 'btn' }, '호흡 타이머 열기')),
      h('section', {}, h('h2', {}, '출처'), h('ul', {}, k.sources.map(([t, u]) => h('li', {}, safeLink(t, u)))),
        h('p', { class: 'sub' }, '논문 초록과 공식 요약을 바탕으로 정리했어요. 일반 정보이며 진단이나 치료를 대신하지 않아요.')));
    return;
  }
  const n = load().notes[id];
  if (!n || n.deleted) { main.replaceChildren(back(), h('p', {}, '노트를 찾을 수 없어요.')); return; }
  main.replaceChildren(back(), h('h1', {}, n.title), h('p', { class: 'sub' }, [n.body ? '내 노트' : '궁금한 것', n.tags].filter(Boolean).join(' · ')),
    h('section', {}, n.body ? h('p', { class: 'pre' }, n.body) : h('p', {}, '아직 답이 없어요. 답을 찾으면 여기에 채워 주세요.'),
      n.source ? h('p', { class: 'sub' }, '출처: ', safeLink(n.source, n.source)) : ''),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'primary', onclick: () => { location.hash = `edit/${id}`; } }, n.body ? '고치기' : '답 채우기'),
      !n.body && h('button', { type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(`${n.title}\n\n믿을 만한 출처와 확인 날짜를 포함해 쉽게 정리해 줘. 근거가 약하거나 논쟁 중이면 그렇게 말해 줘.`); toast('질문을 복사했어요. Claude에게 붙여 넣으세요.'); }
        catch { toast('복사하지 못했어요. 제목을 직접 복사해 주세요.'); }
      } }, 'Claude에게 물을 질문 복사'),
      h('button', { type: 'button', class: 'danger', onclick: () => {
        if (!confirm('이 노트를 지울까요? 되돌릴 수 없어요.')) return;
        if (mutate(db => { db.notes[id] = { id, deleted: true, updatedAt: Date.now() }; })) { toast('노트를 지웠어요.'); location.hash = 'search'; }
      } }, '지우기')));
}
function viewEdit(id) {
  const found = id ? load().notes[id] : null;
  const n = found && !found.deleted ? found : { title: '', body: '', tags: '', source: '' };
  const nid = found && !found.deleted ? id : newId();
  const f = (label, key, tag = 'input', max = 200, ph = '') => h('div', { class: 'field' }, h('label', { for: `n-${key}` }, label),
    h(tag, { id: `n-${key}`, maxlength: max, placeholder: ph, value: n[key] }));
  const val = key => document.getElementById(`n-${key}`).value.trim();
  main.replaceChildren(back(), h('h1', {}, found ? '노트 고치기' : '새 노트'), h('section', {},
    f('제목이나 질문', 'title'), f('내용 (모르면 비워 두세요)', 'body', 'textarea', 20000), f('주제', 'tags', 'input', 200, '예: 수면 음식'), f('출처 주소', 'source', 'input', 1000, 'https://'),
    h('button', { type: 'button', class: 'primary', onclick: () => {
      if (!val('title')) { toast('제목을 적어 주세요.'); document.getElementById('n-title').focus(); return; }
      const note = L.cleanNote({ id: nid, title: val('title'), body: val('body'), tags: val('tags'), source: val('source'), updatedAt: Date.now() });
      askPersist();
      if (mutate(db => { db.notes[nid] = note; })) { toast('노트를 저장했어요.'); location.hash = `note/${nid}`; }
    } }, '저장')));
}

/* ---------- 돌아보기 ---------- */
let span = 14;
const signed = (v, f) => (v === null ? '없음' : f(v));
function timeline(ns) {
  const rows = ns.filter(n => n.span);
  const pts = rows.flatMap(n => [n.span.start, n.span.end, n.meal, n.ex].filter(v => v !== null));
  const lo = Math.floor((Math.min(...pts) - 30) / 180) * 180, hi = Math.ceil((Math.max(...pts) + 30) / 180) * 180;
  const W = Math.max(260, Math.min(620, main.clientWidth - 66)), left = 50, right = 14, rowH = 28, top = 26, H = top + rows.length * rowH + 4;
  const x = m => left + ((m - lo) / (hi - lo)) * (W - left - right);
  const g = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': '날짜별 잠든 시간대와 마지막 식사, 운동이 끝난 시각' });
  const step = hi - lo > 1440 || W < 300 ? 360 : 180;
  for (let m = lo; m <= hi; m += step) {
    g.append(s('line', { x1: x(m), x2: x(m), y1: top, y2: H, class: 'grid-l' }), s('text', { x: x(m), y: 14, 'text-anchor': 'middle' }, String(((m / 60) % 24 + 24) % 24) + '시'));
  }
  const tip = h('div', { class: 'tip', hidden: true });
  rows.slice().reverse().forEach((n, i) => {
    const y = top + i * rowH, cy = y + rowH / 2;
    const info = `${dayLabel(n.key)} · ${L.fmtDur(n.span.dur)} 수면\n잠 ${L.fmtClock(n.span.start)}~${L.fmtClock(n.span.end)}` +
      (n.meal !== null ? `\n마지막 식사 ${L.fmtClock(n.meal)}` : '') + (n.ex !== null ? `\n운동 끝 ${L.fmtClock(n.ex)}` : '');
    g.append(s('text', { x: 0, y: cy + 4 }, n.key.slice(5).replace('-', '/')),
      s('rect', { x: x(n.span.start), y: cy - 7, width: Math.max(2, x(n.span.end) - x(n.span.start)), height: 14, rx: 4, class: 'f1' }));
    if (n.ex !== null) g.append(s('circle', { cx: x(n.ex), cy, r: 6, class: 'dot f3' }));
    if (n.meal !== null) g.append(s('circle', { cx: x(n.meal), cy, r: 6, class: 'dot f2' }));
    const hit = s('rect', { x: 0, y, width: W, height: rowH, class: 'hit', tabindex: 0, role: 'img', 'aria-label': info.replace(/\n/g, ', ') });
    const show = () => { tip.textContent = info; tip.hidden = false; tip.style.top = `${((y + rowH + 4) / H) * g.getBoundingClientRect().height}px`; };
    const hide = () => { tip.hidden = true; };
    hit.addEventListener('pointerenter', show); hit.addEventListener('click', show); hit.addEventListener('focus', show);
    hit.addEventListener('pointerleave', hide); hit.addEventListener('blur', hide);
    g.append(hit);
  });
  return h('div', { class: 'chart' }, g, tip);
}
function viewReview() {
  const days = load().days, to = L.todayKey(), from = L.addDays(to, 1 - span);
  const ns = L.nights(days, from, to), slept = ns.filter(n => n.span);
  const active = Object.entries(days).filter(([k, r]) => !r.deleted && k >= L.addDays(to, -6) && k <= to).reduce((a, [, r]) => a + (r.exMin || 0), 0);
  const avgDur = L.mean(slept.map(n => n.span.dur)), sd = L.spread(slept.map(n => n.span.start));
  const q = L.mean(ns.filter(n => n.sleepQ).map(n => n.sleepQ));
  const tile = (label, value, sub) => h('div', { class: 'tile' }, h('span', { class: 'sub' }, label), h('b', {}, value), h('span', { class: 'sub' }, sub));
  const cmp = (title, field, hours, noteId) => {
    const c = L.compareGap(L.nights(days, L.addDays(to, -89), to), field, hours);
    const line = (name, g) => h('p', {}, `${name}: 수면의 질 ${g.q.toFixed(1)}점, ${L.fmtDur(g.dur)} (${g.n}일)`);
    return h('div', { class: 'cmp' }, h('h3', {}, title),
      c.ready ? [line(`잠들기 ${hours}시간 안`, c.near), line(`${hours}시간 이상 전`, c.far)]
        : h('p', { class: 'sub' }, `아직 비교하기엔 기록이 적어요. ${hours}시간 안 ${c.near.n}일, 이상 전 ${c.far.n}일 (각 ${L.MIN_GROUP}일부터 비교)`),
      h('a', { href: `#note/${noteId}`, class: 'sub' }, '연구에서는?'));
  };
  const items = L.ITEMS.filter(i => getItems().includes(i.id));
  const week = (id, field, label, f, sub) => {
    if (!items.some(i => i.id === id)) return null;
    const w = L.weekSum(days, field, to);
    return tile(`최근 7일 ${label}`, w.n ? f(w.sum) : '없음', `${w.n}일 기록${sub}`);
  };
  const weeks = [week('work', 'work', '일', v => `${v}시간`, ''), week('ear', 'earMin', '이어폰', L.fmtDur, ''), week('lang', 'lang', '언어 공부', L.fmtDur, '')].filter(Boolean);
  const itemCmp = i => {
    if (i.id === 'supp') return suppCmp(i);
    return cmpBox(i, L.compareItem(days, i, L.addDays(to, -89), to));
  };
  const suppCmp = i => {
    const all = L.suppNames(days, L.addDays(to, -89), to);
    if (!all.length) return h('div', { class: 'cmp' }, h('h3', {}, i.name), h('p', { class: 'sub' }, '아직 적은 것이 없어요.'));
    return [h('p', { class: 'sub', id: 'supp-note' }, '영양제와 약은 처음 적은 날부터 비교하고, 적지 않은 날은 안 먹은 날로 세어요. 처방약은 이 결과를 보고 스스로 끊거나 줄이지 마세요.'),
      ...all.slice(0, 8).map(x => cmpBox({ name: `${x.name} (최근 90일 중 ${x.n}일)`, hi: '먹은 날', lo: '안 먹은 날', note: i.note }, L.compareSupp(days, x, to)))];
  };
  const cmpBox = (i, c) => {
    const line = (name, m, u = '점') => h('p', { class: m.ready ? null : 'sub' }, m.ready
      ? `${name}: ${i.hi} ${m.hi.v.toFixed(1)}${u} (${m.hi.n}일), ${i.lo} ${m.lo.v.toFixed(1)}${u} (${m.lo.n}일)`
      : `${name}: 아직 기록이 적어요. ${i.hi} ${m.hi.n}일, ${i.lo} ${m.lo.n}일`);
    return h('div', { class: 'cmp' }, h('h3', {}, i.name), line('그날 기분', c.mood), line(i.night ? '지난밤 수면의 질' : '그날 밤 수면의 질', c.sleepQ),
      !i.night && (items.some(x => x.id === 'awake') || c.awake.hi.n + c.awake.lo.n > 0) && line('그날 밤 깬 횟수', c.awake, '번'),
      h('a', { href: `#note/${i.note}`, class: 'sub' }, '연구에서는?'));
  };
  const picks = h('div', { class: 'chips', role: 'group', 'aria-label': '기간' }, [14, 30].map(d => h('button', { type: 'button', 'aria-pressed': String(span === d), onclick: () => { span = d; viewReview(); } }, `최근 ${d}일`)));
  main.replaceChildren(h('h1', {}, '돌아보기'), picks,
    h('div', { class: 'tiles' },
      tile('평균 수면', signed(avgDur, L.fmtDur), `${slept.length}일 기록`),
      tile('잠든 시각 편차', signed(sd, v => `±${L.fmtDur(v)}`), '작을수록 규칙적'),
      tile('수면의 질', signed(q, v => `${v.toFixed(1)}점`), '5점 만점'),
      tile('최근 7일 운동', `${active}분`, '권장: 중강도 150분 이상'), weeks),
    h('section', {}, h('h2', {}, '잠과 식사, 운동의 시간대'),
      slept.length ? [
        h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'bar b1' }), '잠'), h('span', {}, h('i', { class: 'b2' }), '전날 마지막 식사'), h('span', {}, h('i', { class: 'b3' }), '전날 운동 끝')),
        timeline(ns),
        h('details', {}, h('summary', {}, '표로 보기'), h('div', { class: 'scroll' }, h('table', {},
          h('thead', {}, h('tr', {}, ['날짜', '잠듦', '일어남', '수면', '마지막 식사', '운동 끝'].map(t => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, slept.slice().reverse().map(n => h('tr', {}, [n.key, L.fmtClock(n.span.start), L.fmtClock(n.span.end), L.fmtDur(n.span.dur),
            n.meal === null ? '–' : L.fmtClock(n.meal), n.ex === null ? '–' : L.fmtClock(n.ex)].map(t => h('td', {}, t))))))))]
        : h('p', { class: 'sub' }, '잠든 시각과 일어난 시각을 하루만 적어도 그림이 나타나요.')),
    h('section', {}, h('h2', {}, '나에게는 어떨까?'), h('p', { class: 'sub' }, '최근 90일 기록을 비교해요. 함께 나타난 차이일 뿐, 원인이라는 뜻은 아니에요.'),
      cmp('마지막 식사', 'meal', 3, 'k-meal-sleep'), cmp('마지막 카페인', 'caf', 9, 'k-caffeine'), cmp('운동이 끝난 시각', 'ex', 4, 'k-exercise-time')),
    items.length ? h('section', {}, h('h2', {}, '켜 둔 항목과 기분, 잠'), h('p', { class: 'sub' }, `최근 90일 기록이에요. 기분과 수면의 질은 5점 만점이에요. 각 ${L.MIN_GROUP}일부터 비교하고, 나누는 기준은 보기 쉽게 정한 것이지 의학적 기준은 아니에요.`), items.flatMap(itemCmp))
      : h('p', { class: 'sub' }, '기록 화면 아래의 "기록 항목 고르기"에서 불면, 일, 눈, 이어폰 등을 켜면 여기서 비교할 수 있어요.'));
}

/* ---------- 보관 ---------- */
function viewData() {
  const db = load();
  const nDays = Object.values(db.days).filter(r => !r.deleted).length, nNotes = Object.values(db.notes).filter(r => !r.deleted).length;
  const file = h('input', { type: 'file', id: 'restore', accept: '.json,application/json', onchange: async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (f.size > 20e6) throw new Error('파일이 너무 커요.');
      let raw;
      try { raw = JSON.parse(await f.text()); } catch { throw new Error('백업 파일을 읽을 수 없어요.'); }
      const incoming = L.cleanDb(raw);
      let changed = 0;
      if (mutate(cur => { const m = L.mergeDb(cur, incoming); changed = m.changed; Object.assign(cur, m.db); })) { viewData(); toast(`복원했어요. ${changed}개가 추가되거나 바뀌었어요.`, 5000); }
    } catch (err) { e.target.value = ''; toast(err.message, 6000); }
  } });
  const last = localStorage.getItem(`${KEY}-backup`);
  main.replaceChildren(h('h1', {}, '보관'), h('p', { class: 'sub' }, `기록 ${nDays}일, 내 노트 ${nNotes}개가 이 브라우저에만 저장돼 있어요.`),
    h('section', {}, h('h2', {}, '백업'), h('p', {}, '브라우저 데이터를 지우면 기록도 사라져요. 일주일에 한 번은 백업해 주세요.'),
      h('p', { class: 'sub' }, last ? `마지막 백업: ${last}` : '아직 백업한 적이 없어요.'),
      h('button', { type: 'button', class: 'primary', onclick: () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(load(), null, 1)], { type: 'application/json' }));
        h('a', { href: url, download: `harugyeol-${L.dateKey(new Date())}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        localStorage.setItem(`${KEY}-backup`, L.dateKey(new Date()));
        viewData(); toast('백업 파일을 내려받았어요. 암호화되지 않으니 안전한 곳에 두세요.', 6000);
      } }, '백업 파일 내려받기')),
    h('section', {}, h('h2', {}, '복원하고 합치기'), h('p', {}, '맥과 휴대폰의 기록은 자동으로 합쳐지지 않아요. 한쪽의 백업 파일을 다른 쪽에서 열면 합쳐지고, 같은 날짜가 겹치면 나중에 고친 하루가 남아요.'),
      h('label', { for: 'restore' }, '백업 파일 고르기'), file),
    h('section', {}, h('h2', {}, '알아두세요'), h('p', {}, '이 앱은 기록과 습관을 돕는 도구이며 진단이나 치료를 대신하지 않아요. 걱정되는 증상이 계속되면 의료진과 상의하세요.'),
      h('p', {}, '마음이 많이 힘들 때는 혼자 견디지 마세요. 자살예방 상담전화 ', h('a', { href: 'tel:109' }, '109'), '번은 24시간 열려 있어요.')));
}

/* ---------- 화면 이동 ---------- */
const views = { today: viewToday, search: viewSearch, note: viewNote, edit: viewEdit, review: viewReview, data: viewData, breathe: () => breatheView(main, h, toast) };
function render() {
  stopBreathing();
  const [name, arg] = location.hash.slice(1).split('/');
  const v = Object.hasOwn(views, name) ? name : 'today';
  const tab = v === 'note' || v === 'edit' ? 'search' : v;
  document.querySelectorAll('nav a').forEach(a => (a.hash === `#${tab}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  views[v](arg);
  scrollTo(0, 0);
}
addEventListener('hashchange', () => { render(); main.focus({ preventScroll: true }); });
// 앱을 켜 둔 채 날이 바뀌면 새 날짜로 옮긴다
let seenToday = L.todayKey();
document.addEventListener('visibilitychange', () => {
  const t = L.todayKey();
  if (document.visibilityState === 'visible' && t !== seenToday) {
    const wasToday = curDay === seenToday;
    seenToday = t;
    if (wasToday && (location.hash === '' || location.hash.startsWith('#today'))) { if (location.hash === '' || location.hash === '#today') render(); else location.hash = 'today'; }
  }
});
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
