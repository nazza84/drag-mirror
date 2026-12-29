import { EYES, frameOf, adapter, drag } from './geometry.js';
import { simulate, guide } from './render.js';
import { frameTo } from './crop.js';
import { photoNet } from './net.js';
import { Mirror } from './mirror.js';
import { openCamera, listCameras, upright } from './camera.js';
import { read, hush, localVoice } from './speech.js';
import { after, mark, play } from './moves.js';
import { Fitting } from './fitting.js';
import { TryOn, loadLook, skinOf } from './tryon.js';
import { Drawn, faceGuide, fullLook, onFace, squareOf } from './face.js';
import { inspectLiner } from './inspect.js';
import { say, lang, switchLanguage } from './strings.js';
import * as storage from './storage.js';

const $ = i => document.getElementById(i), all = s => [...document.querySelectorAll(s)];
document.documentElement.lang = lang;
all('[data-t]').forEach(x => x.textContent = say(x.dataset.t)); all('[data-l]').forEach(x => x.ariaLabel = say(x.dataset.l)); all('[data-lang]').forEach(b => b.onclick = switchLanguage);

const LOOKS = ['copper', 'navy', 'sage', 'purple', 'rose'], blank = () => ({ right: [], left: [] });
let recipe, STEPS, moves, pigment, drawn; // recipe: the eyes; STEPS: the whole face
const json = async f => (await fetch(f)).json(), face = await json('./recipes/face.json'), asDrawn = () => new Drawn(pigment, pigment.picture.width / pigment.picture.height);
// done: how many steps are already real in the photo; the simulation only adds the later ones.
let st = { look: 'purple', base: true, screen: 'looks', step: 0, part: 0, begun: false, eye: 'left', done: 0, closest: 0, ...storage.readState() };
if (!LOOKS.includes(st.look)) st.look = 'purple';
if (!st.full) Object.assign(st, { full: true, screen: 'looks', begun: false, step: 0, part: 0, done: 0 }); // saved when the steps were only those for the eyes
async function openLook(id) {
  const [r, look] = await Promise.all([json(`./recipes/${id}.json`), loadLook(id).catch(() => null)]); recipe = r; pigment = look; drawn = look && asDrawn(); STEPS = fullLook(r, face, lang); moves = { ...blank(), ...storage.readShape(id) };
  $('steps').replaceChildren(...STEPS.map((p, k) => Object.assign(document.createElement('button'), { textContent: k + 1, ariaLabel: say('stepN', { n: k + 1, title: p.title }), onclick: () => { st.step = k; showAdapt(); } })));
}
await openLook(st.look);
let photo = null, P = null, temples = {}, view = 'guide', whole = false, still = false; // still: the picture of the result instead of the live mirror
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
function use({ bm, P: points }) { photo?.close(); ready.clear(); photo = bm; P = points; temples = Object.fromEntries(Object.keys(EYES).map(n => [n, frameOf(P, n).temple])); }
async function accept(face) { use(face); try { await storage.savePhoto(face.file); } catch { warnStorage(); } }

let purpose, origin;
const COMPUTER = matchMedia('(hover: hover) and (pointer: fine)').matches;
function take(why, from = 'phone') { purpose = why; origin = from; closeClip(); mirror.stop(); if (from === 'phone') shoot(); else $(from).click(); }
// A page cannot make the phone's own camera app open on the front camera, so photos are taken here; the app, which shows skin better, stays one tap away.
$('ownApp').hidden = COMPUTER; $('ownApp').onclick = () => { round++; session?.getTracks().forEach(t => t.stop()); $('shoot').close(); $('phone').click(); };
let session = null, round = 0; const feed = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
$('turn').onclick = $('turnLive').onclick = $('turnTry').onclick = () => { remember({ turn: ((st.turn ?? 0) + 90) % 360 }); $('path').close(); };
async function shoot() {
  $('shoot').open || $('shoot').showModal(); const mine = ++round; session?.getTracks().forEach(t => t.stop()); session = null; $('now').disabled = true;
  try {
    const f = await openCamera(st.camera, true); if (mine !== round) return f.getTracks().forEach(t => t.stop());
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
  home: async f => { await accept(f); returnTo = null; remember({ step: STEPS.length - 1, part: 0, done: 0, begun: false, based: false }); show('adapt'); }, // the finished look first
  base: async f => { await accept(f); remember({ step: 0, part: 0, done: 0, based: true }); show('guided'); },
  step: async f => { await accept(f); remember({ done: st.step + 1 }); goTo(st.step + 1); },
  before: async f => { await accept(f); remember({ done: st.step }); showPart(); ask(say('beforeDone'), [[say('ok'), restart]]); },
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
let booth; // the make-up outside the eyes, on a still picture
function dress(c, q, parts) {
  try {
    if (!booth || booth.g.isContextLost()) booth = new TryOn; booth.wear(pigment, parts); booth.skin = null;
    c.drawImage(booth.draw(q, c.canvas.width, c.canvas.height, skinOf(photo, P), parts.includes('base')), 0, 0);
  } catch (e) { console.error(e); } // without WebGL the eyes and the guide still work
}
/** Draws the photo with the given steps on it. where: 'right', 'left' or 'both' eyes, or 'face', 'nose', 'mouth', 'brow'. */
function compose(c, where, W, steps, over, below) {
  const eyesOnly = where === 'both' || EYES[where], q = P.map(frameTo(c, photo, eyesOnly ? region(P, where, over, below) : squareOf(P, where, st.eye), W));
  const names = EYES[where] ? [where] : ['right', 'left'], frames = names.map(n => frameOf(q, n)), parts = new Set(steps.flatMap(s => s.shapes).map(f => f.part).filter(Boolean));
  let eyes = steps.filter(s => s.lashes || s.shapes.some(f => !f.part)); if (where === 'mouth') eyes = [];
  if (where === 'face' && eyes.some(s => s.lashes)) { parts.add('eyes'); eyes = []; } // small in the picture: the ready-made pigment is enough, and quick
  if (steps.length && st.base && !st.based && !st.done) parts.add('base'); // the photo is still bare, but by now the base is on
  if (parts.has('base') || parts.has('brows')) parts.add('cover');
  if (pigment && parts.size) dress(c, q, [...parts]);
  if (eyes.length) { frames.forEach((t, k) => simulate(c, recipe, eyes, t, adapter(recipe, t, moves[names[k]]))); if (pigment && parts.has('brows')) dress(c, q, ['brows']); } // eyeshadow never covers the brow
  return { q: pigment ? asDrawn().of(q) : q, frames }; // guide and gestures go where the look is drawn, not on the natural features
}
const soFar = () => STEPS.slice(Math.min(st.done, st.step), st.step);
function paint(c, where, what, W, over, below) {
  const p = STEPS[st.step], { q, frames } = compose(c, where, W, what === 'result' ? [...soFar(), p] : [], over, below);
  if (what === 'guide') { if (p.zone) faceGuide(c, p, q, W / 900, st.eye); else frames.forEach((t, k) => guide(c, p, t, adapter(recipe, t, moves[EYES[where] ? where : ['right', 'left'][k]]))); }
  return frames[0];
}

// ---------- choosing a look, and trying it on live
const nameOf = id => say(`look_${id}`);
$('looks').querySelector('.cards').append(...LOOKS.map(id => {
  const card = document.createElement('li'), pair = Object.assign(document.createElement('div'), { className: 'pair' }), name = Object.assign(document.createElement('h2'), { textContent: nameOf(id) }), row = Object.assign(document.createElement('div'), { className: 'row' });
  row.append(Object.assign(document.createElement('button'), { textContent: say('tryIt'), ariaLabel: `${say('tryIt')}: ${nameOf(id)}`, onclick: () => { trying = id; show('fitting'); } }), Object.assign(document.createElement('button'), { className: 'main', textContent: say('choosesIt'), ariaLabel: `${say('choosesIt')}: ${nameOf(id)}`, onclick: () => choose(id) }));
  pair.append(...['photo', 'chart'].map(k => Object.assign(new Image, { src: `./looks/${id}-${k}.webp`, alt: say(k), loading: 'lazy' }))); card.append(pair, name, row); return card;
}));
async function choose(id) {
  if (st.begun && id === st.look) return show('guided');
  if (st.begun) return ask(say('changeLook'), [[say('cancel'), () => {}], [say('startOver'), () => begin(id)]]);
  begin(id);
}
async function begin(id) {
  try { await openLook(id); } catch { return ask(say('noTry'), [[say('ok'), () => {}]]); }
  ready.clear(); returnTo = null; remember({ look: id, step: 0, part: 0, done: 0, begun: false }); show('home');
}
let trying = st.look, tryRun = 0;
const fit = new Fitting($('worn'), () => ({ turn: st.turn ?? 0, base: st.base }), key => { const x = key ? say(key) : ''; if ($('tryState').textContent !== x) $('tryState').textContent = x; });
$('names').append(...LOOKS.map(id => Object.assign(document.createElement('button'), { textContent: nameOf(id), onclick: () => { trying = id; wear(); } })));
async function wear() {
  [...$('names').children].forEach((b, k) => b.ariaPressed = LOOKS[k] === trying); const mine = ++tryRun, id = trying;
  try {
    if (!fit.tryon || fit.tryon.g.isContextLost()) { fit.stop(); fit.stream = null; fit.tryon = new TryOn; } // phones drop the 3D context of a page left in the background
    const look = await loadLook(id); if (mine !== tryRun || st.screen !== 'fitting' || document.hidden) return; fit.tryon.wear(look);
    if (!fit.stream) { $('restartTry').hidden = true; await fit.start(st.camera); }
  } catch (e) { if (e.name === 'AbortError' || mine !== tryRun) return; $('tryState').textContent = say(FAULTS[e.name] ?? 'noTry'); $('restartTry').hidden = false; }
}
$('restartTry').onclick = wear; $('covered').checked = st.base; $('covered').onchange = () => remember({ base: $('covered').checked });
$('cameraTry').onclick = async () => ask(say('whichCamera'), (await listCameras()).map(d => [d.label || say('camera'), () => { remember({ camera: d.deviceId }); fit.stop(); wear(); }]).concat([[say('cancel'), () => {}]]));
$('pick').onclick = () => choose(trying); $('others').onclick = $('toLooks').onclick = () => show('looks');

// ---------- adapting the shape
let side = 'both', shown = 'result', t, held = null;
const ad = () => adapter(recipe, t, moves[side]), handles = () => side === 'both' || shown !== 'guide' ? [] : STEPS[st.step].handles;
function drawBoard() {
  const c = ctx('board'); t = paint(c, STEPS[st.step].zone ? 'face' : side, shown, 1080); const s = t.w / 300;
  for (const h of handles()) for (const [col, l] of [['#111', 9], ['#5fd0ff', 5]]) { c.beginPath(); c.arc(...t.px(ad()(h)), 24 * s, 0, 7); c.strokeStyle = col; c.lineWidth = l * s; c.stroke(); }
}
function showAdapt() {
  $('name').textContent = `${st.step + 1}. ${STEPS[st.step].title}`; $('sides').hidden = $('together').hidden = $('original').hidden = !!STEPS[st.step].zone; // only the eye shapes can be moved by hand
  all('[data-view]').forEach(b => b.ariaPressed = b.dataset.view === shown); all('[data-side]').forEach(b => b.ariaPressed = b.dataset.side === side);
  [...$('steps').children].forEach((b, k) => b.ariaPressed = k === st.step);
  $('help').textContent = say(STEPS[st.step].zone ? 'followsFace' : shown !== 'guide' || side === 'both' ? 'pickEye' : handles().length ? 'dragDots' : 'followsOthers');
  drawBoard();
}
all('[data-view]').forEach(b => b.onclick = () => { shown = b.dataset.view; showAdapt(); });
all('[data-side]').forEach(b => b.onclick = () => { side = b.dataset.side; showAdapt(); });
const saveShape = () => { try { storage.saveShape(st.look, moves); } catch { warnStorage(); } };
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
const mirror = new Mirror($('mirror'), () => ({ drawn, eye: st.eye, step: STEPS[st.step], ad: t => adapter(recipe, t, moves[st.eye]), temple: temples[st.eye], whole, turn: st.turn ?? 0 }),
  key => { if (key === null) return; const x = key && say(key); if ($('state').textContent !== x) $('state').textContent = x; });
const FAULTS = { NotAllowedError: 'blocked', NotReadableError: 'busy', NotFoundError: 'noCamera' };
async function restart() {
  if (st.screen !== 'guided' || document.hidden) return;
  $('restart').hidden = true;
  try { await mirror.start(st.camera); } catch (e) { if (e.name === 'AbortError') return; $('state').textContent = say(FAULTS[e.name] ?? 'mirrorFails'); $('restart').hidden = false; }
}
function turnOff() { mirror.stop(); if (mirror.closest > st.closest) remember({ closest: mirror.closest }); }
$('restart').onclick = restart;
$('change').onclick = async () => { $('path').close(); ask(say('whichCamera'), (await listCameras()).map(d => [d.label || say('camera'), () => { remember({ camera: d.deviceId }); restart(); }]).concat([[say('cancel'), () => {}]])); };
document.addEventListener('visibilitychange', () => document.hidden ? (turnOff(), fit.stop(), hush(), closeClip()) : st.screen === 'fitting' ? wear() : $('shoot').open || $('report').open || restart());

// Each step is a list of sentences shown one at a time: tool and product, the moves, when to stop, the typical mistake.
const partsOf = p => [[say('prepare'), `${p.tool}. ${p.product}.`], ...p.how.map((x, k) => [say('moveOf', { n: k + 1, total: p.how.length }), x]), [say('stopAt'), p.stop], [say('careful'), p.mistake]];
const readPart = () => instruct(...(st.part ? [] : [$('heading')]), $('label'), $('sentence'));
const showVoice = () => all('[data-voice]').forEach(b => b.textContent = say(`voice_${st.voice}`));
$('again').onclick = () => { const seen = clip(); if (localVoice()) read([$('sentence')]); else if (!seen) ask(say('noVoice'), [[say('ok'), () => {}]]); };
all('[data-voice]').forEach(b => b.onclick = () => { remember({ voice: VOICES[(VOICES.indexOf(st.voice) + 1) % 3] }); showVoice(); hush(); readScreen(); }); showVoice();
const readScreen = () => st.screen === 'guided' ? readPart() : ['looks', 'home', 'base', 'end'].includes(st.screen) && instruct(...$(st.screen).querySelectorAll('h1, li:not(:has(h2)), li h2, p:not(.quiet)'));

const hasBefore = () => st.done === st.step;
function showPart() {
  const p = STEPS[st.step], parts = partsOf(p); st.part = Math.max(0, Math.min(st.part, parts.length - 1)); const final = st.part === parts.length - 1;
  $('heading').textContent = p.title; const sided = !p.zone || p.zone === 'brow'; $('other').hidden = !sided;
  $('where').textContent = say(p.zone ? 'stepOfFace' : 'stepOf', { n: st.step + 1, total: STEPS.length, eye: say(st.eye) });
  [$('label').textContent, $('sentence').textContent] = parts[st.part]; $('sentence').classList.toggle('long', parts[st.part][1].length > (st.part === parts.length - 1 ? 40 : 70)); $('one').scrollTop = 0;
  $('dots').replaceChildren(...parts.map((_, k) => Object.assign(document.createElement('i'), { className: k <= st.part ? 'on' : '' })));
  $('previous').disabled = !st.step; $('burn').hidden = !final || !!p.zone; $('snap').hidden = !final;
  $('next').firstElementChild.textContent = !final ? say('next') : st.step < STEPS.length - 1 ? say('goStep', { n: st.step + 2 }) : say('finish');
  $('check').hidden = p.id !== 'liner' || (st.part ? st.part !== parts.length - 2 || !hasBefore() : hasBefore()); $('check').textContent = say(hasBefore() ? 'check' : 'before');
  $('toggleFull').textContent = say(view === 'guide' ? 'result' : 'guide'); $('whole').ariaPressed = whole;
  $('zoom').hidden = $('enlarge').hidden = !still; $('fill').hidden = still || !document.fullscreenEnabled; $('look').ariaPressed = still; // iPhones do not offer full screen
  if (still) paint(ctx('zoom'), p.zone ?? st.eye, 'result', 1080, ...SQUARE); if ($('full').open) showFull();
}

// ---------- the move, played on the photo before the live mirror
const SQUARE = [1.378, 1.272]; // same framing as the live mirror
let stopClip = null, ready = new Map; // pictures already painted: the end of a move is the start of the next one
function closeClip() { stopClip?.(); stopClip = null; $('clip').hidden = true; }
function clip() {
  closeClip(); const p = STEPS[st.step], m = p.moves[st.part - 1]; if (!m || !photo) return false;
  const picture = done => {
    const key = JSON.stringify([st.eye, st.step, st.done, st.base, st.based, moves, done.marks, done.shapes.map(f => p.shapes.indexOf(f)), !!done.lashes]); if (ready.has(key)) return ready.get(key);
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), { q, frames: [t] } = compose(c, p.zone ?? st.eye, 512, [...soFar(), done], ...SQUARE), fit = x => p.zone ? onFace(x, q, st.eye) : { move: x, t, ad: adapter(recipe, t, moves[st.eye]) };
    for (const x of done.marks) { const f = fit(x); mark(c, f.move, f.t, f.ad); } const out = { c: c.canvas, ...fit(m) }; if (ready.size > 2) ready.delete(ready.keys().next().value); ready.set(key, out); return out;
  };
  const wait = setTimeout(() => { // painting the two pictures takes a moment: the new sentence shows first
    const from = picture(after(p, st.part - 1)), to = m.paints || m.lashes ? picture(after(p, st.part)).c : null, f = $('film'); f.width = from.c.width; f.height = from.c.height;
    f.getContext('2d').drawImage(from.c, 0, 0); $('clip').hidden = false; stopClip = play(f.getContext('2d'), { from: from.c, to, move: from.move, t: from.t, ad: from.ad }, closeClip);
  }, 40); stopClip = () => clearTimeout(wait); return true;
}
$('clip').onclick = closeClip;
setInterval(() => { const v = mirror.video; $('stats').textContent = mirror.stream && v.videoWidth ? say('stats', { w: v.videoWidth, h: v.videoHeight, turn: st.turn ? say('turned', { n: st.turn }) : '', fps: Math.round(mirror.fps) }) : ''; }, 2000);
function showFull() {
  const p = STEPS[st.step], t = paint(ctx('giant'), p.zone ?? st.eye, view, 1440); if (p.zone) { $('scroll').scrollLeft = ($('giant').clientWidth - $('scroll').clientWidth) / 2; return; } const ad = adapter(recipe, t, moves[st.eye]);
  const x = [...p.shapes.flatMap(f => f.points), ...(p.line ?? [])].map(q => t.px(ad(q))[0]), r = $('scroll'); // opens centred on the step
  r.scrollLeft = (Math.min(...x) + Math.max(...x)) / 2 / 1440 * $('giant').clientWidth - r.clientWidth / 2;
}
$('toggleFull').onclick = () => { view = view === 'guide' ? 'result' : 'guide'; showPart(); };
$('look').onclick = () => { closeClip(); still = !still; view = 'result'; showPart(); };
$('enlarge').onclick = () => { $('full').showModal(); showFull(); }; $('close').onclick = () => $('full').close();
$('fill').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
document.addEventListener('fullscreenchange', () => { $('fill').ariaLabel = say(document.fullscreenElement ? 'unfill' : 'fill'); });
$('whole').onclick = () => { whole = !whole; still = false; closeClip(); $('path').close(); showPart(); };
$('other').onclick = () => { closeClip(); remember({ eye: st.eye === 'right' ? 'left' : 'right' }); showPart(); speak(say('eyeNow', { eye: say(st.eye === 'right' ? 'Right' : 'Left') })); };
// All movement goes through here. Going back never undoes anything.
function goTo(step, part = 0) {
  returnTo = null; if (step >= STEPS.length) return show('end');
  remember({ step, part }); show('guided');
}
const count = k => partsOf(STEPS[k]).length;
$('next').onclick = () => st.part < count(st.step) - 1 ? goTo(st.step, st.part + 1) : goTo(st.step + 1);
$('back').onclick = () => st.part ? goTo(st.step, st.part - 1) : st.step ? goTo(st.step - 1, count(st.step - 1) - 1) : show('base');
$('previous').onclick = () => goTo(st.step - 1); $('following').onclick = () => goTo(st.step + 1);
$('snap').onclick = () => take('step');
$('skip').onclick = () => st.begun ? show('guided') : goTo(0); $('review').onclick = () => show('guided');

const titleOf = name => ({ looks: say('looksTitle'), home: say('firstPhoto'), adapt: say('adaptTitle'), base: say('baseTitle'), guided: `${st.step + 1}. ${STEPS[st.step].title}`, end: say('endTitle') })[name];
const adapt = () => { if (st.begun) { returnTo ??= st.step; side = st.eye; shown = 'guide'; } show('adapt'); };
const leaveShape = f => () => { $('path').close(); if (returnTo !== null) { st.step = returnTo; returnTo = null; } f(); };
all('[data-path]').forEach(b => b.onclick = () => {
  closeClip(); const here = st.screen, at = returnTo ?? st.step;
  const item = (n, title, act, current) => { const x = Object.assign(document.createElement('button'), { onclick: leaveShape(act) }); x.append(Object.assign(document.createElement('span'), { textContent: n }), title); if (current) x.ariaCurrent = 'step'; return x; };
  $('route').replaceChildren(...[['looks', () => show('looks')], ['home', () => show('home')], ['adapt', adapt], ['base', () => show('base')]].map(([n, act]) => item('', titleOf(n), act, here === n)), ...STEPS.map((p, k) => item(k + 1, p.title, () => goTo(k), ['guided', 'resume'].includes(here) && at === k)));
  $('path').showModal(); $('route').querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
});
$('closePath').onclick = () => $('path').close();
all('[data-restart]').forEach(b => b.onclick = () => ask(say('confirmOver'), [[say('cancel'), () => {}], [say('startOver'), leaveShape(() => { remember({ begun: false }); show('looks'); })]]));
$('erase').onclick = () => ask(say('confirmErase'), [[say('cancel'), () => {}], [say('erase'), async () => { turnOff(); try { await storage.eraseAll(); } catch { return ask(say('eraseFailed'), [[say('ok'), restart]]); } location.reload(); }]]);
$('new').onclick = () => { returnTo = null; remember({ begun: false }); show('looks'); };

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
  if (name !== 'guided') turnOff(); if (name !== 'fitting') { tryRun++; fit.stop(); } hush(); closeClip();
  // Halfway adjustments use a temporary step: after closing the page you resume from the path, not from there.
  if (name !== 'fitting' && !(name === 'adapt' && returnTo !== null)) remember({ screen: name, begun: st.begun || name === 'guided' }); else st.screen = name;
  all('.path').forEach(b => b.hidden = !photo);
  all('main').forEach(m => m.hidden = m.id !== name); scrollTo(0, 0);
  if (name === 'home') $('chosen').textContent = nameOf(st.look); if (name === 'fitting') wear();
  if (name === 'adapt') showAdapt();
  if (name === 'guided') { still = false; showPart(); if (!mirror.stream) restart(); }
  readScreen(); if (name === 'guided') clip();
  if (name === 'end') paint(ctx('final'), 'face', 'photo', 1080);
}

// ---------- resuming: with a make-up in progress the person chooses, instead of being thrown back into it
const wasAt = st.screen === 'resume' ? 'guided' : st.screen; let found = false; st.begun ||= ['guided', 'end'].includes(wasAt);
const START = ['looks', 'home']; if (!START.includes(wasAt) || st.begun) {
  wait(say('resuming'));
  try { const f = await readFace(await storage.readPhoto()); if (!f.P) throw 0; use(f); found = true; } catch { st.begun = false; }
  wait('');
}
if (!found) show('looks');
else {
  const to = START.includes(wasAt) ? 'guided' : wasAt; $('resume').hidden = false; st.screen = 'resume'; all('.path').forEach(b => b.hidden = false);
  $('wasAt').textContent = say('wasAt', { title: titleOf(to) }); $('carryOn').textContent = say('carryOn'); $('carryOn').onclick = () => show(to);
  paint(ctx('sofar'), 'face', 'result', 1080);
}
