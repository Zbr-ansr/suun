const root = document.documentElement;
const clamp = (v) => Math.max(-1, Math.min(1, v));
window.addEventListener('deviceorientation', (e) => {
  if (e.gamma == null || e.beta == null) return;
  root.style.setProperty('--tx', clamp(e.gamma / 35).toFixed(3));
  root.style.setProperty('--ty', clamp((e.beta - 45) / 35).toFixed(3));
});
