// The pin pad keypad and the note on the lamp post. Plain DOM; page.html has the markup.
const DIGITS = /^(?:Digit|Numpad)(\d)$/;

export function makeHQUI({ hq, setModal, bed, camp }) {
  const $ = (id) => document.getElementById(id);
  const use = $('use'), pin = $('pin'), show = $('pinshow'), keys = $('pinkeys'), note = $('note'), body = $('notebody'), box = pin.firstElementChild;
  let kind = null, entered = '', locked = false, open = null;

  const draw = () => { show.textContent = Array.from({ length: 4 }, (_, i) => entered[i] || '–').join(' '); };
  const close = () => { pin.hidden = true; note.hidden = true; open = null; entered = ''; locked = false; show.className = ''; draw(); setModal(false); };

  function press(d) {
    const h = hq();
    if (locked || !h || entered.length >= 4) return;
    entered += d;
    draw();
    if (entered.length < 4) return;
    locked = true;
    if (h.tryCode(entered)) {
      show.className = 'ok';
      show.textContent = 'ACCESS GRANTED';
      setTimeout(close, 1100);
    } else {
      show.className = 'bad';
      show.textContent = 'ACCESS DENIED';
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      setTimeout(() => { entered = ''; locked = false; show.className = ''; draw(); }, 900);
    }
  }

  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫']) {
    const b = document.createElement('button');
    b.textContent = k;
    b.onclick = () => { if (k === 'C') { if (!locked) { entered = ''; draw(); } } else if (k === '⌫') { if (!locked) { entered = entered.slice(0, -1); draw(); } } else press(k); };
    keys.append(b);
  }
  $('pinclose').onclick = close;
  note.onclick = close;
  draw();

  function activate() {
    if (kind === 'bed') { bed?.(); return; }
    if (kind === 'camp') { camp?.(); return; }
    const h = hq();
    if (!h || !kind || open) return;
    if (kind === 'pad') { pin.hidden = false; open = 'pad'; }
    else {
      body.innerHTML = '';
      h.noteLines().forEach((l, i) => { const p = document.createElement('p'); p.textContent = l; if (i === 2) p.className = 'code'; body.append(p); });
      note.hidden = false;
      open = 'note';
    }
    use.hidden = true;
    setModal(true);
  }
  use.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
  use.onclick = activate;

  return {
    close,
    /** Called every frame with what is within reach: 'pad', 'note', 'bed' or 'camp' (these two with their own label) or null. */
    prompt(what, label) {
      kind = what;
      use.hidden = !what || Boolean(open);
      if (what) use.textContent = label || (what === 'pad' ? 'Enter code  [E]' : 'Read the note  [E]');
    },
    /** Keyboard. Returns true when the key was taken. */
    key(e) {
      if (open) {
        const m = DIGITS.exec(e.code);
        if (open === 'pad' && m) press(m[1]);
        else if (open === 'pad' && e.code === 'Backspace' && !locked) { entered = entered.slice(0, -1); draw(); }
        else if (e.code === 'Escape' || (open === 'note' && (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space'))) close();
        e.preventDefault();
        return true;
      }
      if (kind && (e.code === 'KeyE' || e.code === 'Enter')) { activate(); e.preventDefault(); return true; }
      return false;
    },
  };
}
