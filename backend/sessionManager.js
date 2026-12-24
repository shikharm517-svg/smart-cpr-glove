'use strict';

// SessionManager - ek training session ka hisaab rakhta hai
// timer, total compressions, average depth/rate, best aur lowest score
class SessionManager {
  constructor() {
    this.reset();
    this.lastSummary = null;
  }

  reset() {
    this.active = false;
    this.startTime = null;
    this.endTime = null;
    this.totalCompressions = 0;
    this.depthSum = 0;
    this.rateSum = 0;
    this.rateSamples = 0;
    this.bestScore = 0;
    this.lowestScore = 100;
    this.scoresSeen = 0;
  }

  start() {
    this.reset();
    this.active = true;
    this.startTime = Date.now();
  }

  stop() {
    if (!this.active && !this.startTime) return this.getStats();
    this.active = false;
    this.endTime = Date.now();
    this.lastSummary = this.getStats();
    return this.lastSummary;
  }

  recordCompression(peakDepthCm) {
    if (!this.active) return;
    this.totalCompressions++;
    this.depthSum += peakDepthCm;
  }

  recordSample(cpm, score) {
    if (!this.active) return;
    this.rateSum += cpm;
    this.rateSamples++;
    if (this.totalCompressions > 0 || score > 0) {
      this.scoresSeen++;
      if (score > this.bestScore) this.bestScore = score;
      if (score < this.lowestScore) this.lowestScore = score;
    }
  }

  getStats() {
    const now = Date.now();
    const end = this.endTime || now;
    const duration = this.startTime ? Math.max(0, Math.floor((end - this.startTime) / 1000)) : 0;
    return {
      active: this.active,
      duration,
      totalCompressions: this.totalCompressions,
      avgDepth: this.totalCompressions ? +(this.depthSum / this.totalCompressions).toFixed(1) : 0,
      avgRate: this.rateSamples ? Math.round(this.rateSum / this.rateSamples) : 0,
      bestScore: this.scoresSeen ? this.bestScore : 0,
      lowestScore: this.scoresSeen ? this.lowestScore : 0,
    };
  }
}

module.exports = SessionManager;
