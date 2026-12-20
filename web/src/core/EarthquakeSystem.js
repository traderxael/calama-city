/**
 * Sistema sísmico mensual de Calama (Norte Grande de Chile).
 * Cada mes del juego dispara un sismo realista con envolvente Onda P -> Onda S -> réplica,
 * parámetros (magnitud Richter, profundidad, epicentro local) e historial persistente.
 */

const EPICENTERS = [
  '7 km al SE de Calama',
  '12 km al NE rumbo a Chuquicamata',
  '18 km al E sector Topáter',
  '24 km al NO Precordillera El Loa',
  '9 km al S sector Parque El Loa',
  '15 km al N cercanías Ministro Hales',
];

export class EarthquakeSystem {
  constructor(opts = {}) {
    this.active = false;
    this.elapsed = 0;
    this.duration = 11.5;
    this.intensity = 0;
    this.current = null;
    this.history = Array.isArray(opts.history) ? opts.history.slice(0, 12) : [];
    this.onQuakeStart = typeof opts.onQuakeStart === 'function' ? opts.onQuakeStart : null;
    this.onQuakeEnd = typeof opts.onQuakeEnd === 'function' ? opts.onQuakeEnd : null;
  }

  trigger(month = 1, day = 1, customMagnitude = null) {
    const seed = Math.abs(month * 7 + day * 13 + this.history.length * 3);
    const mag = customMagnitude ?? Number((5.6 + ((seed * 37) % 25) * 0.1).toFixed(1)); // 5.6 - 8.0
    const depthKm = 24 + ((seed * 19) % 88);
    const epicenter = EPICENTERS[seed % EPICENTERS.length];
    this.duration = mag >= 7.0 ? 14.0 : 10.5;
    this.elapsed = 0;
    this.active = true;
    this.current = {
      magnitude: mag,
      depthKm,
      epicenter,
      month,
      day,
      tsunami: 'SHOA descarta tsunami (ciudad interior)',
    };
    this.history.unshift(this.current);
    if (this.history.length > 12) this.history.length = 12;
    if (this.onQuakeStart) this.onQuakeStart(this.current);
    return this.current;
  }

  update(dt) {
    if (!this.active) {
      return {
        active: false,
        intensity: 0,
        phase: 'calm',
        shakeX: 0,
        shakeY: 0,
        shakeRoll: 0,
        dustBoost: 0,
        event: null,
      };
    }

    this.elapsed += Math.max(0, dt);
    const t = this.elapsed / this.duration;

    if (t >= 1) {
      const ended = this.current;
      this.active = false;
      this.intensity = 0;
      this.current = null;
      if (this.onQuakeEnd) this.onQuakeEnd(ended);
      return {
        active: false,
        intensity: 0,
        phase: 'calm',
        shakeX: 0,
        shakeY: 0,
        shakeRoll: 0,
        dustBoost: 0,
        event: null,
      };
    }

    // Envolvente realista: Onda P (0-0.18), Onda S intensa (0.18-0.62), réplica/cola (0.62-1.0)
    const magFactor = Math.max(0.45, Math.min(1.4, ((this.current?.magnitude || 6.2) - 4.8) / 2.6));
    let env = 0;
    let phase = 'P';
    if (t < 0.18) {
      env = (t / 0.18) * 0.35;
      phase = 'Onda P';
    } else if (t < 0.62) {
      const p = (t - 0.18) / 0.44;
      env = 0.65 + 0.35 * Math.sin(p * Math.PI);
      phase = 'Onda S';
    } else {
      const p = (t - 0.62) / 0.38;
      env = Math.max(0, (1 - p) * 0.55 + Math.sin(p * Math.PI * 3) * 0.08 * (1 - p));
      phase = 'Réplica';
    }

    this.intensity = Math.min(1, env * magFactor);
    const e = this.elapsed;
    const shakeX = (Math.sin(e * 37.3) + Math.sin(e * 53.7) * 0.5) * 0.68 * this.intensity;
    const shakeY = (Math.sin(e * 41.9) + Math.cos(e * 29.1) * 0.4) * 0.45 * this.intensity;
    const shakeRoll = Math.sin(e * 23.5) * 0.045 * this.intensity;

    return {
      active: true,
      intensity: this.intensity,
      phase,
      shakeX,
      shakeY,
      shakeRoll,
      dustBoost: this.intensity * 1.8,
      event: this.current,
    };
  }
}
