export function shade(hex, amt) {
  const h = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(h.substr(0, 2), 16) + amt));
  const g = Math.max(0, Math.min(255, parseInt(h.substr(2, 2), 16) + amt));
  const b = Math.max(0, Math.min(255, parseInt(h.substr(4, 2), 16) + amt));
  return `rgb(${r},${g},${b})`;
}

export function drawStar(ctx, cx, cy, spikes, outer, inner) {
  let rot = -Math.PI / 2;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(rot) * outer, cy + Math.sin(rot) * outer);
  for (let i = 0; i < spikes; i++) {
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * inner, cy + Math.sin(rot) * inner);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * outer, cy + Math.sin(rot) * outer);
  }
  ctx.closePath();
  ctx.fill();
}

export function showMsg(text) {
  const m = document.getElementById('msg');
  if (!m) return;
  m.textContent = text;
  m.classList.remove('show');
  void m.offsetWidth;
  m.classList.add('show');
  clearTimeout(showMsg._timer);
  showMsg._timer = setTimeout(() => m.classList.remove('show'), 1500);
}
