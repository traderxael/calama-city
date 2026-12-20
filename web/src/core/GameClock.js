/**
 * Reloj y calendario dinámico de Calama City.
 * Permite ciclo solar continuo (0..24h), días de 1..30 y meses (cada mes dispara terremoto).
 * Soporta aceleración 1x / 10x / 30x y salto manual de hora o mes.
 */

export class GameClock {
  constructor(opts = {}) {
    this.hour = Number.isFinite(opts.hour) ? opts.hour : 10.5; // 10:30 AM Atacama
    this.day = Number.isInteger(opts.day) && opts.day >= 1 ? opts.day : 1;
    this.month = Number.isInteger(opts.month) && opts.month >= 1 ? opts.month : 1;
    this.daysPerMonth = opts.daysPerMonth ?? 30;
    // A 1x: 1 día de juego = 60s reales (2.5s por hora); a 30x: 1 día = 2s (1 mes = 60s)
    this.baseHoursPerRealSec = opts.baseHoursPerRealSec ?? (24 / 60);
    this.speedMultiplier = opts.speedMultiplier ?? 1;
    this.onNewMonth = typeof opts.onNewMonth === 'function' ? opts.onNewMonth : null;
  }

  setSpeed(mult) {
    this.speedMultiplier = Math.max(0, Number(mult) || 0);
    return this.speedMultiplier;
  }

  advanceHours(dh) {
    this.hour += dh;
    let rolledMonths = 0;
    while (this.hour >= 24) {
      this.hour -= 24;
      this.day += 1;
      if (this.day > this.daysPerMonth) {
        this.day = 1;
        this.month += 1;
        rolledMonths += 1;
        if (this.onNewMonth) this.onNewMonth(this.month);
      }
    }
    while (this.hour < 0) {
      this.hour += 24;
    }
    return rolledMonths;
  }

  advanceToNextMonth() {
    this.day = this.daysPerMonth;
    this.hour = 23.95;
    return this.advanceHours(0.1);
  }

  update(dt) {
    if (dt <= 0 || this.speedMultiplier <= 0) return 0;
    return this.advanceHours(dt * this.baseHoursPerRealSec * this.speedMultiplier);
  }

  get sunElevation() {
    // 06:00 amanecer (0), 12:30 cenit (+1), 19:00 atardecer (0), 00:30 medianoche (-1)
    return Math.sin(((this.hour - 6) / 24) * Math.PI * 2);
  }

  get isNight() {
    return this.hour >= 19.2 || this.hour < 6.0;
  }

  get isTwilight() {
    return (this.hour >= 5.5 && this.hour < 7.2) || (this.hour >= 17.5 && this.hour < 19.6);
  }

  get isAfternoonWind() {
    return this.hour >= 13.0 && this.hour <= 20.5;
  }

  get isShiftChange() {
    return (this.hour >= 7.0 && this.hour <= 9.0) || (this.hour >= 19.0 && this.hour <= 21.0);
  }

  get daysUntilQuake() {
    return Math.max(0, this.daysPerMonth - this.day + 1);
  }

  formatTime() {
    const h = Math.floor(this.hour) % 24;
    const m = Math.floor((this.hour - Math.floor(this.hour)) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  formatDate() {
    return `Día ${this.day} · Mes ${this.month}`;
  }

  getPeriodLabel() {
    if (this.hour >= 5.5 && this.hour < 7.5) return 'Amanecer Andino';
    if (this.hour >= 7.5 && this.hour < 17.5) return 'Día Atacama';
    if (this.hour >= 17.5 && this.hour < 19.5) return 'Atardecer Cobrizo';
    return 'Noche Estrellada';
  }

  serialize() {
    return {
      hour: Number(this.hour.toFixed(3)),
      day: this.day,
      month: this.month,
    };
  }
}
