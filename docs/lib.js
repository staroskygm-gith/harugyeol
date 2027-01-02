// 화면과 무관한 순수 로직: 시간 계산, 검색, 비교, 백업 병합

/* ---------- 날짜·시간 ---------- */
export const DAY_START_HOUR = 4; // 새벽 4시 전은 전날 하루로 본다

export function dateKey(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function todayKey(now = new Date()) {
  const d = new Date(now);
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1);
  return dateKey(d);
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + n));
}
export function toMin(t) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t || '');
  return m ? +m[1] * 60 + +m[2] : null;
}
export function fmtClock(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function fmtDur(min) {
  const m = Math.round(min), h = Math.floor(m / 60);
  return h ? `${h}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`;
}
// 잠: 기상한 날 0시를 기준으로 한 분. 전날 밤 취침은 음수가 된다.
export function sleepSpan(rec) {
  const bed = toMin(rec?.bed), wake = toMin(rec?.wake);
  if (bed === null || wake === null || bed === wake) return null;
  const dur = (wake - bed + 1440) % 1440;
  return { start: wake - dur, end: wake, dur };
}
// 낮 활동 시각: 새벽 4시 전이면 그 하루의 늦은 밤으로 본다.
export function dayMin(t) {
  const m = toMin(t);
  return m === null ? null : m < DAY_START_HOUR * 60 ? m + 1440 : m;
}
export function lastMeal(rec) {
  const ts = (rec?.meals || []).map(m => dayMin(m.t)).filter(v => v !== null);
  return ts.length ? Math.max(...ts) : null;
}

/* ---------- 통계 ---------- */
export const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
export function spread(a) {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
}
// 하루의 마지막 식사·카페인·운동과 그날 밤 잠(다음 날짜 기록)을 잇는다.
export function nights(days, from, to) {
  const out = [];
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const rec = days[k] && !days[k].deleted ? days[k] : null;
    const prevKey = addDays(k, -1);
    const prev = days[prevKey] && !days[prevKey].deleted ? days[prevKey] : null;
    const span = rec ? sleepSpan(rec) : null;
    const rel = v => (v === null ? null : v - 1440);
    out.push({
      key: k, span, sleepQ: rec?.sleepQ || null, mood: rec?.mood || null, clear: rec?.clear || null,
      meal: rel(lastMeal(prev)), caf: rel(dayMin(prev?.caffeine)), ex: rel(dayMin(prev?.exEnd)),
    });
  }
  return out;
}
export const MIN_GROUP = 5;
export function compareGap(ns, field, hours) {
  const near = [], far = [];
  for (const n of ns) {
    if (!n.span || n[field] === null || !n.sleepQ) continue;
    const gap = n.span.start - n[field];
    if (gap < 0) continue; // 시각 입력이 뒤바뀐 경우
    (gap < hours * 60 ? near : far).push(n);
  }
  const sum = g => ({ n: g.length, q: mean(g.map(x => x.sleepQ)), dur: mean(g.map(x => x.span.dur)) });
  return { near: sum(near), far: sum(far), ready: near.length >= MIN_GROUP && far.length >= MIN_GROUP };
}

// 켜고 끄는 기록 항목. night = 지난밤 잠에 관한 항목, high = 비교할 때 '많은 쪽'으로 보는 기준
export const ITEMS = [
  { id: 'latency', name: '잠들기까지 걸린 시간', fields: ['latency'], night: true, high: r => r.latency >= 30, hi: '30분 이상', lo: '30분 미만', note: 'k-insomnia' },
  { id: 'awake', name: '밤중에 깬 횟수', fields: ['awake'], night: true, high: r => r.awake >= 2, hi: '2번 이상', lo: '1번 이하', note: 'k-insomnia' },
  { id: 'work', name: '일한 시간', fields: ['work'], high: r => r.work >= 10, hi: '10시간 이상', lo: '10시간 미만', note: 'k-overwork' },
  { id: 'eye', name: '눈 상태', fields: ['eye'], high: r => r.eye <= 2, hi: '피로한 날', lo: '그 밖의 날', note: 'k-eye-screen' },
  { id: 'ear', name: '이어폰 시간과 볼륨', fields: ['earMin', 'earVol'], high: r => r.earMin >= 60, hi: '1시간 이상', lo: '1시간 미만', note: 'k-safe-listening' },
  { id: 'rumi', name: '되새김 정도', fields: ['rumi'], high: r => r.rumi >= 4, hi: '많은 날', lo: '그 밖의 날', note: 'k-rumination' },
  { id: 'lang', name: '언어 공부 시간', fields: ['lang'], high: r => r.lang > 0, hi: '공부한 날', lo: '안 한 날', note: 'k-language' },
  { id: 'veg', name: '채소 먹은 횟수', fields: ['veg'], high: r => r.veg >= 3, hi: '3번 이상', lo: '2번 이하', note: 'k-diet-veg' },
  { id: 'salty', name: '짜게 먹은 정도', fields: ['salty'], high: r => r.salty >= 4, hi: '짜게 먹은 날', lo: '그 밖의 날', note: 'k-diet-salt' },
  { id: 'water', name: '물 마신 양', fields: ['water'], high: r => r.water >= 8, hi: '8컵 이상', lo: '8컵 미만', note: 'k-hydration' },
  { id: 'supp', name: '영양제와 약', fields: ['supp'], note: 'k-supp-guide' },
];
export const cleanItems = v => (Array.isArray(v) ? ITEMS.map(i => i.id).filter(id => v.includes(id)) : []);
const filled = v => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
export const hasItem = (rec, item) => item.fields.some(f => filled(rec?.[f]));
// 그날 기분과, 그날 밤(지난밤 항목이면 지난밤) 수면의 질과 깬 횟수를 두 묶음으로 비교한다
export function compareItem(days, item, from, to) {
  const g = { mood: { hi: [], lo: [] }, sleepQ: { hi: [], lo: [] }, awake: { hi: [], lo: [] } };
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const rec = days[k];
    if (!rec || rec.deleted || !(item.use ? item.use(rec) : filled(rec[item.fields[0]]))) continue;
    const side = item.high(rec) ? 'hi' : 'lo';
    const night = item.night ? rec : days[addDays(k, 1)];
    if (rec.mood) g.mood[side].push(rec.mood);
    if (night && !night.deleted && night.sleepQ) g.sleepQ[side].push(night.sleepQ);
    if (night && !night.deleted && filled(night.awake)) g.awake[side].push(night.awake);
  }
  const one = ({ hi, lo }) => ({ hi: { n: hi.length, v: mean(hi) }, lo: { n: lo.length, v: mean(lo) }, ready: hi.length >= MIN_GROUP && lo.length >= MIN_GROUP });
  return { mood: one(g.mood), sleepQ: one(g.sleepQ), awake: one(g.awake) };
}
// 기간 안에 적은 영양제 이름과 먹은 날 수, 처음 적은 날. 많이 먹은 순
export function suppNames(days, from, to) {
  const m = new Map();
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const d = days[k];
    if (!d || d.deleted) continue;
    for (const name of d.supp || []) { const x = m.get(name) || { name, n: 0, first: k }; x.n++; m.set(name, x); }
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko'));
}
// 처음 적은 날부터, 기록이 있는 날을 먹은 날과 적지 않은 날로 나눈다
export const compareSupp = (days, { name, first }, to) =>
  compareItem(days, { fields: ['supp'], use: () => true, high: r => (r.supp || []).includes(name) }, first, to);
export function weekSum(days, field, to) {
  const vs = [];
  for (let i = 0; i < 7; i++) { const d = days[addDays(to, -i)]; if (d && !d.deleted && filled(d[field])) vs.push(d[field]); }
  return { n: vs.length, sum: vs.reduce((a, v) => a + v, 0) };
}

/* ---------- 검색 ---------- */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export const norm = s => String(s ?? '').normalize('NFC').toLowerCase();
const isCho = s => s.length > 0 && [...s].every(c => CHO.includes(c));
const cho = s => [...s].map(c => {
  const i = c.charCodeAt(0) - 0xac00;
  return i >= 0 && i < 11172 ? CHO[Math.floor(i / 588)] : c;
}).join('');

const SYN = [
  ['수면', '잠', '취침', '숙면', '꿀잠', 'sleep'],
  ['불면', '불면증', '잠이안', '못잤', '못잠', '뒤척'],
  ['치매', '알츠하이머', '인지저하', '인지', 'dementia'],
  ['뇌', '두뇌', '머리', '기억력', '기억', 'brain'],
  ['운동', '신체활동', '걷기', '산책', '달리기', '러닝', '조깅', '헬스', '근력', '걸음'],
  ['식사', '음식', '식단', '밥', '먹는', '먹기', '먹으', '먹고', '끼니', '섭취'],
  ['야식', '늦은식사', '밤늦게', '취침전식사'],
  ['카페인', '커피', '녹차', '홍차', '에너지음료', '콜라'],
  ['술', '음주', '알코올', '맥주', '소주', '와인'],
  ['시간대', '타이밍', '언제', '몇시', '시각'],
  ['기분', '감정', '우울', '스트레스', '불안'],
  ['낮잠', '졸림', '피곤', '피로'],
  ['이어폰', '헤드폰', '이어버드', '에어팟', '볼륨', '음량'],
  ['청력', '난청', '귀가', '보청기', '이명'],
  ['되새김', '되새기', '곱씹', '반추', '집착', '안좋은기억', '나쁜기억'],
  ['언어', '외국어', '영어', '일본어', '중국어', '이중언어'],
  ['땀', '발한'], ['칼로리', '열량', 'kcal'], ['체온', '더위', '열사병'],
  ['눈', '시력', '안구', '안과'], ['과로', '야근', '초과근무', '장시간'],
  ['화면', '스마트폰', '모니터', '컴퓨터', '핸드폰', '휴대폰'],
  ['에너지', '활력', '활동력', '기운'], ['장기간', '오랜', '평생'], ['면역', '감기', '백신'],
  ['영양제', '보충제', '보조제', '건강기능식품', '건기식', '비타민'],
  ['허리', '요통', '척추'],
  ['규칙', '규칙성', '일정하게', '리듬'],
];
const STOP = new Set(['뭐', '뭐야', '무엇', '왜', '어떻게', '어때', '어떤', '정말', '진짜', '나는', '내가', '좋아',
  '좋을까', '좋은', '될까', '되나', '있어', '있나', '있을까', '걸려', '걸릴까', '관련', '관계', '영향', '대해', '하면', '해야', '할까', '하나', '때', '수', '좀', '더', '하는', '얼마나']);
const PARTICLE = /(에서는|에서|으로|까지|부터|이랑|하고|에는|에게|은|는|이|가|을|를|에|의|도|와|과|로|랑|만)$/;
const FALSE_ONE = { 잠: '깐시', 술: '', 뇌: '', 밥: '', 땀: '', 물: '', 귀: '', 눈: '치' };

export function parseQuery(q) {
  const raw = norm(q).replace(/[?!.,~"'()]/g, ' ').split(/\s+/).filter(Boolean);
  let words = raw.filter(w => !STOP.has(w));
  if (!words.length) words = raw;
  return [...new Set(words)].map(w => {
    if (w.startsWith('#') || isCho(w)) return { terms: [[w, 1]] };
    const terms = new Map([[w, 1]]);
    const stem = w.replace(PARTICLE, '');
    if (stem && stem !== w && (stem.length > 1 || stem in FALSE_ONE)) terms.set(stem, 0.95);
    if (w.length >= 3) terms.set(w.slice(0, 2), Math.max(terms.get(w.slice(0, 2)) || 0, 0.5));
    for (const g of SYN) {
      if (g.some(t => t === w || t === stem || (t.length > 1 && w.startsWith(t))))
        for (const t of g) if (!terms.has(t)) terms.set(t, 0.45);
    }
    return { terms: [...terms] };
  });
}

// 띄어쓰기를 없앤 글과 단어 시작 위치
function prep(text) {
  let s = ''; const starts = new Set(); let gap = true;
  for (const c of norm(text)) {
    if (/\s/.test(c)) { gap = true; continue; }
    if (gap || /[^\p{L}\p{N}]/u.test(s.slice(-1))) starts.add(s.length);
    gap = false; s += c;
  }
  return { s, starts, c: cho(s) };
}
function has(p, term) {
  const wordStart = isCho(term) || term.length === 1;
  const hay = isCho(term) ? p.c : p.s;
  for (let i = hay.indexOf(term); i >= 0; i = hay.indexOf(term, i + 1)) {
    if (!wordStart) return true;
    if (p.starts.has(i) && !(FALSE_ONE[term] && FALSE_ONE[term].includes(p.s[i + 1] || ' '))) return true;
  }
  return false;
}
export const indexDoc = doc => ({ doc, f: doc.fields.map(([text, w]) => [prep(text), w]) });

export function search(index, q) {
  const tokens = parseQuery(q);
  if (!tokens.length) return [];
  // 어디에나 나오는 말보다 드문 말에 더 무게를 둔다
  const hits = index.map(d => tokens.map(t => {
    let best = 0;
    for (const [term, tw] of t.terms) for (const [p, fw] of d.f) {
      if (tw * fw > best && has(p, term)) best = tw * fw;
    }
    return best;
  }));
  const idf = tokens.map((_, i) => Math.log(1 + index.length / (1 + hits.filter(h => h[i]).length)) + 0.3);
  const res = index.map((d, n) => {
    const h = hits[n], matched = h.filter(Boolean).length;
    const score = h.reduce((s, v, i) => s + v * idf[i], 0) * (matched / tokens.length);
    return { doc: d.doc, score, all: matched === tokens.length };
  }).filter(r => r.score > 0);
  const top = Math.max(0, ...res.map(r => r.score));
  return res.filter(r => r.all || r.score >= top * 0.35)
    .sort((a, b) => b.score - a.score || String(b.doc.date || '').localeCompare(String(a.doc.date || '')));
}

// 원문에서 강조할 구간. 띄어쓰기 차이를 허용한다.
export function highlightRegex(q) {
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const terms = parseQuery(q).flatMap(t => t.terms.map(x => x[0])).filter(t => !isCho(t) && t.length > 1)
    .sort((a, b) => b.length - a.length).map(t => [...t].map(esc).join('\\s*'));
  return terms.length ? new RegExp(`(${terms.join('|')})`, 'giu') : null;
}

/* ---------- 데이터 검증·병합 ---------- */
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const time = v => (toMin(v) === null ? '' : v);
const num = (v, max) => (v !== '' && v !== null && Number.isFinite(+v) && +v >= 0 && +v <= max ? Math.round(+v) : null);
const half = (v, max) => (num(v, max) === null ? null : Math.round(+v * 2) / 2);
const rate = v => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const stamp = v => (Number.isFinite(v) && v > 0 ? v : 1);

const names = v => [...new Set((Array.isArray(v) ? v : []).map(x => str(x, 40).replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 30);
export function cleanDay(r) {
  if (r?.deleted) return { deleted: true, updatedAt: stamp(r.updatedAt) };
  return {
    bed: time(r?.bed), wake: time(r?.wake), sleepQ: rate(r?.sleepQ), mood: rate(r?.mood), clear: rate(r?.clear),
    meals: (Array.isArray(r?.meals) ? r.meals : []).slice(0, 20).map(m => ({ t: time(m?.t), text: str(m?.text, 200) })),
    caffeine: time(r?.caffeine), alcohol: r?.alcohol === true,
    exType: str(r?.exType, 100), exMin: num(r?.exMin, 1440), exEnd: time(r?.exEnd), steps: num(r?.steps, 200000),
    latency: num(r?.latency, 720), awake: num(r?.awake, 50), work: half(r?.work, 24), eye: rate(r?.eye),
    earMin: num(r?.earMin, 1440), earVol: rate(r?.earVol), rumi: rate(r?.rumi), lang: num(r?.lang, 1440),
    veg: num(r?.veg, 20), salty: rate(r?.salty), water: half(r?.water, 50), supp: names(r?.supp),
    diary: str(r?.diary, 5000), updatedAt: stamp(r?.updatedAt),
  };
}
export function cleanNote(n) {
  if (n?.deleted) return { id: str(n.id, 60), deleted: true, updatedAt: stamp(n.updatedAt) };
  return { id: str(n?.id, 60), title: str(n?.title, 200), body: str(n?.body, 20000), tags: str(n?.tags, 200),
    source: str(n?.source, 1000), updatedAt: stamp(n?.updatedAt) };
}
export const emptyDb = () => ({ app: 'for-health', version: 1, days: {}, notes: {} });
export function cleanDb(raw) {
  if (raw?.app !== 'for-health' || raw.version !== 1 || typeof raw.days !== 'object' || !raw.days)
    throw new Error('이 앱의 백업 파일이 아니에요.');
  const db = emptyDb();
  for (const [k, v] of Object.entries(raw.days))
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && addDays(k, 0) === k) db.days[k] = cleanDay(v);
  for (const v of Object.values(raw.notes || {})) {
    const n = cleanNote(v);
    if (/^[\w-]+$/.test(n.id) && n.id !== '__proto__') db.notes[n.id] = n;
  }
  return db;
}
// 같은 항목은 나중에 고친 쪽을 남긴다. 삭제도 수정으로 친다.
export function mergeDb(a, b) {
  const out = emptyDb();
  let changed = 0;
  for (const part of ['days', 'notes']) {
    Object.assign(out[part], a[part]);
    for (const [k, v] of Object.entries(b[part]))
      if (!out[part][k] || v.updatedAt > out[part][k].updatedAt) { out[part][k] = v; changed++; }
  }
  return { db: out, changed };
}

/* ---------- 호흡 타이머 ---------- */
export const PACES = [[3, 4], [4, 6], [5, 7]];
// 숨 중간에 끊기지 않도록 마지막 내쉬기까지 채운 길이(초)
export const breathTotal = (min, [i, o]) => Math.ceil(min * 60 / (i + o)) * (i + o);
// 시작 후 sec초의 상태. size는 0(다 내쉼)~1(다 들이쉼)
export function breathAt(sec, [i, o]) {
  const t = sec % (i + o), inhale = t < i;
  const p = inhale ? t / i : (t - i) / o;
  const e = (1 - Math.cos(Math.PI * p)) / 2;
  return { inhale, left: Math.ceil(inhale ? i - t : i + o - t), size: inhale ? e : 1 - e, step: Math.floor(sec / (i + o)) * 2 + (inhale ? 0 : 1) };
}
