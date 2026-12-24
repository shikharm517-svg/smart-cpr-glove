// Depth aur rate wale gol gauges (Canvas par bane hain)
// rang AHA zones ke hisaab se: green = sahi, yellow = close, red = galat
const Gauges = (() => {
  const ZONES = {
    depth: [
      { from: 0, to: 4, color: '#ff3366' },
      { from: 4, to: 5, color: '#ffc107' },
      { from: 5, to: 6, color: '#00ff88' },
      { from: 6, to: 7, color: '#ffc107' },
      { from: 7, to: 8, color: '#ff3366' },
    ],
    rate: [
      { from: 0, to: 80, color: '#ff3366' },
      { from: 80, to: 100, color: '#ffc107' },
      { from: 100, to: 120, color: '#00ff88' },
      { from: 120, to: 140, color: '#ffc107' },
      { from: 140, to: 160, color: '#ff3366' },
    ],
  };

  const shown = { depth: 0, rate: 0 };

  function setup(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 260;
    const h = Math.round(w * 0.62);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function draw(canvas, value, min, max, zones, ticks) {
    const { ctx, w, h } = setup(canvas);
    const cx = w / 2, cy = h * 0.92, r = Math.min(w * 0.44, h * 0.82);
    const a0 = Math.PI, a1 = 2 * Math.PI;
    const toAngle = (v) => a0 + ((v - min) / (max - min)) * (a1 - a0);

    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'butt';

    // zones
    for (const z of zones) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, toAngle(z.from), toAngle(z.to));
      ctx.strokeStyle = z.color;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // active zone highlight under needle
    const clamped = Math.max(min, Math.min(max, value));
    const zone = zones.find((z) => clamped >= z.from && clamped <= z.to) || zones[0];
    ctx.beginPath();
    ctx.arc(cx, cy, r, toAngle(zone.from), toAngle(zone.to));
    ctx.strokeStyle = zone.color;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 18;
    ctx.shadowColor = zone.color;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;

    // ticks
    ctx.fillStyle = '#8b93b8';
    ctx.font = '10px Inter, sans-serif';
    ctx.textAlign = 'center';
    for (const t of ticks) {
      const a = toAngle(t);
      const x1 = cx + Math.cos(a) * (r - 16), y1 = cy + Math.sin(a) * (r - 16);
      const x2 = cx + Math.cos(a) * (r - 24), y2 = cy + Math.sin(a) * (r - 24);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.fillText(String(t), cx + Math.cos(a) * (r - 36), cy + Math.sin(a) * (r - 36) + 3);
    }

    // needle
    const a = toAngle(clamped);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#e8ecff';
    ctx.fill();
  }

  function setFeedback(el, fb) {
    el.textContent =
      fb.status === 'good' ? '✅ ' + fb.message :
      fb.status === 'warn' ? '⚠️ ' + fb.message :
      fb.status === 'bad'  ? '❌ ' + fb.message : fb.message;
    el.className = 'gauge-feedback ' + fb.status;
  }

  function update(p) {
    shown.depth += (p.depth - shown.depth) * 0.35;
    shown.rate += (p.rate - shown.rate) * 0.35;

    draw(document.getElementById('depthGauge'), shown.depth, 0, 8, ZONES.depth, [0, 2, 4, 5, 6, 8]);
    draw(document.getElementById('rateGauge'), shown.rate, 0, 160, ZONES.rate, [0, 40, 80, 100, 120, 160]);

    document.getElementById('depthValue').innerHTML =
      shown.depth.toFixed(1) + '<span class="unit">cm</span>';
    document.getElementById('rateValue').innerHTML =
      Math.round(shown.rate) + '<span class="unit">CPM</span>';

    setFeedback(document.getElementById('depthFeedback'), p.feedback.depth);
    setFeedback(document.getElementById('rateFeedback'), p.feedback.rate);
  }

  return { update };
})();
