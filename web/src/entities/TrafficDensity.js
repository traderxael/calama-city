/**
 * Ritmo urbano de Calama según la hora del juego: densidad vehicular y
 * peatonal simuladas ("en vivo" por reloj chileno, sin APIs de tráfico).
 * - Ciudad: calma de madrugada, mañana y punta de tarde.
 * - Ruta minera: pulsos en los cambios de turno (07:00 y 19:00 aprox).
 */

function normHour(hour) {
  const h = Number.isFinite(hour) ? hour : 10.5;
  return ((h % 24) + 24) % 24;
}

function bump(h, center, width) {
  let d = Math.abs(h - center);
  d = Math.min(d, 24 - d);
  return Math.exp(-(d * d) / (2 * width * width));
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function densityAt(hour, zone = 'city') {
  const h = normHour(hour);
  if (zone === 'route') {
    return clamp01(
      0.06 +
        0.72 * bump(h, 7.0, 1.4) +
        0.72 * bump(h, 19.0, 1.4) +
        0.2 * bump(h, 13.0, 2.5),
    );
  }
  return clamp01(
    0.1 +
      0.5 * bump(h, 7.8, 1.2) +
      0.34 * bump(h, 12.8, 2.0) +
      0.62 * bump(h, 18.4, 1.7),
  );
}

export function pedDensityAt(hour) {
  const h = normHour(hour);
  return clamp01(
    0.06 +
      0.55 * bump(h, 13.0, 2.4) +
      0.62 * bump(h, 18.5, 1.8) +
      0.3 * bump(h, 8.0, 1.5),
  );
}

/** Ventanas de cambio de turno minero (entrada/salida de faena). */
export function isShiftWindow(hour) {
  const h = normHour(hour);
  return (h >= 6.7 && h <= 8.7) || (h >= 18.7 && h <= 20.7);
}
