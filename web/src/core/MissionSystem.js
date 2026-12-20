/**
 * Sistema ligero de exploración de hitos reales de Calama.
 * Deduplica nombres repetidos en OSM (ej. sedes Cobreloa / dinosaurios) y detecta
 * cuando el jugador se acerca a menos de `discoverRadius` metros de cada hito.
 */

export class MissionSystem {
  constructor(landmarks = [], opts = {}) {
    this.discoverRadius = opts.discoverRadius ?? 60;
    this.targets = [];
    this.discovered = new Set();

    const seenNames = new Set();
    for (const lm of landmarks || []) {
      const name = String(lm?.name || '').trim();
      if (!name || seenNames.has(name)) continue;
      seenNames.add(name);
      this.targets.push({
        name,
        kind: lm.kind || 'landmark',
        x: Number(lm.cx) || 0,
        z: Number(lm.cz) || 0,
      });
    }

    if (Array.isArray(opts.initialDiscovered)) {
      this.restore(opts.initialDiscovered);
    }
  }

  get totalCount() {
    return this.targets.length;
  }

  get discoveredCount() {
    return this.discovered.size;
  }

  getDiscoveredList() {
    return [...this.discovered];
  }

  restore(names = []) {
    const valid = new Set(this.targets.map((t) => t.name));
    this.discovered.clear();
    for (const n of names || []) {
      if (valid.has(n)) this.discovered.add(n);
    }
  }

  reset() {
    this.discovered.clear();
  }

  checkProximity(x, z) {
    const newlyDiscovered = [];
    const r2 = this.discoverRadius * this.discoverRadius;
    for (const target of this.targets) {
      if (this.discovered.has(target.name)) continue;
      const dx = x - target.x;
      const dz = z - target.z;
      if (dx * dx + dz * dz <= r2) {
        this.discovered.add(target.name);
        newlyDiscovered.push(target);
      }
    }
    return newlyDiscovered;
  }

  getNextNearest(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const target of this.targets) {
      if (this.discovered.has(target.name)) continue;
      const d = Math.hypot(x - target.x, z - target.z);
      if (d < bestD) {
        bestD = d;
        best = { ...target, distance: Math.round(d) };
      }
    }
    return best;
  }
}
