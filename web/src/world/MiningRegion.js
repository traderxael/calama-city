import * as BufferGeometryUtils from '../../vendor/BufferGeometryUtils.js';
import { CHUQUI, HALES } from './TerrainNorth.js';

export { CHUQUI, HALES };

/**
 * Región minera y hitos periféricos reales de Calama:
 * - Ruta Minera CH-24 conectando Avenida Balmaceda hacia el norte
 * - Rajo Abierto Chuquicamata (anfiteatro escalonado aterrazado + tortas de estéril + Patio 7 + fundición + camiones CAEX)
 * - Mina Ministro Hales (domo de concentrado + correa cubierta + garita + bancos)
 * - Parque Eólico Valle de Los Vientos (10 aerogeneradores animados)
 * - Obelisco / Memorial Batalla de Topáter (23 de marzo de 1879)
 */

export const EXPANDED_LANDMARKS = [
  {
    kind: 'chuquicamata',
    name: 'Mina Chuquicamata (Rajo Abierto)',
    category: 'mina',
    cx: CHUQUI.cx,
    cz: CHUQUI.cz,
    rx: CHUQUI.rx,
    rz: CHUQUI.rz,
    // Spawn en el Mirador Sur, 180 m al sur del borde real del rajo
    spawnX: CHUQUI.cx,
    spawnZ: CHUQUI.cz + CHUQUI.rz + 180,
  },
  {
    kind: 'ministro_hales',
    name: 'Mina Ministro Hales (Codelco)',
    category: 'mina',
    cx: HALES.cx,
    cz: HALES.cz,
    rx: HALES.rx,
    rz: HALES.rz,
    spawnX: HALES.cx + HALES.rx + 240,
    spawnZ: HALES.cz,
  },
  {
    kind: 'parque_eolico',
    name: 'Parque Eólico Valle de Los Vientos',
    category: 'energia',
    cx: 3550,
    cz: -1450,
    spawnX: 3320,
    spawnZ: -1450,
  },
  {
    kind: 'topater',
    name: 'Obelisco Batalla de Topáter',
    category: 'historia',
    cx: 2650,
    cz: 260,
    spawnX: 2595,
    spawnZ: 260,
  },
];

function colorGeo(THREE, geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
  }
  const c = new THREE.Color(hex);
  const count = g.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function buildCaexTruck(THREE, sharedMat) {
  const g = new THREE.Group();
  const parts = [];
  const addBox = (w, h, d, x, y, z, hex) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    parts.push(colorGeo(THREE, b, hex));
  };
  const addWheel = (r, w, x, y, z) => {
    const cy = new THREE.CylinderGeometry(r, r, w, 10);
    cy.rotateZ(Math.PI * 0.5);
    cy.translate(x, y, z);
    parts.push(colorGeo(THREE, cy, 0x191b1e));
  };
  // Escala inspirada en Komatsu/CAT 13x8x8m (compactada a ~18% extra visual para legibilidad)
  addBox(7.8, 2.2, 13.0, 0, 3.2, 0, 0x2a2d34); // chasis
  addBox(8.6, 4.4, 9.6, 0, 6.2, 1.8, 0xf2b705); // tolva amarilla
  addBox(8.8, 0.9, 1.8, 0, 8.2, -3.2, 0xf2b705); // visera tolva
  addBox(4.0, 2.8, 3.4, -1.6, 6.0, -4.6, 0xf2b705); // cabina
  addBox(3.7, 1.4, 3.55, -1.6, 6.35, -4.6, 0x1c3144); // vidrio
  addBox(7.2, 1.6, 1.0, 0, 4.5, -6.3, 0x1f2226); // parrilla radiador
  addWheel(2.05, 1.5, -3.55, 2.05, -4.1);
  addWheel(2.05, 1.5, 3.55, 2.05, -4.1);
  addWheel(2.05, 2.2, -3.75, 2.05, 3.6);
  addWheel(2.05, 2.2, 3.75, 2.05, 3.6);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  merged.computeBoundingSphere();
  g.add(new THREE.Mesh(merged, sharedMat));
  return g;
}

function buildTerracedPit(THREE, cx, cz, outerRx, outerRz, tiers, maxH, palette) {
  const parts = [];
  // Anillos escalonados desde el borde exterior (torta/berma) hacia el fondo turquesa-cobre
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const rxOut = outerRx * (1.0 - t * 0.62);
    const rzOut = outerRz * (1.0 - t * 0.62);
    const rxIn = Math.max(45, outerRx * (1.0 - (t + 0.08) * 0.64));
    const rzIn = Math.max(35, outerRz * (1.0 - (t + 0.08) * 0.64));
    const clampedH = Math.max(3.5, Math.min(maxH, t < 0.16 ? 12 + (t / 0.16) * (maxH - 12) : maxH * (1 - (t - 0.16) / 0.92)));
    const color = palette[i % palette.length];
    // Anfiteatro hueco escalonado (solo caras exteriores + terraza superior, sin tapas internas)
    const segs = 32;
    const pos = [];
    const nrm = [];
    const col = [];
    const c = new THREE.Color(color);
    const cDark = new THREE.Color(color).multiplyScalar(0.76);
    const pushTri = (ax, ay, az, bx, by, bz, cxp, cyp, czp, clr) => {
      pos.push(ax, ay, az, bx, by, bz, cxp, cyp, czp);
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cxp - ax, vy = cyp - ay, vz = czp - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      for (let k = 0; k < 3; k++) {
        nrm.push(nx, ny, nz);
        col.push(clr.r, clr.g, clr.b);
      }
    };

    const yTop = clampedH;
    const yBase = 0;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const ox0 = cx + Math.cos(a0) * rxOut, oz0 = cz + Math.sin(a0) * rzOut;
      const ox1 = cx + Math.cos(a1) * rxOut, oz1 = cz + Math.sin(a1) * rzOut;
      const ix0 = cx + Math.cos(a0) * rxIn, iz0 = cz + Math.sin(a0) * rzIn;
      const ix1 = cx + Math.cos(a1) * rxIn, iz1 = cz + Math.sin(a1) * rzIn;

      // Cara superior de la terraza (banco)
      pushTri(ox0, yTop, oz0, ox1, yTop, oz1, ix1, yTop, iz1, c);
      pushTri(ox0, yTop, oz0, ix1, yTop, iz1, ix0, yTop, iz0, c);
      // Cara exterior escalonada del banco
      if (i === 0) {
        const slopeX0 = cx + Math.cos(a0) * rxOut * 1.24;
        const slopeZ0 = cz + Math.sin(a0) * rzOut * 1.24;
        const slopeX1 = cx + Math.cos(a1) * rxOut * 1.24;
        const slopeZ1 = cz + Math.sin(a1) * rzOut * 1.24;
        pushTri(slopeX0, yBase, slopeZ0, slopeX1, yBase, slopeZ1, ox1, yTop, oz1, cDark);
        pushTri(slopeX0, yBase, slopeZ0, ox1, yTop, oz1, ox0, yTop, oz0, cDark);
      } else {
        const prevY = Math.max(4, maxH * (1 - Math.max(0, t - 0.16 - 1 / (tiers - 1)) / 0.92));
        if (prevY > yTop) {
          pushTri(ox0, yTop, oz0, ox1, yTop, oz1, ox1, prevY, oz1, cDark);
          pushTri(ox0, yTop, oz0, ox1, prevY, oz1, ox0, prevY, oz0, cDark);
        }
      }
      // Cara interior cayendo al banco siguiente
      if (i === tiers - 1) {
        // Fondo mineral del rajo
        pushTri(ix0, yTop - 1.5, iz0, ix1, yTop - 1.5, iz1, cx, yTop - 1.5, cz, new THREE.Color(0x2d7b74));
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    parts.push(geo);
  }
  return parts;
}

export function buildMiningRegion(THREE, colliderGrid = null) {
  const group = new THREE.Group();
  group.name = 'RegionMineraYPeriferiaCalama';
  const sharedMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

  const staticParts = [];

  // 1. Ruta Minera CH-24 conectando Avenida Balmaceda (1000, -3270) hacia el norte
  const addRoadStrip = (ax, az, bx, bz, width = 18, hex = 0x3b3e45) => {
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const box = new THREE.BoxGeometry(width, 0.12, len);
    box.rotateY(yaw);
    box.translate((ax + bx) * 0.5, 0.04, (az + bz) * 0.5);
    staticParts.push(colorGeo(THREE, box, hex));
    const line = new THREE.BoxGeometry(0.45, 0.15, len - 2);
    line.rotateY(yaw);
    line.translate((ax + bx) * 0.5, 0.05, (az + bz) * 0.5);
    staticParts.push(colorGeo(THREE, line, 0xe8c448));
  };
  addRoadStrip(1005, -3250, 1050, -4240, 20);
  addRoadStrip(1025, -3720, 640, -3760, 15);
  addRoadStrip(2150, -2450, 3360, -1450, 12, 0x8b7355); // camino de ripio Parque Eólico
  addRoadStrip(2000, 260, 2605, 260, 12, 0x555860); // acceso Obelisco Topáter

  // 2. Rajo Abierto Chuquicamata (1050, -4850) — caldera elevada aterrazada visible desde toda la ciudad
  const chuquiPalette = [0xc2996f, 0xb5865a, 0xa2744d, 0x8f6645, 0x7b6550, 0x5e7668, 0x3f8176, 0x2f6c68];
  const chuquiParts = buildTerracedPit(THREE, 1050, -4850, 620, 440, 8, 86, chuquiPalette);
  staticParts.push(...chuquiParts);

  // Tortas de estéril + caseta Mirador Patio 7 + planta concentradora + chimenea histórica
  const addBoxStatic = (w, h, d, x, y, z, hex, rotY = 0) => {
    const b = new THREE.BoxGeometry(w, h, d);
    if (rotY) b.rotateY(rotY);
    b.translate(x, y, z);
    staticParts.push(colorGeo(THREE, b, hex));
  };
  const addCylStatic = (rt, rb, h, segs, x, y, z, hex) => {
    const c = new THREE.CylinderGeometry(rt, rb, h, segs);
    c.translate(x, y, z);
    staticParts.push(colorGeo(THREE, c, hex));
  };

  // Tortas de estéril al oeste/norte de Chuqui
  addCylStatic(110, 270, 118, 10, 310, 59, -5180, 0xaa835c);
  addCylStatic(95, 240, 102, 9, 1740, 51, -5140, 0xb79067);
  addCylStatic(80, 195, 78, 9, 1080, 39, -5620, 0x997352);

  // Mirador Sur + Caseta de Control Patio 7 (al pie del rajo, accesible por Ruta CH-24)
  addBoxStatic(42, 4.5, 16, 1050, 2.25, -4248, 0x545961);
  addBoxStatic(18, 9.5, 10, 1025, 9.25, -4248, 0xd98026);
  addBoxStatic(16, 3.2, 10.4, 1025, 10.8, -4248, 0x203546); // ventanal panorámico Patio 7
  addBoxStatic(22, 6.2, 0.8, 1070, 7.6, -4240, 0xd85322); // letrero Chuquicamata Codelco
  addBoxStatic(0.9, 6, 0.9, 1061, 3, -4240, 0x33373d);
  addBoxStatic(0.9, 6, 0.9, 1079, 3, -4240, 0x33373d);

  // Fundición y chimenea industrial de Chuquicamata
  addBoxStatic(105, 32, 48, 1680, 16, -4450, 0x6c737d);
  addCylStatic(6.5, 11.5, 128, 12, 1710, 64, -4420, 0xc7ccd1);
  addCylStatic(6.9, 7.2, 14, 12, 1710, 118, -4420, 0xd1432a); // franja roja aviación

  // 3. Mina Ministro Hales (Codelco — Sector Loma Negra, 420, -3950)
  const halesPalette = [0xc8a47c, 0xa87d56, 0x866549, 0x6b5c4d, 0x45746e];
  staticParts.push(...buildTerracedPit(THREE, 420, -3950, 215, 165, 5, 42, halesPalette));
  // Icónico domo blanco de concentrado + correa cubierta
  const dome = new THREE.SphereGeometry(42, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  dome.translate(650, 0, -3840);
  staticParts.push(colorGeo(THREE, dome, 0xe8edf2));
  addBoxStatic(210, 7, 6.5, 555, 12, -3840, 0x8a95a0, 0.08);
  addBoxStatic(14, 5, 8, 668, 2.5, -3752, 0xe07a24); // garita acceso Ministro Hales

  // 4. Obelisco / Memorial Batalla de Topáter (2650, 260)
  addCylStatic(24, 26, 0.6, 16, 2650, 0.3, 260, 0xb8a58c); // explanada
  addBoxStatic(10, 3.2, 10, 2650, 2.0, 260, 0x8c7b67); // basamento
  const obelisk = new THREE.CylinderGeometry(0.9, 3.1, 24, 4);
  obelisk.rotateY(Math.PI * 0.25);
  obelisk.translate(2650, 15.6, 260);
  staticParts.push(colorGeo(THREE, obelisk, 0xe2d8ca));
  const obCap = new THREE.ConeGeometry(1.3, 3.2, 4);
  obCap.rotateY(Math.PI * 0.25);
  obCap.translate(2650, 29.2, 260);
  staticParts.push(colorGeo(THREE, obCap, 0xc87a38));
  // Mástil bandera
  addCylStatic(0.18, 0.25, 16, 6, 2634, 8, 260, 0xd8dce0);
  addBoxStatic(4.5, 1.3, 0.2, 2636.3, 15.2, 260, 0xd52b1e);
  addBoxStatic(4.5, 1.3, 0.2, 2636.3, 13.9, 260, 0xffffff);
  addBoxStatic(1.6, 1.3, 0.22, 2634.85, 15.2, 260, 0x0039a6);

  // 5. Torres fijas de los 10 aerogeneradores (Parque Eólico Valle de Los Vientos, 3550, -1450)
  const turbinePositions = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      const tx = 3420 + row * 240 + (col % 2) * 55;
      const tz = -1820 + col * 185;
      turbinePositions.push([tx, tz]);
      addCylStatic(1.4, 2.7, 68, 8, tx, 34, tz, 0xf2f5f8);
      addBoxStatic(4.2, 4.4, 8.6, tx, 69, tz, 0xe5eaef);
    }
  }

  const staticGeo = BufferGeometryUtils.mergeGeometries(staticParts, false);
  staticGeo.computeBoundingSphere();
  const staticMesh = new THREE.Mesh(staticGeo, sharedMat);
  staticMesh.name = 'ComplejosMinerosYPeriferia';
  group.add(staticMesh);

  // Aspas giratorias del Parque Eólico (1 sola geometría reutilizada en 10 rotores)
  const bladeParts = [];
  for (let k = 0; k < 3; k++) {
    const blade = new THREE.BoxGeometry(1.45, 29, 0.55);
    blade.translate(0, 15.2, 0);
    blade.rotateZ((k * Math.PI * 2) / 3);
    bladeParts.push(colorGeo(THREE, blade, 0xf5f8fb));
  }
  const rotorGeo = BufferGeometryUtils.mergeGeometries(bladeParts, false);
  rotorGeo.computeBoundingSphere();
  const rotors = turbinePositions.map(([tx, tz], idx) => {
    const m = new THREE.Mesh(rotorGeo, sharedMat);
    m.position.set(tx - 0.5, 69, tz + 4.8);
    m.rotation.z = idx * 0.7;
    group.add(m);
    return m;
  });

  // 5 Camiones gigantes CAEX circulando por las terrazas de Chuquicamata y Ministro Hales
  const caexOrbits = [
    { cx: 1050, cz: -4850, rx: 470, rz: 335, y: 71, speed: 0.055, angle: 0.0 },
    { cx: 1050, cz: -4850, rx: 380, rz: 270, y: 55, speed: -0.048, angle: 2.1 },
    { cx: 1050, cz: -4850, rx: 300, rz: 210, y: 39, speed: 0.062, angle: 4.0 },
    { cx: 1050, cz: -4850, rx: 560, rz: 395, y: 84, speed: 0.036, angle: 1.1 },
    { cx: 420, cz: -3950, rx: 165, rz: 125, y: 36, speed: 0.075, angle: 0.5 },
  ];
  const caexUnits = caexOrbits.map((orb) => {
    const mesh = buildCaexTruck(THREE, sharedMat);
    group.add(mesh);
    return { ...orb, mesh };
  });

  // Registrar colisiones mínimas de edificios/explanadas accesibles
  if (colliderGrid) {
    colliderGrid.addPolygon([1016, -4253, 1034, -4253, 1034, -4243, 1016, -4243], { kind: 'mine_patio7' });
    colliderGrid.addPolygon([2644, 254, 2656, 254, 2656, 266, 2644, 266], { kind: 'topater_obelisk' });
  }

  // Inicializar posiciones de CAEX
  const update = (dt, windFactor = 1.0) => {
    const rotSpeed = 0.85 * Math.max(0.4, windFactor);
    for (let i = 0; i < rotors.length; i++) {
      rotors[i].rotation.z -= rotSpeed * dt;
    }
    for (let i = 0; i < caexUnits.length; i++) {
      const c = caexUnits[i];
      c.angle += c.speed * dt;
      const nx = c.cx + Math.cos(c.angle) * c.rx;
      const nz = c.cz + Math.sin(c.angle) * c.rz;
      const tx = -Math.sin(c.angle) * c.rx * Math.sign(c.speed);
      const tz = Math.cos(c.angle) * c.rz * Math.sign(c.speed);
      c.mesh.position.set(nx, c.y, nz);
      c.mesh.rotation.y = Math.atan2(-tx, -tz);
    }
  };
  update(0, 1);

  return {
    group,
    update,
    landmarks: EXPANDED_LANDMARKS,
    pitOutline: { cx: 1050, cz: -4850, rx: 620, rz: 440 },
    halesOutline: { cx: 420, cz: -3950, rx: 215, rz: 165 },
  };
}
