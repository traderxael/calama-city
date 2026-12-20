/**
 * Sistema de audio procedural sin dependencias externas (Web Audio API).
 * Sintetiza:
 * - Motor del vehículo modulado por velocidad/RPM
 * - Chirrido de frenado / freno de mano
 * - Claxon urbano (KeyH)
 * - Pasos suaves al caminar/correr
 * - Brisa sutil del desierto de Atacama
 * - Campanilla al descubrir un hito real de Calama
 *
 * En entornos sin AudioContext (ej. Node.js tests) opera como no-op seguro.
 */

export class AudioSystem {
  constructor(opts = {}) {
    this.AudioCtx = opts.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null;
    this.muted = Boolean(opts.muted);
    this.volume = typeof opts.volume === 'number' ? Math.max(0, Math.min(1, opts.volume)) : 0.6;
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.windGain = null;
    this.brakeGain = null;
    this.initialized = false;
    this.stepAccum = 0;
  }

  unlock() {
    if (this.initialized || !this.AudioCtx) return false;
    try {
      this.ctx = new this.AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Buffer de ruido blanco reutilizable para brisa del desierto y frenos
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // 1. Ambiente urbano / brisa de Atacama
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 0.7;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.035;
      windSrc.connect(windFilter).connect(this.windGain).connect(this.masterGain);
      windSrc.start();

      // 2. Motor del vehículo (sierra filtrada + sub-armónico)
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 52;
      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 26;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 180;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain).connect(this.masterGain);
      this.engineOsc.start();
      this.engineSubOsc.start();

      // 3. Frenado / neumático sobre asfalto
      const brakeSrc = this.ctx.createBufferSource();
      brakeSrc.buffer = noiseBuf;
      brakeSrc.loop = true;
      const brakeFilter = this.ctx.createBiquadFilter();
      brakeFilter.type = 'bandpass';
      brakeFilter.frequency.value = 1450;
      brakeFilter.Q.value = 3.2;
      this.brakeGain = this.ctx.createGain();
      this.brakeGain.gain.value = 0;
      brakeSrc.connect(brakeFilter).connect(this.brakeGain).connect(this.masterGain);
      brakeSrc.start();

      // 4. Estruendo sísmico grave (terremotos mensuales de Calama)
      this.quakeOsc = this.ctx.createOscillator();
      this.quakeOsc.type = 'sawtooth';
      this.quakeOsc.frequency.value = 34;
      this.quakeFilter = this.ctx.createBiquadFilter();
      this.quakeFilter.type = 'lowpass';
      this.quakeFilter.frequency.value = 82;
      this.quakeGain = this.ctx.createGain();
      this.quakeGain.gain.value = 0;
      this.quakeOsc.connect(this.quakeFilter).connect(this.quakeGain).connect(this.masterGain);
      this.quakeOsc.start();

      this.initialized = true;
      return true;
    } catch {
      this.initialized = false;
      return false;
    }
  }

  resumeIfSuspended() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
    return this.volume;
  }

  update(dt, state = {}) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const inVehicle = Boolean(state.inVehicle);
    const speed = Math.abs(state.speed || 0);
    const braking = Boolean(state.braking);
    const quake = Math.max(0, Math.min(1, Number(state.quakeIntensity) || 0));

    if (this.quakeGain && this.quakeOsc) {
      this.quakeGain.gain.setTargetAtTime(quake * 0.24, now, 0.08);
      this.quakeOsc.frequency.setTargetAtTime(26 + quake * 18, now, 0.12);
    }

    if (inVehicle) {
      const norm = Math.min(1, speed / 34);
      const gearMod = (norm * 4) % 1;
      const rpmFreq = 50 + norm * 88 + gearMod * 26;
      this.engineOsc.frequency.setTargetAtTime(rpmFreq, now, 0.06);
      this.engineSubOsc.frequency.setTargetAtTime(rpmFreq * 0.5, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(165 + norm * 520, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.055 + norm * 0.06, now, 0.08);
      this.brakeGain.gain.setTargetAtTime(braking && speed > 4.5 ? 0.055 : 0, now, 0.04);
      this.windGain.gain.setTargetAtTime(0.03 + norm * 0.06, now, 0.1);
      this.stepAccum = 0;
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.brakeGain.gain.setTargetAtTime(0, now, 0.05);
      this.windGain.gain.setTargetAtTime(0.035, now, 0.2);

      // Pasos suaves al caminar/correr sobre el suelo
      if (speed > 0.6 && (state.y || 0) <= 0.08) {
        const interval = speed > 6.5 ? 0.28 : 0.44;
        this.stepAccum += dt;
        if (this.stepAccum >= interval) {
          this.stepAccum = 0;
          this._playFootstep(speed > 6.5);
        }
      } else {
        this.stepAccum = 0;
      }
    }
  }

  _playFootstep(running = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(running ? 110 : 88, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);
    gain.gain.setValueAtTime(running ? 0.045 : 0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playHorn() {
    if (!this.initialized) this.unlock();
    this.resumeIfSuspended();
    if (!this.initialized || !this.ctx || this.muted) return false;
    const now = this.ctx.currentTime;
    // Claxon bitonal típico de camioneta/colectivo
    for (const freq of [392, 493.88]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.02);
      gain.gain.setValueAtTime(0.065, now + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.36);
    }
    return true;
  }

  playDiscoveryChime() {
    if (!this.initialized || !this.ctx || this.muted) return false;
    this.resumeIfSuspended();
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
    return true;
  }

  playQuakeAlert() {
    if (!this.initialized || !this.ctx || this.muted) return false;
    this.resumeIfSuspended();
    const now = this.ctx.currentTime;
    // Alerta bitonal tipo SENAPRED
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.32;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 880 : 660, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.27);
    }
    return true;
  }

  playCashChime() {
    if (!this.initialized || !this.ctx || this.muted) return false;
    this.resumeIfSuspended();
    const now = this.ctx.currentTime;
    [659.25, 987.77, 1318.5].forEach((freq, idx) => {
      const t = now + idx * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
    return true;
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
