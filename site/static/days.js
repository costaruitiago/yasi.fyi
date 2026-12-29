// Counted in the visitor's browser, so the sign stays right between builds.
const days = document.getElementById('days');
const now = new Date();
const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
const n = Math.max(0, Math.round((today - Date.parse(days.dataset.last)) / 86_400_000));
days.replaceChildren(...String(n).split('').map((digit) => {
  const plate = document.createElement('span');
  plate.className = 'plate';
  plate.textContent = digit;
  return plate;
}));
document.getElementById('caption').textContent = `${n === 1 ? 'day' : 'days'} since the last security incident`;
