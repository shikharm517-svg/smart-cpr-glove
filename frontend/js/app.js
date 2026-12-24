// Dashboard ka main controller - WebSocket se data leta hai aur
// saare widgets update karta hai (gauges, hand, waveform, session...)
const App = (() => {
  let ws = null;
  let lastMsg = 0;
  let connected = false;
  let sessionActive = false;
  let demoOn = true;
  let metronomeOn = false;
  let metroTimer = null;
  let audioCtx = null;
  let soundOn = true;

  const lastFb = { depth: '', rate: '', hand: '' };
  const lastFbTime = { depth: 0, rate: 0, hand: 0 };

  // chhote wale accel graphs ke liye buffers
  const sparks = { x: [], y: [], z: [] };
  const SPARK_N = 120;
  let sparkCtx = {};

  function $(id) { return document.getElementById(id); }

  function init() {
    Gauges && Waveform.init();
    HandViz.init();
    ScoreRing.init();
    SessionUI.reset();
    Feedback.init();

    initSparklines();
    startClock();
    connect();
    setInterval(checkLink, 1000);
    bindControls();
    loadSettings();
    Feedback.push('info', 'Dashboard ready — demo mode ON');
  }

  /* ---------- websocket ---------- */
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    ws = new WebSocket(proto + location.host + '/website');

    ws.onopen = () => {
      connected = true;
      Feedback.push('info', 'Connected to server');
    };
    ws.onmessage = (ev) => {
      try {
        const pkt = JSON.parse(ev.data);
        lastMsg = Date.now();
        onPacket(pkt);
      } catch (e) { /* ignore */ }
    };
    ws.onclose = () => {
      connected = false;
      setStatus('offline');
      setTimeout(connect, 2000);
    };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  }

  function checkLink() {
    if (!connected || Date.now() - lastMsg > 2500) setStatus('offline');
  }

  function setStatus(mode) {
    const dot = $('statusDot'), txt = $('statusText');
    dot.className = 'dot ' + mode;
    txt.textContent = mode === 'live' ? 'LIVE' : mode === 'demo' ? 'DEMO' : 'OFFLINE';
  }

  function onPacket(pkt) {
    const p = pkt.processed;
    if (!p) return;

    // status
    if (pkt.esp32Connected) setStatus('live');
    else if (pkt.mode === 'demo') setStatus('demo');
    else setStatus('offline');
    demoOn = !!pkt.demoMode;
    paintDemoBtn();

    // visuals
    const handStatus = worst(p.feedback.depth.status, p.feedback.rate.status, p.feedback.hand.status);
    Gauges.update(p);
    Waveform.push(pkt.timestamp, p.depth);
    HandViz.update(p.depth, p.angle.roll, p.angle.pitch, handStatus);
    ScoreRing.update(p.score, p.depthScore, p.rateScore, p.consistencyScore);
    SessionUI.update(pkt.session || {});
    pushSparks(pkt.raw);

    // feedback feed (dedupe + throttle)
    feedFeedback('depth', p.feedback.depth);
    feedFeedback('rate', p.feedback.rate);
    feedFeedback('hand', p.feedback.hand);
  }

  function worst(...statuses) {
    if (statuses.includes('bad')) return 'bad';
    if (statuses.includes('warn')) return 'warn';
    return 'good';
  }

  function feedFeedback(key, fb) {
    if (!fb || fb.status === 'idle') return;
    const now = Date.now();
    if (fb.message === lastFb[key] && now - lastFbTime[key] < 8000) return;
    if (now - lastFbTime[key] < 1500) return; // throttle
    lastFb[key] = fb.message;
    lastFbTime[key] = now;
    Feedback.push(fb.status, fb.message);
  }

  /* ---------- sparklines ---------- */
  function initSparklines() {
    for (const k of ['x', 'y', 'z']) {
      const c = $('spark' + k.toUpperCase());
      sparkCtx[k] = fitCanvas(c);
    }
    window.addEventListener('resize', () => {
      for (const k of ['x', 'y', 'z']) sparkCtx[k] = fitCanvas($('spark' + k.toUpperCase()));
    });
  }

  function fitCanvas(c) {
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 120, h = c.clientHeight || 64;
    c.width = w * dpr; c.height = h * dpr;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function pushSparks(raw) {
    if (!raw || !raw.accel) return;
    for (const k of ['x', 'y', 'z']) {
      sparks[k].push(raw.accel[k]);
      if (sparks[k].length > SPARK_N) sparks[k].shift();
      drawSpark(k);
    }
  }

  function drawSpark(k) {
    const { ctx, w, h } = sparkCtx[k];
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const data = sparks[k];
    if (data.length < 2) return;
    const min = -2.5, max = 2.5;
    const Y = (v) => h - ((v - min) / (max - min)) * h;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.moveTo(0, Y(0)); ctx.lineTo(w, Y(0)); ctx.stroke();
    const colors = { x: '#0e7c86', y: '#2e9e5b', z: '#d9930d' };
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = (i / (SPARK_N - 1)) * w;
      if (i === 0) ctx.moveTo(x, Y(v)); else ctx.lineTo(x, Y(v));
    });
    ctx.strokeStyle = colors[k];
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  /* ---------- clock ---------- */
  function startClock() {
    const el = $('clock');
    const tick = () => { el.textContent = new Date().toLocaleTimeString('en-GB'); };
    tick();
    setInterval(tick, 1000);
  }

  /* ---------- controls ---------- */
  function bindControls() {
    $('btnSession').onclick = toggleSession;
    $('btnDemo').onclick = toggleDemo;
    $('btnReset').onclick = doReset;
    $('btnMetronome').onclick = toggleMetronome;
    $('btnSettings').onclick = () => $('settingsModal').classList.remove('hidden');
    $('setClose').onclick = () => $('settingsModal').classList.add('hidden');
    $('settingsModal').addEventListener('click', (e) => {
      if (e.target.id === 'settingsModal') $('settingsModal').classList.add('hidden');
    });
    $('setFreq').oninput = (e) => { $('setFreqVal').textContent = e.target.value + ' Hz'; };
    $('setSave').onclick = saveSettings;
  }

  async function post(url, body) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : '{}',
      });
      return await res.json();
    } catch (e) {
      Feedback.push('bad', 'Server se baat nahi ho payi');
      return null;
    }
  }

  async function toggleSession() {
    if (!sessionActive) {
      const r = await post('/api/session/start');
      if (r && r.ok) {
        sessionActive = true;
        paintSessionBtn();
        Feedback.push('info', 'Session started — good luck! 🧤');
      }
    } else {
      const r = await post('/api/session/stop');
      if (r && r.ok) {
        sessionActive = false;
        paintSessionBtn();
        const s = r.summary;
        Feedback.push('info', `Session khatam! ${s.totalCompressions} compressions, avg ${s.avgDepth} cm @ ${s.avgRate} CPM, best score ${s.bestScore}`);
      }
    }
  }

  function paintSessionBtn() {
    const b = $('btnSession');
    b.innerHTML = sessionActive ? '🔴 STOP SESSION' : '🟢 START SESSION';
    b.classList.toggle('stop', sessionActive);
  }

  async function toggleDemo() {
    const r = await post(demoOn ? '/api/demo/stop' : '/api/demo/start');
    if (r && r.ok) {
      demoOn = r.demoMode;
      paintDemoBtn();
      Feedback.push('info', demoOn ? 'Demo mode ON' : 'Demo mode OFF');
    }
  }

  function paintDemoBtn() {
    const b = $('btnDemo');
    b.innerHTML = demoOn ? '🔵 DEMO MODE: ON' : '⚪ DEMO MODE: OFF';
    b.classList.toggle('active', demoOn);
  }

  async function doReset() {
    const r = await post('/api/reset');
    if (r && r.ok) {
      Waveform.clear();
      Feedback.clear();
      SessionUI.reset();
      for (const k of ['x', 'y', 'z']) sparks[k] = [];
      Feedback.push('info', 'Reset ho gaya — fresh start!');
    }
  }

  /* ---------- metronome (110 BPM) ---------- */
  function toggleMetronome() {
    metronomeOn = !metronomeOn;
    $('btnMetronome').classList.toggle('active', metronomeOn);
    if (metronomeOn) {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      let beat = false;
      metroTimer = setInterval(() => {
        beat = !beat;
        if (soundOn) beep(beat ? 880 : 660);
        const f = $('metroFlash');
        f.classList.add('on');
        setTimeout(() => f.classList.remove('on'), 130);
      }, 60000 / 110);
      Feedback.push('info', 'Metronome ON — 110 BPM pe rhythm match karo 🎵');
    } else {
      clearInterval(metroTimer);
      $('metroFlash').classList.remove('on');
    }
  }

  function beep(freq) {
    try {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g); g.connect(audioCtx.destination);
      o.frequency.value = freq;
      o.type = 'sine';
      g.gain.setValueAtTime(0.25, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.09);
      o.start();
      o.stop(audioCtx.currentTime + 0.1);
    } catch (e) { /* ignore */ }
  }

  /* ---------- settings ---------- */
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('cprSettings') || '{}');
      if (s.espIp) $('setEspIp').value = s.espIp;
      if (s.espPort) $('setEspPort').value = s.espPort;
      if (s.freq) { $('setFreq').value = s.freq; $('setFreqVal').textContent = s.freq + ' Hz'; }
      if (typeof s.sound === 'boolean') { $('setSound').checked = s.sound; soundOn = s.sound; }
    } catch (e) { /* ignore */ }
  }

  async function saveSettings() {
    const s = {
      espIp: $('setEspIp').value.trim(),
      espPort: $('setEspPort').value,
      freq: Number($('setFreq').value),
      sound: $('setSound').checked,
    };
    try { localStorage.setItem('cprSettings', JSON.stringify(s)); } catch (e) {}
    soundOn = s.sound;
    const r = await post('/api/config', { broadcastHz: s.freq });
    if (r && r.ok) Feedback.push('info', `Update frequency ${r.broadcastHz} Hz set`);
    $('settingsModal').classList.add('hidden');
  }

  document.addEventListener('DOMContentLoaded', init);
  return {};
})();
