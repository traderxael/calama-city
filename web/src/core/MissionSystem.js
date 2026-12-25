/**
 * Sistema de exploración de hitos reales de Calama + contratos dinámicos estilo GTA V.
 * - Descubrimiento automático de hitos urbanos, mineros, energía e historia
 * - Contratos activos con recompensa en CLP ($) y baliza 3D en el destino
 */

import { HALES_ACCESS, MIRADOR } from '../world/TerrainNorth.js';

const CONTRACT_TEMPLATES = [
  {
    id: 'turno_hales',
    title: 'Traslado de turno → Mina Ministro Hales',
    targetName: 'Mina Ministro Hales (Codelco)',
    reward: 250000,
    x: HALES_ACCESS.spawnX,
    z: HALES_ACCESS.spawnZ,
  },
  {
    id: 'mirador_chuqui',
    title: 'Inspección Patio 7 → Rajo Chuquicamata',
    targetName: 'Mina Chuquicamata (Rajo Abierto)',
    reward: 420000,
    x: MIRADOR.spawnX,
    z: MIRADOR.spawnZ,
  },
  {
    id: 'express_cobreloa',
    title: 'Express Zorro → Estadio Zorros del Desierto',
    targetName: 'Estadio Zorros del Desierto',
    reward: 120000,
    x: 681,
    z: -229,
  },
  {
    id: 'repuesto_eolico',
    title: 'Repuesto técnico → Parque Eólico Valle de Los Vientos',
    targetName: 'Parque Eólico Valle de Los Vientos',
    reward: 320000,
    x: 3320,
    z: -1450,
  },
  {
    id: 'patrimonio_topater',
    title: 'Ruta histórica → Obelisco Batalla de Topáter',
    targetName: 'Obelisco Batalla de Topáter',
    reward: 180000,
    x: 2595,
    z: 260,
  },
  {
    id: 'emergencia_hospital',
    title: 'Envío prioritario → Hospital del Cobre',
    targetName: 'Hospital del Cobre Salvador Allende Gossens',
    reward: 210000,
    x: 1918,
    z: -965,
  },
];

export class MissionSystem {
  constructor(landmarks = [], opts = {}) {
    this.discoverRadius = opts.discoverRadius ?? 60;
    this.targets = [];
    this.discovered = new Set();
    this.cash = Number.isFinite(opts.cash) ? opts.cash : 50000;
    this.completedContracts = Number.isInteger(opts.completedContracts) ? opts.completedContracts : 0;
    this.activeContractIdx = Number.isInteger(opts.activeContractIdx) ? opts.activeContractIdx % CONTRACT_TEMPLATES.length : 0;

    const seenNames = new Set();
    for (const lm of landmarks || []) {
      const name = String(lm?.name || '').trim();
      if (!name || seenNames.has(name)) continue;
      seenNames.add(name);
      this.targets.push({
        name,
        kind: lm.kind || 'landmark',
        category: lm.category || 'hito',
        x: Number(lm.spawnX ?? lm.cx) || 0,
        z: Number(lm.spawnZ ?? lm.cz) || 0,
        radius: lm.kind === 'chuquicamata' || lm.kind === 'ministro_hales' ? 180 : this.discoverRadius,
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

  get activeContract() {
    return CONTRACT_TEMPLATES[this.activeContractIdx % CONTRACT_TEMPLATES.length];
  }

  cycleContract() {
    this.activeContractIdx = (this.activeContractIdx + 1) % CONTRACT_TEMPLATES.length;
    return this.activeContract;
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
    this.cash = 50000;
    this.completedContracts = 0;
    this.activeContractIdx = 0;
  }

  checkProximity(x, z) {
    const newlyDiscovered = [];
    for (const target of this.targets) {
      if (this.discovered.has(target.name)) continue;
      const r = target.radius ?? this.discoverRadius;
      const dx = x - target.x;
      const dz = z - target.z;
      if (dx * dx + dz * dz <= r * r) {
        this.discovered.add(target.name);
        this.cash += 35000;
        newlyDiscovered.push(target);
      }
    }
    return newlyDiscovered;
  }

  checkContractCompletion(x, z) {
    const c = this.activeContract;
    if (!c) return null;
    const dist = Math.hypot(x - c.x, z - c.z);
    if (dist <= 68) {
      this.cash += c.reward;
      this.completedContracts += 1;
      const finished = c;
      this.activeContractIdx = (this.activeContractIdx + 1) % CONTRACT_TEMPLATES.length;
      return finished;
    }
    return null;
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
