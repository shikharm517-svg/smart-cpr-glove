// Neeche wala scrolling graph - last 15 sec ki depth dikhata hai
// beech me 5-6cm wali green band ideal range hai
const Waveform = (() => {
  const WINDOW_MS = 15000;
  const MAX_DEPTH = 8;
  let pts = []; // {t, d}
  let canvas, ctx;

  function init() {
    canvas = document.getElementById('waveCanvas');
    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(render);
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 600;
    const h = canvas.clientHeight || 190;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function push(t, d) {
    pts.push({ t, d });
    const cut = t - WINDOW_MS;
    while (pts.length && pts[0].t < cut) pts.shift();
  }

  function clear() { pts = []; }

  function render() {
    requestAnimationFrame(render);
    if (!ctx) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const now = pts.length ? pts[pts.length - 1].t : Date.now();
    const t0 = now - WINDOW_MS;
    const X = (t) => ((t - t0) / WINDOW_MS) * w;
    const Y = (d) => (d / MAX_DEPTH) * (h - 14) + 7; // inverted: push down = lower

    ctx.clearRect(0, 0, w, h);

    // ideal 5–6 cm band
    ctx.fillStyle = 'rgba(46, 158, 91, 0.08)';
    ctx.fillRect(0, Y(5), w, Y(6) - Y(5));
    ctx.strokeStyle = 'rgba(46, 158, 91, 0.35)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, Y(5)); ctx.lineTo(w, Y(5)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, Y(6)); ctx.lineTo(w, Y(6)); ctx.stroke();
    ctx.setLineDash([]);

    // grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let d = 0; d <= MAX_DEPTH; d += 2) {
      ctx.beginPath(); ctx.moveTo(0, Y(d)); ctx.lineTo(w, Y(d)); ctx.stroke();
      ctx.fillStyle = '#a08b74';
      ctx.font = '9px Inter, sans-serif';
      ctx.fillText(d + 'cm', 4, Y(d) - 3);
    }

    if (pts.length < 2) return;

    // gradient fill under line
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(14, 124, 134, 0.35)');
    grad.addColorStop(1, 'rgba(14, 124, 134, 0.02)');

    ctx.beginPath();
    ctx.moveTo(X(pts[0].t), Y(0));
    for (const p of pts) ctx.lineTo(X(p.t), Y(p.d));
    ctx.lineTo(X(pts[pts.length - 1].t), Y(0));
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // line
    const lineGrad = ctx.createLinearGradient(0, 0, w, 0);
    lineGrad.addColorStop(0, 'rgba(14, 124, 134, 0.4)');
    lineGrad.addColorStop(1, '#0e7c86');
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = X(pts[i].t), y = Y(pts[i].d);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = '#0e7c86';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // last point dot
    const last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(X(last.t), Y(last.d), 4, 0, Math.PI * 2);
    ctx.fillStyle = '#0e7c86';
    ctx.fill();
  }

  return { init, push, clear };
})();
