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
    connectGloveMqtt(); // asli glove ka data internet se (MQTT)
    setInterval(checkLink, 1000);
    bindControls();
    loadSettings();
    Feedback.push('info', 'Dashboard ready — demo mode ON');
  }

  /* ---------- websocket ---------- */
  let wsEverConnected = false;
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    ws = new WebSocket(proto + location.host + '/website');

    ws.onopen = () => {
      connected = true;
      wsEverConnected = true;
      stopLocalDemo(); // asli server mil gaya, browser wala demo band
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
      if (!wsEverConnected) {
        // Vercel jaise hosting par WebSocket nahi chalta — wahan
        // dashboard browser ke andar hi demo data bana lega
        startLocalDemo();
        setTimeout(connect, 15000); // beech-beech me server check karte raho
      } else {
        setStatus('offline');
        setTimeout(connect, 2000);
      }
    };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  }

  /* ---------- asli glove: MQTT se live data ----------
     Glove internet par ek MQTT broker ko data bhejta hai, dashboard
     wahi se sunta hai. Isiliye Vercel wali live website par bhi glove
     connect karte hi asli data dikhne lagta hai — koi server nahi chahiye.
     Topic secret jaisa rakha hai taaki koi aur data na bhej paye. */
  const GLOVE_TOPIC = 'pulsemate/shikharm517/glove7f3a/data';
  let gloveProcessor = null;
  let lastGloveMsg = 0;
  const gloveSession = { t0: 0, depthSum: 0, best: 0, lowest: 100, lastCount: 0 };

  function connectGloveMqtt() {
    if (typeof mqtt === 'undefined' || typeof CPRProcessor === 'undefined') return;
    gloveProcessor = new CPRProcessor();
    // ek broker down ho to dusra try karo
    const brokers = [
      'wss://broker.hivemq.com:8884/mqtt',
      'wss://broker.emqx.io:8084/mqtt',
    ];
    let brokerIdx = 0;
    let client = null;
    const connectBroker = () => {
      client = mqtt.connect(brokers[brokerIdx % brokers.length], {
        protocolVersion: 4,
        clientId: 'pulsemate-dash-' + Math.random().toString(16).slice(2, 10),
        reconnectPeriod: 0,
        connectTimeout: 8000,
      });
      client.on('connect', () => client.subscribe(GLOVE_TOPIC));
      client.on('message', (topic, payload) => {
        try {
          const raw = JSON.parse(payload.toString());
          if (!raw.accel || !raw.gyro) return;
          onGloveData(raw);
        } catch (e) { /* ignore */ }
      });
      client.on('error', () => { try { client.end(true); } catch (e) {} });
      client.on('close', () => {
        brokerIdx++;
        setTimeout(connectBroker, 3000);
      });
    };
    connectBroker();
    // glove band ho jaye to 4 sec baad demo wapas
    setInterval(() => {
      if (lastGloveMsg && Date.now() - lastGloveMsg > 4000 && !wsEverConnected) {
        lastGloveMsg = 0;
        Feedback.push('info', 'Glove disconnect — demo mode wapas ON');
        startLocalDemo();
      }
    }, 1000);
  }

  function onGloveData(raw) {
    const now = Date.now();
    if (!lastGloveMsg) {
      // glove abhi-abhi connect hua
      gloveProcessor = new CPRProcessor();
      gloveSession.t0 = now;
      gloveSession.depthSum = 0;
      gloveSession.best = 0;
      gloveSession.lowest = 100;
      gloveSession.lastCount = 0;
      stopLocalDemo();
      Feedback.push('good', '🧤 Glove connect ho gaya — LIVE data aa raha hai!');
    }
    lastGloveMsg = now;
    lastMsg = now;

    const processed = gloveProcessor.process(raw, now);
    if (processed.compressionCount > gloveSession.lastCount) {
      gloveSession.lastCount = processed.compressionCount;
      gloveSession.depthSum += gloveProcessor.lastPeak;
    }
    if (processed.compressionCount > 2 && processed.score > 0) {
      gloveSession.best = Math.max(gloveSession.best, processed.score);
      gloveSession.lowest = Math.min(gloveSession.lowest, processed.score);
    }

    onPacket({
      timestamp: now,
      mode: 'live',
      demoMode: false,
      esp32Connected: true,
      raw,
      processed,
      session: {
        duration: Math.floor((now - gloveSession.t0) / 1000),
        totalCompressions: processed.compressionCount,
        avgDepth: processed.compressionCount
          ? +(gloveSession.depthSum / processed.compressionCount).toFixed(1) : 0,
        avgRate: processed.rate,
        bestScore: gloveSession.best,
        lowestScore: gloveSession.lowest === 100 ? 0 : gloveSession.lowest,
      },
    });
  }

  /* ---------- browser wala demo (jab server ka WebSocket na mile) ---------- */
  let localDemoTimer = null;
  let localDemoOn = true;
  const sim = { t0: 0, count: 0, depthSum: 0, best: 0, lowest: 100, lastPeak: false };

  const SCENARIOS = [
    { name: 'good',    depth: 5.5, rate: 110, roll: 2 },
    { name: 'shallow', depth: 3.8, rate: 108, roll: 3 },
    { name: 'deep',    depth: 6.8, rate: 112, roll: 2 },
    { name: 'slow',    depth: 5.4, rate: 88,  roll: 4 },
    { name: 'fast',    depth: 5.2, rate: 132, roll: 3 },
    { name: 'tilted',  depth: 5.5, rate: 110, roll: 18 },
  ];

  function startLocalDemo() {
    if (localDemoTimer || !localDemoOn) return;
    sim.t0 = Date.now();
    Feedback.push('info', 'Demo mode ON (browser simulation)');
    localDemoTimer = setInterval(simTick, 50); // 20 Hz, server jaisa hi
  }

  function stopLocalDemo() {
    if (localDemoTimer) { clearInterval(localDemoTimer); localDemoTimer = null; }
  }

  function simTick() {
    const now = Date.now();
    const elapsed = (now - sim.t0) / 1000;
    const sc = SCENARIOS[Math.floor(elapsed / 12) % SCENARIOS.length];
    const freq = sc.rate / 60;
    const phase = (elapsed * freq) % 1;
    // compression ki shape: neeche dabao, phir recoil
    const shape = Math.pow(Math.max(0, Math.sin(phase * Math.PI)), 1.3);
    const depth = +(sc.depth * shape).toFixed(2);
    const rate = Math.round(sc.rate + Math.sin(elapsed * 0.7) * 2);
    const roll = +(sc.roll + Math.sin(elapsed * 1.3) * 1.5).toFixed(1);
    const pitch = +(3 + Math.cos(elapsed * 1.1) * 1.5).toFixed(1);

    // peak par compression count + session stats
    const atPeak = phase > 0.45 && phase < 0.55;
    if (atPeak && !sim.lastPeak) {
      sim.count++;
      sim.depthSum += sc.depth;
    }
    sim.lastPeak = atPeak;

    const depthScore = scoreFor(sc.depth, 5, 6, 2.5);
    const rateScore = scoreFor(rate, 100, 120, 45);
    const consistency = sc.name === 'good' ? 92 : 68;
    const score = Math.round(depthScore * 0.45 + rateScore * 0.4 + consistency * 0.15);
    if (sim.count > 2) {
      sim.best = Math.max(sim.best, score);
      sim.lowest = Math.min(sim.lowest, score);
    }

    onPacket({
      timestamp: now,
      mode: 'demo',
      demoMode: true,
      esp32Connected: false,
      raw: { accel: {
        x: +(Math.sin(elapsed * 6) * 0.08).toFixed(2),
        y: +(Math.cos(elapsed * 5) * 0.08).toFixed(2),
        z: +(1 + shape * 1.6 - 0.8).toFixed(2),
      } },
      processed: {
        depth, rate,
        angle: { roll, pitch },
        score, depthScore, rateScore, consistencyScore: consistency,
        feedback: {
          depth: depthFb(sc.depth),
          rate: rateFb(rate),
          hand: Math.abs(roll) > 12
            ? { status: 'bad', message: 'Haath seedha rakho — tilt zyada hai' }
            : { status: 'good', message: 'Hand angle sahi hai' },
        },
      },
      session: {
        duration: Math.floor(elapsed),
        totalCompressions: sim.count,
        avgDepth: sim.count ? +(sim.depthSum / sim.count).toFixed(1) : 0,
        avgRate: rate,
        bestScore: sim.best,
        lowestScore: sim.lowest === 100 ? 0 : sim.lowest,
      },
    });
    lastMsg = now;
  }

  function scoreFor(v, lo, hi, spread) {
    if (v >= lo && v <= hi) return 100;
    const d = v < lo ? lo - v : v - hi;
    return Math.max(0, Math.round(100 - (d / spread) * 100));
  }
  function depthFb(d) {
    if (d < 4.5) return { status: 'bad', message: 'Push harder! Too shallow' };
    if (d > 6.5) return { status: 'bad', message: 'Too deep! Rib injury risk' };
    if (d >= 5 && d <= 6) return { status: 'good', message: 'Perfect depth! Aise hi dabao' };
    return { status: 'warn', message: d < 5 ? 'Thoda aur dabao' : 'Thoda halka dabao' };
  }
  function rateFb(r) {
    if (r < 90) return { status: 'bad', message: 'Bahut slow hai — speed badhao' };
    if (r > 130) return { status: 'bad', message: 'Bahut fast hai — slow karo' };
    if (r >= 100 && r <= 120) return { status: 'good', message: 'Perfect rhythm! Keep going!' };
    return { status: 'warn', message: r < 100 ? 'Thoda speed badhao' : 'Thoda slow karo' };
  }

  function checkLink() {
    if (localDemoTimer) return; // browser demo chal raha hai, offline mat dikhao
    if (lastGloveMsg && Date.now() - lastGloveMsg < 4000) return; // glove live hai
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
    // browser wala demo chal raha ho to button wahi on/off karega
    if (!wsEverConnected) {
      localDemoOn = !localDemoOn;
      demoOn = localDemoOn;
      if (localDemoOn) startLocalDemo(); else { stopLocalDemo(); setStatus('offline'); }
      paintDemoBtn();
      Feedback.push('info', demoOn ? 'Demo mode ON' : 'Demo mode OFF');
      return;
    }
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
