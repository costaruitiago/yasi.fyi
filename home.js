const box = document.getElementById('days');
const caption = document.getElementById('caption');
const notice = document.getElementById('notice');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const plates = (text) => [...String(text)].map((digit) => {
  const plate = document.createElement('span');
  plate.className = 'plate';
  plate.textContent = digit;
  return plate;
});
const move = (nodes, frames, duration) => still ? [] : Promise.all([...nodes].map((node) =>
  node.animate(frames, { duration, easing: 'ease-out' }).finished));
// A new plate flips down from its holes, like the numbers on a real sign.
const flip = (...nodes) => move(nodes, [{ transform: 'perspective(600px) rotateX(-90deg)' }, { transform: 'perspective(600px) rotateX(0)' }], 220);
const swing = (nodes) => move(nodes, [-7, 5, -3, 1.5, 0].map((angle) => ({ transform: `rotate(${angle}deg)` })), 1100);

/** Until the new year starts where the visitor is. */
async function countdown(newYear) {
  const TIPS = [
    'install the update you keep postponing',
    'turn on two-factor login',
    'test that your backup restores',
    'stop reusing that password',
    'close the account you forgot about',
    'find out who still has admin access',
    'write down who to call when it happens',
  ];
  caption.textContent = 'until we start counting security incidents';
  box.className = 'countdown';
  const units = ['days', 'hours', 'minutes', 'seconds'].map((name) => {
    const unit = document.createElement('span');
    const digits = document.createElement('span');
    const label = document.createElement('span');
    digits.className = 'digits';
    label.textContent = name;
    unit.append(digits, label);
    return { unit, digits, label };
  });
  box.replaceChildren(...units.map((u) => u.unit));

  for (let tick = 0; ; tick++) {
    const left = Math.ceil((newYear - Date.now()) / 1000);
    if (left <= 0) break;
    const values = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
    values.forEach((value, n) => {
      const { digits, label } = units[n];
      const text = n ? String(value).padStart(2, '0') : String(value);
      label.textContent = ['day', 'hour', 'minute', 'second'][n] + (value === 1 ? '' : 's');
      if (digits.children.length !== text.length) digits.replaceChildren(...plates(text));
      [...text].forEach((digit, k) => {
        const plate = digits.children[k];
        if (plate.textContent === digit) return;
        plate.textContent = digit;
        flip(plate);
      });
    });
    if (tick % 7 === 0) {
      notice.textContent = `While you wait: ${TIPS[(tick / 7) % TIPS.length]}`;
      notice.hidden = false;
      move([notice], [{ opacity: 0 }, { opacity: 1 }], 400);
    }
    await wait((newYear - Date.now()) % 1000 || 1000);
  }
  notice.hidden = true;
  box.className = 'digits';
}

async function normal() {
  const incidents = await (await fetch('incidents.json')).json();
  const last = incidents.map((i) => i.disclosed).sort().at(-1);
  if (last) {
    const now = new Date();
    const days = Math.max(0, Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.parse(last)) / 86_400_000));
    caption.textContent = `${days === 1 ? 'day' : 'days'} since the last security incident`;
    // Counts up to today's number. On day 0 it gets to 3, then someone has to reset it.
    const steps = days ? Array.from({ length: Math.min(days, 6) }, (_, n) => days - Math.min(days, 6) + n + 1) : [1, 2, 3, 0];
    for (const step of still ? [days] : steps) {
      box.replaceChildren(...plates(step));
      await flip(...box.children);
      if (step !== days) await wait(130);
    }
  } else {
    caption.textContent = 'security incidents in 2027, so far';
    box.replaceChildren(...plates(0));
    await flip(...box.children);
  }
  await swing(box.children);
}

const newYear = new Date(2027, 0, 1);
if (Date.now() < newYear) await countdown(newYear);
await normal();
