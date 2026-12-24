// Browser version — backend/cprProcessor.js ka hi logic, taaki glove ka data
// seedha website par process ho jaye (Vercel par server processing nahi hoti)

// CPRProcessor
// Glove se raw IMU data aata hai { accel:{x,y,z}, gyro:{x,y,z} }
// (accel g me, gyro deg/s me) aur ye class usse CPR metrics banati hai -
// depth, rate, compression count, hand angle, score aur feedback.
//
// Approach roughly ye hai:
//  - gravity ka baseline slow low-pass se track karte hain
//  - vertical acceleration ko double integrate karke depth nikalta hai,
//    beech me leak lagaya hai warna value drift kar jati hai
//  - compression counting peak detection se (press > 1.5cm, release < 1cm)
//  - rate ke liye last 60 sec ke compressions count karte hain
//  - roll/pitch complementary filter se (gyro fast hai, accel stable)
//  - score AHA guidelines ke against: depth 5-6cm, rate 100-120/min

const G = 9.81;
const DEG = 180 / Math.PI;

// ye gain demo data par trial-error karke set kiya tha, real glove par
// phir se calibrate karna pad sakta hai
const DEPTH_GAIN = 1.10;
// peak detection raw depth par hi chalti hai, display ke liye halki smoothing
const DISPLAY_SMOOTH = 0.6;
// start ke 2 sec ignore karo, filter settle hone do
const WARMUP_MS = 2000;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

class CPRProcessor {
  constructor() {
    this.onCompression = null; // function(peakDepthCm, timestampMs)
    this._resetFilters();
    this.reset();
  }

  // filter / calibration state — NOT cleared by reset(), so RESET never
  // causes a settling transient
  _resetFilters() {
    this.baseline = 1.0;    // nominal 1g for a z-up glove; slow LP corrects the rest
    this.vel = 0;           // vertical velocity, m/s (downward positive)
    this.pos = 0;           // vertical position, m (downward positive)
    this.posMean = null;    // slow mean of pos (drift removal)
    this.roll = 0;
    this.pitch = 0;
    this.depthCm = 0;
    this.smoothDepth = 0;
    this.lastTime = null;
    this.warmupUntil = null;
  }

  // counters / scores / session-level state — cleared by RESET
  reset() {
    this.compressionCount = 0;
    this.inCompression = false;
    this.cyclePeak = 0;
    this.compressionTimes = []; // ms timestamps
    this.recentPeaks = [];      // cm

    this.cpm = 0;
    this.isCompressing = false;

    this.depthScore = 0;
    this.rateScore = 0;
    this.consistencyScore = 100;
    this.score = 0;
    this.lastPeak = 0;

    this.feedback = {
      depth: { status: 'idle', message: 'Start compressions…' },
      rate:  { status: 'idle', message: '—' },
      hand:  { status: 'good', message: 'Hand position correct' },
    };
  }

  process(raw, nowMs) {
    const dt = this.lastTime == null ? 0.02
      : Math.min(Math.max((nowMs - this.lastTime) / 1000, 0.001), 0.1);
    this.lastTime = nowMs;

    const ax = raw.accel.x, ay = raw.accel.y, az = raw.accel.z;

    // ---- 1. gravity baseline + dynamic vertical acceleration ----
    if (this.baseline === null) this.baseline = az;
    this.baseline += (az - this.baseline) * 0.02;
    const aDown = (this.baseline - az) * G; // m/s^2, downward positive

    // ---- 2. double integration with leak (drift control) ----
    this.vel += aDown * dt;
    this.vel *= Math.exp(-dt / 0.30);
    this.pos += this.vel * dt;
    if (this.posMean === null) this.posMean = this.pos;
    this.posMean += (this.pos - this.posMean) * 0.02;

    // full peak-to-trough excursion ~= compression depth
    let depth = (this.posMean - this.pos) * 200 * DEPTH_GAIN;
    depth = clamp(depth, 0, 12);
    if (this.warmupUntil === null) this.warmupUntil = nowMs + WARMUP_MS;
    this.depthCm = depth;
    this.smoothDepth += (depth - this.smoothDepth) * DISPLAY_SMOOTH;

    // ---- 3. orientation: complementary filter (gyro + accel) ----
    const rollAcc = Math.atan2(ay, az) * DEG;
    const pitchAcc = Math.atan2(-ax, Math.sqrt(ay * ay + az * az)) * DEG;
    this.roll += raw.gyro.x * dt;
    this.pitch += raw.gyro.y * dt;
    this.roll = 0.94 * this.roll + 0.06 * rollAcc;
    this.pitch = 0.94 * this.pitch + 0.06 * pitchAcc;

    // ---- 4. compression peak detection (on raw integrated depth) ----
    const d = depth;
    if (!this.inCompression && d > 1.5) {
      this.inCompression = true;
      this.cyclePeak = d;
    }
    if (this.inCompression) {
      // during warm-up don't latch transient maxima
      if (nowMs < this.warmupUntil) this.cyclePeak = d;
      else if (d > this.cyclePeak) this.cyclePeak = d;
      if (d < 1.0) {
        this.inCompression = false;
        if (this.cyclePeak >= 2.0 && nowMs >= this.warmupUntil) {
          this._registerCompression(this.cyclePeak, nowMs);
        }
        this.cyclePeak = 0;
      }
    }
    this.isCompressing = d > 1.0;

    // ---- 5. CPM over sliding 60 s window ----
    const WINDOW = 60000;
    while (this.compressionTimes.length && nowMs - this.compressionTimes[0] > WINDOW) {
      this.compressionTimes.shift();
    }
    let instCpm = 0;
    if (this.compressionTimes.length >= 2) {
      const spanS = (this.compressionTimes[this.compressionTimes.length - 1] -
                     this.compressionTimes[0]) / 1000;
      if (spanS > 0.5) instCpm = (this.compressionTimes.length - 1) / spanS * 60;
    }
    const rate = this.compressionTimes.length ? 0.25 : 0.05;
    this.cpm += (instCpm - this.cpm) * rate;

    // ---- 6. scores + feedback ----
    this._updateScores();
    this._updateFeedback(nowMs);

    return this.snapshot(raw);
  }

  _registerCompression(peak, nowMs) {
    this.compressionCount++;
    this.lastPeak = peak;
    this.compressionTimes.push(nowMs);
    this.recentPeaks.push(peak);
    if (this.recentPeaks.length > 20) this.recentPeaks.shift();
    if (typeof this.onCompression === 'function') this.onCompression(peak, nowMs);
  }

  _updateScores() {
    const p = this.lastPeak;
    this.depthScore = p > 0 ? clamp(Math.round(100 - Math.abs(p - 5.5) * 22), 0, 100) : 0;
    this.rateScore = this.compressionTimes.length >= 2
      ? clamp(Math.round(100 - Math.abs(this.cpm - 110) * 2), 0, 100) : 0;

    if (this.recentPeaks.length >= 3) {
      const n = Math.min(10, this.recentPeaks.length);
      const arr = this.recentPeaks.slice(-n);
      const mean = arr.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(arr.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n);
      this.consistencyScore = clamp(Math.round(100 - sd * 28), 0, 100);
    } else {
      this.consistencyScore = 100;
    }

    this.score = this.compressionCount === 0 ? 0
      : Math.round(0.4 * this.depthScore + 0.35 * this.rateScore + 0.25 * this.consistencyScore);
  }

  _updateFeedback(nowMs) {
    const n = this.compressionTimes.length;
    const idle = n === 0 || (nowMs - this.compressionTimes[n - 1] > 4000);

    // depth feedback (live cycle peak while pressing, last peak otherwise)
    if (this.compressionCount === 0 && idle) {
      this.feedback.depth = { status: 'idle', message: 'Start compressions…' };
    } else if (!idle || this.inCompression) {
      const p = this.inCompression ? this.cyclePeak : this.lastPeak;
      if (p < 4)       this.feedback.depth = { status: 'bad',  message: 'Push harder! Too shallow' };
      else if (p < 5)  this.feedback.depth = { status: 'warn', message: 'Thoda aur zor lagao' };
      else if (p <= 6) this.feedback.depth = { status: 'good', message: 'Perfect depth!' };
      else if (p <= 7) this.feedback.depth = { status: 'warn', message: 'Thoda halka dabao' };
      else             this.feedback.depth = { status: 'bad',  message: 'Too deep! Rib injury risk' };
    }

    // rate feedback
    if (n < 2) {
      this.feedback.rate = { status: 'idle', message: '—' };
    } else {
      const c = this.cpm;
      if (c < 80)       this.feedback.rate = { status: 'bad',  message: 'Rate bahut slow hai, speed badhao' };
      else if (c < 100) this.feedback.rate = { status: 'warn', message: 'Thoda speed badhao' };
      else if (c <= 120) this.feedback.rate = { status: 'good', message: 'Perfect rhythm! Keep going!' };
      else if (c <= 140) this.feedback.rate = { status: 'warn', message: 'Thoda slow karo' };
      else              this.feedback.rate = { status: 'bad',  message: 'Bahut tez! Slow down' };
    }

    // hand angle feedback
    const tilt = Math.max(Math.abs(this.roll), Math.abs(this.pitch));
    if (tilt > 15)      this.feedback.hand = { status: 'bad',  message: 'Haath seedha rakho!' };
    else if (tilt > 8)  this.feedback.hand = { status: 'warn', message: 'Hand angle thoda theek karo' };
    else                this.feedback.hand = { status: 'good', message: 'Hand position correct' };
  }

  snapshot() {
    return {
      depth: +this.smoothDepth.toFixed(1),
      rate: Math.round(this.cpm),
      compressionCount: this.compressionCount,
      angle: { roll: +this.roll.toFixed(1), pitch: +this.pitch.toFixed(1) },
      isCompressing: this.isCompressing,
      score: this.score,
      depthScore: this.depthScore,
      rateScore: this.rateScore,
      consistencyScore: this.consistencyScore,
      feedback: JSON.parse(JSON.stringify(this.feedback)),
    };
  }
}

window.CPRProcessor = CPRProcessor;
