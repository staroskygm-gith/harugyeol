import { PACES, breathTotal, breathAt } from './lib.js';

const KEY = 'for-health-v1-breathe';
const MINS = [3, 5, 10];
const READY = 3; // 휴대폰을 내려놓을 준비 시간(초)
const canVibrate = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;
let stop = () => {};
export const stopBreathing = () => stop();

function getSet() {
  let v;
  try { v = JSON.parse(localStorage.getItem(KEY)); } catch { /* 기본값을 쓴다 */ }
  return { pace: PACES[v?.pace] ? v.pace : 1, min: MINS.includes(v?.min) ? v.min : 5, vib: v?.vib !== false };
}
const buzz = p => { try { navigator.vibrate?.(p); } catch { /* 진동이 없어도 화면으로 안내한다 */ } };

export function breatheView(main, h, toast) {
  const set = getSet();
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch { /* 설정만 잃는다 */ } };
  const choose = (label, key, opts) => {
    const btns = opts.map(([v, name]) => h('button', { type: 'button', 'aria-pressed': String(set[key] === v), onclick: () => {
      set[key] = v; keep();
      btns.forEach((b, j) => b.setAttribute('aria-pressed', String(opts[j][0] === v)));
    } }, name));
    return h('fieldset', {}, h('legend', { class: 'label' }, label), h('div', { class: 'chips' }, btns));
  };
  main.replaceChildren(h('h1', {}, '호흡 타이머'), h('p', { class: 'sub' }, '편안한 만큼만 천천히 쉬세요. 최대한 깊게 쉬지 않아도 괜찮아요.'),
    h('section', {},
      choose('들숨과 날숨', 'pace', PACES.map(([i, o], n) => [n, `${i}초 · ${o}초`])),
      choose('시간', 'min', MINS.map(m => [m, `${m}분`])),
      canVibrate ? [h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'vib', checked: set.vib, onchange: e => { set.vib = e.target.checked; keep(); } }), '진동으로 안내하기'),
        h('p', { class: 'sub' }, '한 번 울리면 들이쉬고, 짧게 두 번 울리면 내쉬세요. 끝날 때는 울리지 않아요.'),
        h('div', { class: 'field' }, h('button', { type: 'button', onclick: () => buzz([120, 1200, 70, 120, 70]) }, '진동 미리 느껴 보기'))] : '',
      h('button', { type: 'button', class: 'primary', id: 'breathe-go', onclick: () => run(h, set, toast) }, '시작하기')),
    h('section', {}, h('h2', {}, '알아두세요'), h('ul', {},
      h('li', {}, '어지럽거나 손끝이 저리면 멈추고 평소처럼 쉬세요. 가슴이 아프거나 숨이 차면 진료를 받으세요.'),
      h('li', {}, '하는 동안 화면이 검게 어두워지고 켜져 있어요. 화면을 끄거나 다른 앱으로 가면 잠시 멈춰요.'),
      h('li', {}, '운전할 때는 쓰지 마세요.')),
      h('a', { href: '#note/k-slow-breathing' }, '느린 호흡, 연구에서는?')));
}

function run(h, set, toast) {
  stop();
  const pace = PACES[set.pace], total = breathTotal(set.min, pace);
  const vib = canVibrate && set.vib;
  const say = h('p', { class: 'say' }, '준비'), num = h('span', {}, String(READY)), disc = h('i'), rest = h('p');
  const btn = h('button', { type: 'button', onclick: () => stop() }, '그만하기');
  const box = h('dialog', { class: 'breathe', 'aria-label': '호흡 타이머', onclose: () => stop() }, say, h('div', { class: 'orb' }, disc, num), rest, btn);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const metas = [...document.querySelectorAll('meta[name=theme-color]')].map(m => [m, m.content]);
  let sec = -READY, last = performance.now(), step = -1, raf = 0, lock = null, live = true, done = false;

  const hold = async () => {
    try {
      const l = await navigator.wakeLock.request('screen');
      if (live && !done) lock = l; else l.release();
    } catch { /* 화면이 꺼질 수 있지만 타이머는 쓸 수 있다 */ }
  };
  const size = v => { disc.style.transform = `scale(${calm ? 0.7 : 0.35 + 0.65 * v})`; };
  function finish() {
    done = true;
    lock?.release(); lock = null; // 휴대폰이 저절로 꺼지도록 둔다
    say.textContent = '끝났어요'; num.textContent = ''; rest.textContent = '편안히 쉬세요'; btn.textContent = '닫기';
    size(0);
  }
  function tick(now) {
    if (!live || done) return;
    sec += (now - last) / 1000; last = now;
    if (sec >= total) return finish();
    if (sec < 0) num.textContent = Math.ceil(-sec);
    else {
      const b = breathAt(sec, pace);
      if (b.step !== step) { step = b.step; say.textContent = b.inhale ? '들이쉬세요' : '내쉬세요'; if (vib) buzz(b.inhale ? 120 : [70, 120, 70]); }
      num.textContent = b.left; size(b.size);
      const r = Math.ceil(total - sec);
      rest.textContent = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')} 남음`;
    }
    raf = requestAnimationFrame(tick);
  }
  // 보이지 않는 동안은 멈췄다가 돌아오면 이어 간다
  const vis = () => {
    cancelAnimationFrame(raf);
    if (document.hidden) { buzz(0); return; }
    if (done) return;
    last = performance.now(); hold(); raf = requestAnimationFrame(tick);
  };
  stop = () => {
    if (!live) return;
    live = false; stop = () => {};
    cancelAnimationFrame(raf); buzz(0); lock?.release();
    document.removeEventListener('visibilitychange', vis);
    metas.forEach(([m, c]) => { m.content = c; });
    if (box.open) box.close();
    box.remove();
    document.getElementById('breathe-go')?.focus();
  };
  metas.forEach(([m]) => { m.content = '#000000'; });
  size(0);
  document.body.append(box);
  box.showModal();
  document.addEventListener('visibilitychange', vis);
  hold();
  raf = requestAnimationFrame(t => { last = t; tick(t); });
  if (!('wakeLock' in navigator)) toast('화면이 저절로 꺼질 수 있어요. 휴대폰 설정에서 화면 켜짐 시간을 늘려 주세요.', 5000);
}
