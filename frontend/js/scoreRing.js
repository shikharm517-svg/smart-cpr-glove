/* CPR quality score ring + breakdown */
const ScoreRing = (() => {
  const C = 2 * Math.PI * 70; // circumference
  let shown = 0;
  let target = 0;
  let arc, valEl;

  function init() {
    arc = document.getElementById('scoreArc');
    valEl = document.getElementById('scoreValue');
    arc.style.strokeDasharray = C;
    arc.style.strokeDashoffset = C;
    requestAnimationFrame(tick);
  }

  function colorFor(s) {
    if (s >= 80) return '#00ff88';
    if (s >= 50) return '#ffc107';
    return '#ff3366';
  }

  function tick() {
    requestAnimationFrame(tick);
    shown += (target - shown) * 0.12;
    if (Math.abs(target - shown) < 0.05) shown = target;
    const s = Math.round(shown);
    arc.style.strokeDashoffset = C * (1 - s / 100);
    const c = colorFor(s);
    arc.style.stroke = c;
    arc.style.color = c;
    valEl.textContent = s;
    valEl.style.color = c;
    valEl.style.textShadow = `0 0 18px ${c}`;
  }

  function update(score, depthScore, rateScore, consScore) {
    target = score;
    const set = (id, v) => {
      const el = document.getElementById(id);
      el.textContent = v + '/100';
      el.style.color = colorFor(v);
    };
    set('depthScoreVal', depthScore);
    set('rateScoreVal', rateScore);
    set('consScoreVal', consScore);
  }

  return { init, update };
})();
