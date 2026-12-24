'use strict';

// DemoDataGenerator
// Jab glove connect nahi hota tab ye fake CPR data banata hai, bilkul
// waisa hi format jaisa ESP32 bhejta hai, taaki dashboard demo me bhi
// live lage. Har 8-13 sec me mode badalta hai - mostly sahi CPR, beech
// beech me shallow/deep/slow/fast/tilted taaki warnings bhi dikhen.
//
// Trick ye hai ki pehle depth ki waveform banate hain, phir uska 2nd
// derivative leke acceleration nikalte hain. Processor usi ko wapas
// integrate karke depth recover kar leta hai, to numbers realistic aate hain.
class DemoDataGenerator {
  constructor() {
    this.t = 0;
    this.phase = 0;
    this.modeIdx = 0;
    this.modeTime = 0;
    this.mode = 'good';
    this.modes = ['good', 'good', 'shallow', 'good', 'fast', 'good',
                  'deep', 'good', 'slow', 'good', 'tilt', 'good'];

    // current (smoothed) params
    this.depthCm = 5.4;
    this.cpm = 112;
    this.rollBase = 0;
    this.pitchBase = 0;
    // targets
    this.tDepth = 5.4; this.tCpm = 112; this.tRoll = 0; this.tPitch = 0;

    this.jitter = 0;
    this.prevRoll = 0;
    this.prevPitch = 0;
    this._applyMode();
  }

  _applyMode() {
    const m = this.modes[this.modeIdx];
    switch (m) {
      case 'good':    this.tDepth = 5.4; this.tCpm = 112; this.tRoll = 0;  this.tPitch = 0;  break;
      case 'shallow': this.tDepth = 3.4; this.tCpm = 108; this.tRoll = 2;  this.tPitch = -2; break;
      case 'deep':    this.tDepth = 7.1; this.tCpm = 115; this.tRoll = -2; this.tPitch = 3;  break;
      case 'slow':    this.tDepth = 5.5; this.tCpm = 84;  this.tRoll = 1;  this.tPitch = 1;  break;
      case 'fast':    this.tDepth = 5.2; this.tCpm = 138; this.tRoll = -1; this.tPitch = 2;  break;
      case 'tilt':    this.tDepth = 5.6; this.tCpm = 110; this.tRoll = 19; this.tPitch = -6; break;
    }
    this.mode = m;
  }

  next(dt) {
    this.t += dt;
    this.modeTime += dt;
    if (this.modeTime > 8 + Math.random() * 5) {
      this.modeTime = 0;
      this.modeIdx = (this.modeIdx + 1) % this.modes.length;
      this._applyMode();
    }

    // smooth transitions between modes
    const k = Math.min(1, dt * 1.6);
    this.depthCm  += (this.tDepth - this.depthCm) * k;
    this.cpm      += (this.tCpm - this.cpm) * k;
    this.rollBase  += (this.tRoll - this.rollBase) * k;
    this.pitchBase += (this.tPitch - this.pitchBase) * k;

    // slow random-walk jitter on depth for realism
    this.jitter += (Math.random() - 0.5) * 0.12;
    this.jitter *= 0.995;
    this.jitter = Math.max(-0.5, Math.min(0.5, this.jitter));

    const f = this.cpm / 60;
    const w = 2 * Math.PI * f;
    this.phase += w * dt;

    const D = Math.max(0.5, this.depthCm + this.jitter) / 100; // metres

    // hand wobble -> roll/pitch angles (degrees)
    const roll = this.rollBase + Math.sin(this.t * 1.7) * 2.2 + Math.sin(this.t * 4.3) * 0.7;
    const pitch = this.pitchBase + Math.cos(this.t * 1.3) * 1.8;

    // vertical acceleration = analytic 2nd derivative of depth waveform
    const aDown = (D * w * w * Math.cos(this.phase)) / 2; // m/s^2, downward +
    let az = 1 - aDown / 9.81;

    // tilt the gravity vector (g units)
    const r = roll * Math.PI / 180, p = pitch * Math.PI / 180;
    const ax = -Math.sin(p) + (Math.random() - 0.5) * 0.02;
    const ay = Math.sin(r) * Math.cos(p) + (Math.random() - 0.5) * 0.02;
    az = az * Math.cos(r) * Math.cos(p) + (Math.random() - 0.5) * 0.02;

    // gyro = d(angle)/dt (deg/s) + noise
    const gx = (roll - this.prevRoll) / dt + (Math.random() - 0.5) * 6;
    const gy = (pitch - this.prevPitch) / dt + (Math.random() - 0.5) * 6;
    this.prevRoll = roll;
    this.prevPitch = pitch;
    const gz = (Math.random() - 0.5) * 4;

    return {
      accel: { x: +ax.toFixed(3), y: +ay.toFixed(3), z: +az.toFixed(3) },
      gyro:  { x: +gx.toFixed(1), y: +gy.toFixed(1), z: +gz.toFixed(1) },
    };
  }
}

module.exports = DemoDataGenerator;
