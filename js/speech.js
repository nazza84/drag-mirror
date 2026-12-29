// Only voices installed on the device: online ones would send the text to an outside service.
import { lang } from './strings.js';
let run = 0;
export const localVoice = () => speechSynthesis.getVoices().filter(v => v.localService && v.lang.toLowerCase().startsWith(lang)).sort((a, b) => /Elsa/.test(b.name) - /Elsa/.test(a.name))[0];
export function hush() { run++; speechSynthesis.cancel(); document.querySelectorAll('.spoken').forEach(x => x.classList.remove('spoken')); }

/** Reads texts or page elements in order; the element being read is highlighted. */
export async function read(things) {
  hush(); const mine = run;
  if (!localVoice()) await new Promise(ok => { speechSynthesis.addEventListener('voiceschanged', ok, { once: true }); setTimeout(ok, 1500); });
  const voice = localVoice();
  for (const x of things) {
    if (!voice || mine !== run) return;
    const el = x instanceof Element ? x : null, u = new SpeechSynthesisUtterance((el ? el.textContent : x).replaceAll(' · ', ', ')); Object.assign(u, { voice, lang: voice.lang, rate: .95 });
    el?.classList.add('spoken'); el?.scrollIntoView({ block: 'nearest' });
    const end = await new Promise(ok => { u.onend = () => ok('ok'); u.onerror = e => ok(e.error); speechSynthesis.speak(u); });
    el?.classList.remove('spoken'); if (end !== 'ok') return;
  }
}
