import { EYES, frameOf, adapter, drag } from './geometry.js';
import { simulate, guide } from './render.js';
import { frameTo } from './crop.js';
import { photoNet } from './net.js';
import { Mirror } from './mirror.js';
import { openCamera, listCameras, upright } from './camera.js';
import { read, hush, localVoice } from './speech.js';
import { inspectLiner } from './inspect.js';
import { say, lang, switchLanguage } from './strings.js';
import * as storage from './storage.js';

const $ = i => document.getElementById(i), all = s => [...document.querySelectorAll(s)];
document.documentElement.lang = lang;
all('[data-t]').forEach(x => x.textContent = say(x.dataset.t)); all('[data-l]').forEach(x => x.ariaLabel = say(x.dataset.l)); all('[data-lang]').forEach(b => b.onclick = switchLanguage);

const recipe = await (await fetch('./recipes/purple.json')).json(), STEPS = recipe.steps.map(s => Object.assign(s, s.text[lang]));
const blank = () => ({ right: [], left: [] });
let moves = { ...blank(), ...storage.readShape() };
// done: how many steps are already real in the photo; the simulation only adds the later ones.
let st = { screen: 'home', step: 0, eye: 'left', done: 0, closest: 0, ...storage.readState() };
let photo = null, P = null, temples = {}, view = 'guide', whole = false;
const warnStorage = () => ask(say('noSave'), [[say('ok'), () => {}]]);
const remember = x => { Object.assign(st, x); try { storage.saveState(st); } catch { warnStorage(); } };
const wait = x => { $('wait').textContent = x; $('wait').hidden = !x; };
const ctx = i => $(i).getContext('2d', { willReadFrequently: true });

// Voice: 'full' reads everything, 'steps' only the instructions, 'mute' nothing. Older versions saved true or false.
const VOICES = ['full', 'steps', 'mute']; if (!VOICES.includes(st.voice)) st.voice = st.voice === false ? 'mute' : 'full';
const instruct = (...things) => { if (st.voice !== 'mute') read(things); }, speak = (...things) => { if (st.voice === 'full') read(things); };
function ask(text, answers) {
  speak(text);
  $('question').textContent = text;
  $('answers').replaceChildren(...answers.map(([name, act], k) => Object.assign(document.createElement('button'), { textContent: name, className: k ? '' : 'main', onclick: () => { $('ask').close(); hush(); act(); } })));
  if (!$('ask').open) $('ask').showModal();
}

// ---------- photo
const widthOf = (P, o) => Math.hypot(P[o.e][0] - P[o.i][0], P[o.e][1] - P[o.i][1]);
function problem(bm, P, matrix) {
  const m = matrix.data, g = 180 / Math.PI, eyes = Object.keys(EYES).map(n => frameOf(P, n));
  const c = new OffscreenCanvas(32, 32).getContext('2d'), a = P[EYES.right.e], b = P[EYES.left.e], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  c.drawImage(bm, Math.min(a[0], b[0]), (a[1] + b[1]) / 2 - d * .3, d, d, 0, 0, 32, 32);
  const px = c.getImageData(0, 0, 32, 32).data; let light = 0; for (let k = 0; k < px.length; k += 4) light += (.3 * px[k] + .59 * px[k + 1] + .11 * px[k + 2]) / 1024;
  const w = Math.min(...eyes.map(t => t.w)); // the face must fill the picture, otherwise the enlarged eye is blurred
  if (w < 120 || w < .1 * Math.min(bm.width, bm.height)) return say('far');
  if (Math.abs(Math.atan2(-m[2], Math.hypot(m[0], m[1])) * g) > 12) return say('sideways');
  if (Math.abs(Math.atan2(m[6], m[10]) * g) > 15) return say('tilted');
  if (light < 60) return say('darkRoom');
  if (Math.min(...eyes.map(t => t.up[4][1] - t.low[4][1])) < .15) return say('eyeShut');
  return '';
}
async function readFace(file) {
  const bm = await createImageBitmap(file), r = (await photoNet()).detect(bm), L = r.faceLandmarks[0];
  if (!L) return { bm, trouble: say('noFace') };
  const P = L.map(p => [p.x * bm.width, p.y * bm.height]);
  return { file, bm, P, trouble: problem(bm, P, r.facialTransformationMatrixes[0]) };
}
function use({ bm, P: points }) { photo?.close(); photo = bm; P = points; temples = Object.fromEntries(Object.keys(EYES).map(n => [n, frameOf(P, n).temple])); }
async function accept(face) { use(face); try { await storage.savePhoto(face.file); } catch { warnStorage(); } }

let purpose, origin;
const COMPUTER = matchMedia('(hover: hover) and (pointer: fine)').matches; // phones take better photos with their own app, computers have none
function take(why, from = 'phone') { purpose = why; origin = from; mirror.stop(); if (from === 'phone' && COMPUTER) shoot(); else $(from).click(); }
let session = null, round = 0; const feed = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
$('turn').onclick = $('turnLive').onclick = () => remember({ turn: ((st.turn ?? 0) + 90) % 360 });
async function shoot() {
  $('shoot').open || $('shoot').showModal(); const mine = ++round; session?.getTracks().forEach(t => t.stop()); session = null; $('now').disabled = true;
  try {
    const f = await openCamera(st.camera); if (mine !== round) return f.getTracks().forEach(t => t.stop());
    session = f; feed.srcObject = f; await feed.play(); $('now').disabled = false;
    const c = $('preview').getContext('2d'), draw = () => { if (mine !== round) return; upright(feed, st.turn ?? 0, c, 1080 / Math.max(feed.videoWidth, feed.videoHeight)); requestAnimationFrame(draw); }; draw();
    const used = f.getVideoTracks()[0].getSettings().deviceId; $('camera').replaceChildren(...(await listCameras()).map(d => new Option(d.label || say('camera'), d.deviceId, false, d.deviceId === used)));
    $('countdown').textContent = say('pose');
  } catch (e) { if (mine === round) $('countdown').textContent = say(FAULTS[e.name] ?? 'cameraFails'); }
}
$('camera').onchange = () => { remember({ camera: $('camera').value }); shoot(); };
$('shoot').addEventListener('close', () => { round++; session?.getTracks().forEach(t => t.stop()); session = null; });
$('shoot').addEventListener('cancel', () => restart()); $('leave').onclick = () => { $('shoot').close(); restart(); };
$('now').onclick = async () => {
  const mine = round; $('now').disabled = true;
  for (let k = 3; k; k--) { $('countdown').textContent = `${k}…`; speak(`${k}`); await new Promise(r => setTimeout(r, 1000)); if (mine !== round) return; }
  const c = upright(feed, st.turn ?? 0, new OffscreenCanvas(1, 1).getContext('2d'));
  const file = await c.convertToBlob({ type: 'image/jpeg', quality: .95 }); $('shoot').close(); arrived(file);
};
const THEN = {
  home: async f => { await accept(f); remember({ step: 0, done: 0 }); show('adapt'); },
  base: async f => { await accept(f); remember({ step: 0, done: 0 }); show('guided'); },
  step: async f => { await accept(f); remember({ done: st.step + 1 }); forward(); },
  before: async f => { await accept(f); remember({ done: st.step }); showStep(); ask(say('beforeDone'), [[say('ok'), restart]]); },
  check: f => inspect(f),
};
async function arrived(file) {
  wait(say('checking')); let face;
  try { face = await readFace(file); } catch { face = { trouble: say('badFile') }; }
  wait('');
  if (!face.trouble) return THEN[purpose](face);
  const retry = [say(origin === 'phone' ? 'retake' : 'chooseOther'), () => take(purpose, origin)];
  ask(face.trouble, [retry, ...(face.P ? [[say('useAnyway'), () => THEN[purpose](face)]] : []), [say('cancel'), restart]]);
}
for (const i of ['phone', 'gallery']) { $(i).onchange = () => { const f = $(i).files[0]; $(i).value = ''; if (f) arrived(f); else restart(); }; $(i).addEventListener('cancel', () => restart()); }
all('[data-take]').forEach(b => b.onclick = () => take(b.dataset.take));
all('[data-choose]').forEach(b => b.onclick = () => take(b.dataset.choose, 'gallery'));

// ---------- still picture
function region(P, side, over = 1.02, below = .5) {
  if (side === 'both') {
    const a = P[33], b = P[263], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    return { cx: (a[0] + b[0]) / 2, top: (a[1] + b[1]) / 2 - d * .5, width: d * 1.72, height: d * .95 };
  }
  const o = EYES[side], w = widthOf(P, o), dir = Math.sign(P[o.e][0] - P[o.i][0]);
  return { cx: P[o.i][0] + dir * w * .76, top: (P[o.e][1] + P[o.i][1]) / 2 - over * w, width: w * 2.65, height: (over + below) * w };
}
function paint(c, side, what, W, over, below) {
  const names = side === 'both' ? ['right', 'left'] : [side], q = P.map(frameTo(c, photo, region(P, side, over, below), W)), frames = names.map(n => frameOf(q, n));
  frames.forEach((t, k) => {
    const ad = adapter(recipe, t, moves[names[k]]);
    if (what === 'result') simulate(c, recipe, STEPS.slice(Math.min(st.done, st.step), st.step + 1), t, ad);
    if (what === 'guide') guide(c, STEPS[st.step], t, ad);
  });
  return frames[0];
}

// ---------- adapting the shape
let side = 'both', shown = 'result', t, held = null;
const ad = () => adapter(recipe, t, moves[side]), handles = () => side === 'both' || shown !== 'guide' ? [] : STEPS[st.step].handles;
function drawBoard() {
  const c = ctx('board'); t = paint(c, side, shown, 1080); const s = t.w / 300;
  for (const h of handles()) for (const [col, l] of [['#111', 9], ['#5fd0ff', 5]]) { c.beginPath(); c.arc(...t.px(ad()(h)), 24 * s, 0, 7); c.strokeStyle = col; c.lineWidth = l * s; c.stroke(); }
}
function showAdapt() {
  $('name').textContent = `${st.step + 1}. ${STEPS[st.step].title}`;
  all('[data-view]').forEach(b => b.ariaPressed = b.dataset.view === shown); all('[data-side]').forEach(b => b.ariaPressed = b.dataset.side === side);
  [...$('steps').children].forEach((b, k) => b.ariaPressed = k === st.step);
  $('help').textContent = say(shown !== 'guide' || side === 'both' ? 'pickEye' : handles().length ? 'dragDots' : 'followsOthers');
  drawBoard();
}
STEPS.forEach((p, k) => $('steps').append(Object.assign(document.createElement('button'), { textContent: k + 1, ariaLabel: say('stepN', { n: k + 1, title: p.title }), onclick: () => { st.step = k; showAdapt(); } })));
all('[data-view]').forEach(b => b.onclick = () => { shown = b.dataset.view; showAdapt(); });
all('[data-side]').forEach(b => b.onclick = () => { side = b.dataset.side; showAdapt(); });
const saveShape = () => { try { storage.saveShape(moves); } catch { warnStorage(); } };
$('original').onclick = () => { if ($('equal').checked || side === 'both') moves = blank(); else moves[side] = []; saveShape(); showAdapt(); };
let returnTo = null; // step to go back to when the shape is adjusted halfway
$('fine').onclick = () => { if (returnTo === null) return show('base'); remember({ step: returnTo }); returnTo = null; show('guided'); };
const B = $('board'), scale = () => B.width / B.getBoundingClientRect().width, pointOf = e => { const r = B.getBoundingClientRect(); return [(e.clientX - r.left) * scale(), (e.clientY - r.top) * scale()]; };
const nearest = q => handles().map(h => { const a = t.px(ad()(h)); return { h, a, d: Math.hypot(a[0] - q[0], a[1] - q[1]) }; }).sort((a, b) => a.d - b.d).find(m => m.d < 34 * scale());
B.addEventListener('pointerdown', e => { const q = pointOf(e), m = nearest(q); if (m) { held = { h: m.h, off: [m.a[0] - q[0], m.a[1] - q[1]] }; B.setPointerCapture(e.pointerId); e.preventDefault(); } });
B.addEventListener('touchstart', e => { if (nearest(pointOf(e.changedTouches[0]))) e.preventDefault(); }, { passive: false }); // the page scrolls, except while a handle is held
B.addEventListener('pointermove', e => {
  if (!held) return; const q = pointOf(e); moves[side] = drag(moves[side], held.h, ad()(held.h), ad().allowed(held.h, t.units([q[0] + held.off[0], q[1] + held.off[1]])));
  if ($('equal').checked) moves[side === 'right' ? 'left' : 'right'] = moves[side].map(s => ({ ...s })); drawBoard();
});
for (const n of ['pointerup', 'pointercancel']) B.addEventListener(n, () => { if (held) { held = null; saveShape(); } });

// ---------- guided steps
const mirror = new Mirror($('mirror'), () => ({ eye: st.eye, step: STEPS[st.step], ad: t => adapter(recipe, t, moves[st.eye]), temple: temples[st.eye], whole, turn: st.turn ?? 0 }),
  key => { if (key === null) return; const x = key && say(key); if ($('state').textContent !== x) $('state').textContent = x; });
const FAULTS = { NotAllowedError: 'blocked', NotReadableError: 'busy', NotFoundError: 'noCamera' };
async function restart() {
  if (st.screen !== 'guided' || document.hidden) return;
  $('restart').hidden = true;
  try { await mirror.start(st.camera); } catch (e) { if (e.name === 'AbortError') return; $('state').textContent = say(FAULTS[e.name] ?? 'mirrorFails'); $('restart').hidden = false; }
}
function turnOff() { mirror.stop(); if (mirror.closest > st.closest) remember({ closest: mirror.closest }); }
$('restart').onclick = restart;
$('change').onclick = async () => ask(say('whichCamera'), (await listCameras()).map(d => [d.label || say('camera'), () => { remember({ camera: d.deviceId }); restart(); }]).concat([[say('cancel'), () => {}]]));
document.addEventListener('visibilitychange', () => document.hidden ? (turnOff(), hush()) : $('shoot').open || $('report').open || restart());

// What is read aloud is the text under the picture: tool, moves, when to stop, typical mistake.
const sentences = () => [$('heading'), ...$('text').querySelectorAll(':scope > p:not(#stats), li')], readStep = () => instruct(...sentences());
const showVoice = () => all('[data-voice]').forEach(b => b.textContent = say(`voice_${st.voice}`));
$('again').onclick = () => { if (!localVoice()) return ask(say('noVoice'), [[say('ok'), () => {}]]); read(sentences()); };
all('[data-voice]').forEach(b => b.onclick = () => { remember({ voice: VOICES[(VOICES.indexOf(st.voice) + 1) % 3] }); showVoice(); hush(); readScreen(); }); showVoice();
const readScreen = () => st.screen === 'guided' ? readStep() : ['home', 'base', 'end'].includes(st.screen) && instruct(...$(st.screen).querySelectorAll('h1, li, p:not(.quiet)'));
$('text').addEventListener('click', e => { const x = e.target.closest('li, #text > p:not(#stats)'); if (x) read([x]); }); // tap a sentence to hear it again

const hasBefore = () => st.done === st.step;
function showStep() {
  const p = STEPS[st.step];
  $('heading').textContent = say('stepOf', { n: st.step + 1, total: STEPS.length, title: p.title, eye: say(st.eye) });
  $('with').textContent = `${p.tool}. ${p.product}.`; $('how').replaceChildren(...p.how.map(x => Object.assign(document.createElement('li'), { textContent: x })));
  $('stop').textContent = p.stop; $('mistake').textContent = p.mistake; $('text').scrollTop = 0;
  $('toggle').textContent = $('toggleFull').textContent = say(view === 'guide' ? 'result' : 'guide'); $('whole').ariaPressed = whole;
  $('check').hidden = p.id !== 'liner'; $('check').textContent = say(hasBefore() ? 'check' : 'before');
  paint(ctx('zoom'), st.eye, view, 900, .95, .45); if ($('full').open) showFull();
}
setInterval(() => { const v = mirror.video; $('stats').textContent = mirror.stream && v.videoWidth ? say('stats', { w: v.videoWidth, h: v.videoHeight, turn: st.turn ? say('turned', { n: st.turn }) : '', fps: Math.round(mirror.fps) }) : ''; }, 2000);
function showFull() {
  const t = paint(ctx('giant'), st.eye, view, 1440), p = STEPS[st.step], ad = adapter(recipe, t, moves[st.eye]);
  const x = [...p.shapes.flatMap(f => f.points), ...(p.line ?? [])].map(q => t.px(ad(q))[0]), r = $('scroll'); // opens centred on the step
  r.scrollLeft = (Math.min(...x) + Math.max(...x)) / 2 / 1440 * $('giant').clientWidth - r.clientWidth / 2;
}
$('toggle').onclick = $('toggleFull').onclick = () => { view = view === 'guide' ? 'result' : 'guide'; showStep(); };
$('enlarge').onclick = () => { $('full').showModal(); showFull(); }; $('close').onclick = () => $('full').close();
$('fill').hidden = !document.fullscreenEnabled; // iPhones do not offer it
$('fill').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
document.addEventListener('fullscreenchange', () => { $('fill').textContent = say(document.fullscreenElement ? 'unfill' : 'fill'); });
$('whole').onclick = () => { whole = !whole; $('whole').ariaPressed = whole; };
$('other').onclick = () => { remember({ eye: st.eye === 'right' ? 'left' : 'right' }); showStep(); speak(say('eyeNow', { eye: say(st.eye === 'right' ? 'Right' : 'Left') })); };
$('back').onclick = () => { if (!st.step) return show('base'); remember({ step: st.step - 1 }); showStep(); readStep(); };
function forward() { if (st.step === STEPS.length - 1) return show('end'); remember({ step: st.step + 1 }); show('guided'); }
$('done').onclick = () => ask(say('finished'), [[say('takeAndGo'), () => take('step')], [say('goWithout'), forward], [say('notYet'), () => {}]]);
$('shape').onclick = () => { returnTo = st.step; side = st.eye; shown = 'guide'; show('adapt'); };
$('skip').onclick = () => { remember({ step: 0, done: 0 }); show('guided'); }; $('review').onclick = () => show('guided');
$('erase').onclick = () => ask(say('confirmErase'), [[say('cancel'), () => {}], [say('erase'), async () => { turnOff(); try { await storage.eraseAll(); } catch { return ask(say('eraseFailed'), [[say('ok'), restart]]); } location.reload(); }]]);
$('new').onclick = () => { returnTo = null; show('home'); };

// ---------- liner check: the photo in use is the one before the liner, the new one shows it applied
let checked = null;
$('check').onclick = () => hasBefore() ? take('check') : ask(say('beforeAsk'), [[say('take'), () => take('before')], [say('cancel'), () => {}]]);
async function inspect(face) {
  wait(say('comparing')); await new Promise(r => setTimeout(r, 50)); let out; // lets the message show before the work starts
  try { out = inspectLiner(recipe, STEPS[st.step], photo, P, face.bm, face.P, moves); } catch (e) { console.error(e); out = { unsure: 'failed', fixes: [] }; }
  wait(''); checked?.bm.close(); checked = face;
  const eyes = [...new Set(out.fixes.map(f => f.eye))], c = ctx('marks'), q = frameTo(c, face.bm, region(face.P, eyes.length === 1 ? eyes[0] : 'both'), 1440), s = 1440 / 1100;
  out.fixes.forEach((f, k) => {
    const [x, y] = q(f.px);
    for (const [col, l] of [['#111', 12], ['#ffe14d', 7]]) { c.beginPath(); c.arc(x, y, 46 * s, 0, 7); c.strokeStyle = col; c.lineWidth = l * s; c.stroke(); }
    c.beginPath(); c.arc(x + 46 * s, y - 46 * s, 22 * s, 0, 7); c.fillStyle = '#ffe14d'; c.fill(); c.fillStyle = '#111'; c.font = `700 ${30 * s}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k + 1, x + 46 * s, y - 45 * s);
  });
  const lines = out.fixes.length ? out.fixes.map(f => say(f.kind, { eye: say(lang === 'en' ? { left: 'Left', right: 'Right' }[f.eye] : f.eye) })) : [say(out.unsure ?? 'good')];
  $('fixes').className = out.fixes.length ? '' : 'plain'; $('fixes').replaceChildren(...lines.map(x => Object.assign(document.createElement('li'), { textContent: x })));
  $('goOn').hidden = !!out.unsure; $('report').showModal(); instruct(...$('fixes').children);
}
const closeReport = () => { hush(); $('report').close(); };
$('keep').onclick = () => { closeReport(); restart(); }; $('report').addEventListener('cancel', () => { hush(); restart(); });
$('recheck').onclick = () => { closeReport(); take('check', origin); };
$('goOn').onclick = () => { closeReport(); const f = checked; checked = null; THEN.step(f); };

function show(name) {
  if (name !== 'guided') turnOff(); hush();
  // Halfway adjustments use a temporary step: after closing the page you resume from the path, not from there.
  if (!(name === 'adapt' && returnTo !== null)) remember({ screen: name }); else st.screen = name;
  all('main').forEach(m => m.hidden = m.id !== name); scrollTo(0, 0);
  if (name === 'adapt') showAdapt();
  if (name === 'guided') { showStep(); if (!mirror.stream) restart(); }
  readScreen();
  if (name === 'end') paint(ctx('final'), 'both', 'photo', 1080);
}

// ---------- resuming
if (st.screen !== 'home') {
  wait(say('resuming'));
  try { const f = await readFace(await storage.readPhoto()); if (!f.P) throw 0; use(f); } catch { st.screen = 'home'; }
  wait('');
}
show(st.screen);
