// 실행: node --test test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './docs/lib.js';
import { NOTES, TOPICS } from './docs/notes.js';

const docs = NOTES.map(n => L.indexDoc({ id: n.id, fields: [[n.title, 3], [n.tags, 2], [n.keys || '', 2], [n.summary, 2], [`${n.body} ${n.action}`, 1]] }));
const day = (date, diary) => L.indexDoc({ id: date, date, fields: [[diary, 2]] });
const ids = (q, ix = docs) => L.search(ix, q).map(r => r.doc.id);

test('잠든 시각이 자정 전이든 후든 수면 시간이 맞다', () => {
  assert.deepEqual(L.sleepSpan({ bed: '23:30', wake: '07:00' }), { start: -30, end: 420, dur: 450 });
  assert.equal(L.sleepSpan({ bed: '00:30', wake: '07:00' }).start, 30);
  assert.equal(L.sleepSpan({ bed: '', wake: '07:00' }), null);
});
test('새벽 4시 전은 전날 하루', () => {
  assert.equal(L.todayKey(new Date(2027, 0, 1, 3, 59)), '2026-12-31');
  assert.equal(L.todayKey(new Date(2027, 0, 1, 4, 0)), '2027-01-01');
  assert.equal(L.addDays('2028-02-28', 1), '2028-02-29');
});
test('전날 마지막 식사와 그날 밤 잠을 잇는다', () => {
  const days = { '2026-12-31': L.cleanDay({ meals: [{ t: '12:00' }, { t: '21:30' }] }), '2027-01-01': L.cleanDay({ bed: '23:30', wake: '07:00', sleepQ: 3 }) };
  const [n] = L.nights(days, '2027-01-01', '2027-01-01');
  assert.equal(n.span.start - n.meal, 120);
  days['2026-12-31'].meals.push({ t: '00:30', text: '' });
  assert.equal(L.nights(days, '2027-01-01', '2027-01-01')[0].meal, 30);
});
test('비교는 양쪽에 5일씩 모여야 한다', () => {
  const mk = (gap, i) => ({ key: String(i), span: { start: 0, dur: 400 }, sleepQ: 3, meal: -gap });
  const a = [1, 2, 3, 4, 5].map(i => mk(60, i)), b = [1, 2, 3, 4].map(i => mk(300, i));
  assert.equal(L.compareGap([...a, ...b], 'meal', 3).ready, false);
  assert.equal(L.compareGap([...a, ...b, mk(180, 9)], 'meal', 3).ready, true);
});
test('자연스러운 질문이 맞는 노트를 먼저 찾는다', () => {
  for (const [q, id] of [
    ['커피 몇 시까지 마셔도 돼?', 'k-caffeine'], ['잠이 부족하면 치매에 걸려?', 'k-sleep-dementia'],
    ['하루에 몇 걸음 걸어야 해?', 'k-steps'], ['술 마시면 잠 잘 와?', 'k-alcohol'],
    ['저녁 운동 잠 방해', 'k-exercise-time'], ['야식 먹고 자면', 'k-meal-sleep'],
    ['뇌 청소', 'k-brain-clean'], ['몇시간 자야', 'k-sleep-amount'], ['지중해식', 'k-mind-diet'],
    ['땀 많이 흘리면 칼로리 소모', 'k-sweat-calorie'], ['달리기 체온 변화', 'k-body-temp'], ['달리기와 치매', 'k-mvpa-dementia'],
    ['이어폰 볼륨 하루 몇 시간', 'k-safe-listening'], ['헤드폰', 'k-safe-listening'], ['난청 치매', 'k-hearing-dementia'], ['음악 들으면 치매', 'k-sound-type'],
    ['안 좋은 기억을 되새김', 'k-rumination'], ['자꾸 곱씹어', 'k-rumination'], ['우울감과 치매', 'k-depression'],
    ['영어 공부', 'k-language'],
    ['깊은 잠', 'k-sleep-stages'], ['렘수면', 'k-sleep-stages'], ['잠과 기억력', 'k-sleep-memory'], ['마음 회복', 'k-sleep-emotion'], ['근육 회복', 'k-sleep-body'],
    ['면역력', 'k-sleep-immune'], ['새 날의 에너지', 'k-sleep-energy'], ['장기간 수면 습관', 'k-sleep-longterm'], ['주말에 몰아 자기', 'k-sleep-weekend'],
    ['낮잠', 'k-nap'], ['개운하게 일어나기', 'k-sleep-habits'], ['코골이', 'k-sleep-habits'],
    ['눈 건강 습관', 'k-eye-basics'], ['새벽 1시 넘어 자면', 'k-late-bed'], ['22시에 자야 해?', 'k-late-bed'], ['불규칙한 잠 치매', 'k-irregular-dementia'],
    ['불면증', 'k-insomnia'], ['과로', 'k-overwork'], ['야근', 'k-overwork'], ['블루라이트 안경', 'k-eye-screen'], ['렌즈 끼고 잠', 'k-eye-lens'],
    ['술과 눈', 'k-eye-alcohol'], ['술과 치매', 'k-alcohol-dementia'], ['녹내장', 'k-eye-sleep'], ['눈앞이 번쩍', 'k-eye-emergency'], ['근시', 'k-eye-myopia'], ['새로운 언어 배우기', 'k-language'], ['물 얼마나 마셔', 'k-hydration'], ['사우나', 'k-sauna'],
  ]) {
    const r = ids(q);
    assert.ok(r.slice(0, 2).includes(id), `${q} → ${r.slice(0, 4)}`);
  }
});
test('알츠하이머로 치매 노트도 함께 찾는다', () => {
  const r = ids('알츠하이머');
  assert.ok(r.includes('k-sleep-dementia') && r.includes('k-brain-clean'));
});
test('초성, 비슷한 말, 띄어쓰기, 태그', () => {
  assert.ok(ids('ㅅㅁ').includes('k-sleep-amount'));
  assert.ok(ids('ㅋㅍ').includes('k-caffeine'));
  const ix = [day('2027-01-01', '#두통 때문에 낮 잠 잤다'), day('2027-01-02', '잠깐 산책'), day('2027-01-03', '기술 공부')];
  assert.deepEqual(ids('두통', ix), ['2027-01-01']);
  assert.deepEqual(ids('#두통', ix), ['2027-01-01']);
  assert.deepEqual(ids('낮잠', ix), ['2027-01-01']);
  assert.deepEqual(ids('운동', ix), ['2027-01-02']);
  assert.deepEqual(ids('술', ix), []);
  assert.deepEqual(ids('수면', ix), ['2027-01-01']);
  assert.deepEqual(ids('없는단어', ix), []);
});
test('특수문자를 검색해도 오류가 없다', () => { for (const q of ['(', '[a', '\\', '*+', '??', ' ']) { ids(q); L.highlightRegex(q); } });
test('백업 병합은 나중에 고친 쪽과 삭제를 지킨다', () => {
  const a = L.emptyDb(), b = L.emptyDb();
  a.days['2027-01-01'] = L.cleanDay({ diary: '옛것', updatedAt: 10 });
  b.days['2027-01-01'] = L.cleanDay({ diary: '새것', updatedAt: 20 });
  b.days['2027-01-02'] = { deleted: true, updatedAt: 5 };
  const one = L.mergeDb(a, b), two = L.mergeDb(b, a);
  assert.deepEqual(one.db, two.db);
  assert.equal(one.db.days['2027-01-01'].diary, '새것');
  assert.equal(L.mergeDb(one.db, b).changed, 0);
  assert.deepEqual(L.cleanDb(JSON.parse(JSON.stringify(one.db))), one.db);
});
test('잘못된 백업은 거르거나 거절한다', () => {
  assert.throws(() => L.cleanDb({})); assert.throws(() => L.cleanDb(null));
  const db = L.cleanDb({ app: 'for-health', version: 1, days: { '2027-13-99': {}, '2027-01-01': { bed: '99:99', mood: 9, steps: 'x', meals: 'no' } }, notes: { x: { id: '<b>' } } });
  assert.deepEqual(Object.keys(db.days), ['2027-01-01']);
  assert.equal(db.days['2027-01-01'].mood, null);
  assert.deepEqual(db.notes, {});
});
test('노트마다 출처, 확인 날짜, 주제가 있다', () => {
  assert.equal(new Set(NOTES.map(n => n.id)).size, NOTES.length);
  for (const n of NOTES) {
    assert.ok(n.sources.length && n.sources.every(s => s[1].startsWith('https://')) && n.checked && n.action, n.id);
    assert.ok(n.tags.split(' ').every(t => TOPICS.includes(t)), n.id);
  }
});
test('선택 항목은 범위를 지키고, 예전 기록에는 빈 값으로 남는다', () => {
  const r = L.cleanDay({ latency: '0', awake: '51', work: '8.5', eye: 9, earMin: '90', earVol: 4, rumi: 2, lang: '' });
  assert.deepEqual([r.latency, r.awake, r.work, r.eye, r.earMin, r.earVol, r.rumi, r.lang], [0, null, 8.5, null, 90, 4, 2, null]);
  const old = L.cleanDay({ diary: '예전' });
  assert.ok(L.ITEMS.every(i => !L.hasItem(old, i)));
  assert.deepEqual(L.cleanDay(r), r);
  assert.deepEqual(L.cleanItems(['lang', 'x', 'work']), ['work', 'lang']);
  assert.deepEqual(L.cleanItems(null), []);
  assert.ok(L.ITEMS.every(i => NOTES.some(n => n.id === i.note)));
});
test('낮 항목은 그날 밤, 잠 항목은 지난밤과 비교한다', () => {
  const days = { '2027-01-01': L.cleanDay({ work: 12, awake: 3, mood: 2, sleepQ: 5 }), '2027-01-02': L.cleanDay({ sleepQ: 1 }) };
  const get = id => L.compareItem(days, L.ITEMS.find(i => i.id === id), '2027-01-01', '2027-01-02');
  assert.equal(get('work').sleepQ.hi.v, 1);
  assert.equal(get('awake').sleepQ.hi.v, 5);
  assert.equal(get('work').mood.hi.v, 2);
  assert.equal(get('work').mood.ready, false);
  assert.deepEqual(L.weekSum(days, 'work', '2027-01-02'), { n: 1, sum: 12 });
});
test('호흡 타이머는 들숨 뒤 날숨으로 이어지고 내쉬며 끝난다', () => {
  const p = [4, 6];
  assert.deepEqual(L.breathAt(0, p), { inhale: true, left: 4, size: 0, step: 0 });
  assert.deepEqual(L.breathAt(4, p), { inhale: false, left: 6, size: 1, step: 1 });
  assert.equal(L.breathAt(9.9, p).left, 1);
  assert.equal(L.breathAt(10, p).step, 2);
  for (const q of L.PACES) for (const m of [3, 5, 10]) {
    const t = L.breathTotal(m, q);
    assert.ok(t >= m * 60 && t < m * 60 + q[0] + q[1] && t % (q[0] + q[1]) === 0);
  }
});
test('식단 항목을 저장하고 그날 밤 깬 횟수와 비교한다', () => {
  const r = L.cleanDay({ veg: 3, salty: 5, water: 7.5 });
  assert.deepEqual([r.veg, r.salty, r.water], [3, 5, 7.5]);
  const bad = L.cleanDay({ veg: -1, salty: 9, water: 999 });
  assert.deepEqual([bad.veg, bad.salty, bad.water], [null, null, null]);
  const days = { '2027-01-01': L.cleanDay({ salty: 4, awake: 9 }), '2027-01-02': L.cleanDay({ salty: 2, awake: 2 }), '2027-01-03': L.cleanDay({ awake: 0 }) };
  const c = L.compareItem(days, L.ITEMS.find(i => i.id === 'salty'), '2027-01-01', '2027-01-03').awake;
  assert.deepEqual([c.hi, c.lo], [{ n: 1, v: 2 }, { n: 1, v: 0 }]);
});
test('영양제는 이름을 다듬어 저장하고 처음 적은 날부터 비교한다', () => {
  assert.deepEqual(L.cleanDay({ supp: [' 비타민  D ', '비타민 D', '', 3, 'x'.repeat(99)] }).supp.slice(0, 1), ['비타민 D']);
  assert.ok(L.cleanDay({ supp: ['x'.repeat(99)] }).supp[0].length <= 40);
  assert.deepEqual(L.cleanDay({ supp: 'no' }).supp, []);
  const item = L.ITEMS.find(i => i.id === 'supp');
  assert.equal(L.hasItem(L.cleanDay({}), item), false);
  const days = { '2027-01-01': L.cleanDay({ mood: 1 }), '2027-01-02': L.cleanDay({ supp: ['A'], mood: 4 }), '2027-01-03': L.cleanDay({ supp: ['A', 'B'], mood: 2 }), '2027-01-04': L.cleanDay({ mood: 5 }) };
  const all = L.suppNames(days, '2027-01-01', '2027-01-04');
  assert.deepEqual(all, [{ name: 'A', n: 2, first: '2027-01-02' }, { name: 'B', n: 1, first: '2027-01-03' }]);
  const c = L.compareSupp(days, all[0], '2027-01-04').mood;
  assert.deepEqual([c.hi, c.lo], [{ n: 2, v: 3 }, { n: 1, v: 5 }]);
});
