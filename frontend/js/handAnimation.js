/* Live hand/glove SVG animation — depth, tilt, chest compression, ripple, glow */
const HandViz = (() => {
  let svg = null, handG = null, chest = null, ripple = null;
  let depthArrow = null, arrowHead = null, depthText = null;
  let target = { depth: 0, roll: 0, pitch: 0, status: 'good' };
  let shown = { depth: 0, roll: 0, pitch: 0 };
  let wasCompressing = false;

  const MAX_PX = 105; // px of travel for 8 cm

  async function init() {
    const container = document.getElementById('handContainer');
    try {
      const res = await fetch('assets/hand.svg');
      const text = await res.text();
      container.innerHTML = text;
    } catch (e) {
      container.innerHTML = '<p style="color:#8b93b8">Hand visual unavailable</p>';
      return;
    }
    svg = container.querySelector('#handSvg');
    handG = container.querySelector('#handG');
    chest = container.querySelector('#chest');
    ripple = container.querySelector('#ripple');
    depthArrow = container.querySelector('#depthArrow');
    arrowHead = container.querySelector('#arrowHead');
    depthText = container.querySelector('#depthText');
    requestAnimationFrame(tick);
  }

  function update(depth, roll, pitch, status) {
    target = { depth, roll, pitch, status };
    document.getElementById('rollVal').textContent = roll.toFixed(1) + '°';
    document.getElementById('pitchVal').textContent = pitch.toFixed(1) + '°';
  }

  function tick() {
    requestAnimationFrame(tick);
    if (!svg) return;
    const k = 0.4; // smoothing — buttery, not jerky
    shown.depth += (target.depth - shown.depth) * k;
    shown.roll += (target.roll - shown.roll) * k;
    shown.pitch += (target.pitch - shown.pitch) * k;

    const dy = (Math.min(shown.depth, 8) / 8) * MAX_PX;
    const lean = shown.pitch * 0.5;

    // hand: down with depth, tilt with roll, lean with pitch
    handG.setAttribute('transform', `translate(${lean} ${dy}) rotate(${shown.roll * 0.7} 210 150)`);

    // chest compresses a little
    const sq = 1 - Math.min(shown.depth, 8) * 0.011;
    chest.setAttribute('transform', `translate(0 ${(1 - sq) * 260}) scale(1 ${sq})`);

    // depth arrow grows with compression
    const y1 = 120, y2 = 120 + dy;
    depthArrow.setAttribute('y2', y2);
    arrowHead.setAttribute('points', `330,${y2 + 8} 322,${y2 - 4} 338,${y2 - 4}`);
    depthText.textContent = shown.depth.toFixed(1) + ' cm';

    // ripple on each new compression
    const compressing = shown.depth > 2;
    if (compressing && !wasCompressing && ripple) {
      ripple.classList.remove('ping');
      void ripple.getBoundingClientRect();
      ripple.classList.add('ping');
    }
    wasCompressing = compressing;

    // glow status + red outline on bad tilt
    svg.setAttribute('class', 'status-' + target.status);
    const tiltBad = Math.abs(target.roll) > 15 || Math.abs(target.pitch) > 15;
    svg.classList.toggle('tilt-bad', tiltBad);
  }

  return { init, update };
})();
