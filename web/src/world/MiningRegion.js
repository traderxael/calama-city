import * as BufferGeometryUtils from '../../vendor/BufferGeometryUtils.js';
import { CHUQUI, HALES, HALES_ACCESS, HALES_ACCESS_ROAD, MIRADOR, ROUTE24_POINTS, elevationAt, pitBowlY } from './TerrainNorth.js';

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
    // Spawn en el Mirador Patio 7, plataforma en voladizo sobre el borde sur real
    spawnX: MIRADOR.spawnX,
    spawnZ: MIRADOR.spawnZ,
  },
  {
    kind: 'ministro_hales',
    name: 'Mina Ministro Hales (Codelco)',
    category: 'mina',
    cx: HALES.cx,
    cz: HALES.cz,
    rx: HALES.rx,
    rz: HALES.rz,
    // Estacionamiento exterior al este del rajo, fuera de la garita
    spawnX: HALES_ACCESS.spawnX,
    spawnZ: HALES_ACCESS.spawnZ,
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


function subdividePolyline(polyline, stepM = 1000) {
  const pts = [];
  for (let i = 0; i < polyline.length - 1; i++) {
    const [ax, az] = polyline[i];
    const [bx, bz] = polyline[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.round(len / stepM));
    for (let s = 0; s < steps; s++) {
      pts.push([ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps]);
    }
  }
  if (polyline.length) pts.push(polyline[polyline.length - 1].slice());
  return pts;
}

/**
 * Grafo sintético de la Ruta 24 (ida y vuelta): nodos cada ~1000 m desde el
 * borde urbano hasta el Mirador Sur de Chuquicamata, con el ramal al
 * estacionamiento de Ministro Hales (HALES_ACCESS_ROAD) y empalme al grafo OSM
 * real cuando se entrega `osmGraph`.
 * roadIdx: -1 = Ruta 24 minera, -2 = acceso Ministro Hales, -3 = empalme OSM.
 */
export function route24Graph(baseNode = 0, osmGraph = null) {
  const routePts = subdividePolyline(ROUTE24_POINTS);
  const accessAll = subdividePolyline(HALES_ACCESS_ROAD);
  // El acceso nace en el cruce [620,-10900] de la Ruta 24: empalmar ese nodo
  // existente en vez de duplicar coordenadas.
  let joinIdx = 0;
  let bestJoinD = Infinity;
  const [jx, jz] = accessAll[0];
  for (let i = 0; i < routePts.length; i++) {
    const d = Math.hypot(routePts[i][0] - jx, routePts[i][1] - jz);
    if (d < bestJoinD) {
      bestJoinD = d;
      joinIdx = i;
    }
  }
  const accessPts = accessAll.slice(1);
  const pts = [...routePts, ...accessPts];
  const nodes = [];
  for (const [x, z] of pts) nodes.push(x, z);
  const edges = [];
  for (let i = 0; i < routePts.length - 1; i++) {
    edges.push([baseNode + i, baseNode + i + 1, -1, 0]);
    edges.push([baseNode + i + 1, baseNode + i, -1, 0]);
  }
  const branchBase = baseNode + routePts.length;
  if (accessPts.length && bestJoinD < 5) {
    edges.push([baseNode + joinIdx, branchBase, -2, 0]);
    edges.push([branchBase, baseNode + joinIdx, -2, 0]);
    for (let i = 0; i < accessPts.length - 1; i++) {
      edges.push([branchBase + i, branchBase + i + 1, -2, 0]);
      edges.push([branchBase + i + 1, branchBase + i, -2, 0]);
    }
  }
  if (osmGraph && Array.isArray(osmGraph.nodes) && osmGraph.nodes.length >= 2) {
    const oCount = Math.floor(osmGraph.nodes.length / 2);
    let nearest = -1;
    let nearestD2 = Infinity;
    for (let i = 0; i < oCount; i++) {
      const dx = osmGraph.nodes[2 * i] - routePts[0][0];
      const dz = osmGraph.nodes[2 * i + 1] - routePts[0][1];
      const d2 = dx * dx + dz * dz;
      if (d2 < nearestD2) {
        nearestD2 = d2;
        nearest = i;
      }
    }
    if (nearest >= 0 && nearestD2 <= 800 * 800) {
      edges.push([nearest, baseNode, -3, 0]);
      edges.push([baseNode, nearest, -3, 0]);
    }
  }
  return { nodes, edges, points: routePts, accessPoints: accessAll, joinIndex: joinIdx };
}

/**
 * Rajo aterrazado realista en UNA sola geometría fusionada: bancos elípticos
 * que descienden siguiendo pitBowlY (misma función del suelo jugable),
 * con color por profundidad (ocre -> gris -> turquesa cobre) y variación
 * angular determinista. Incluye falda exterior que empalma con el terreno.
 */
export function buildPitGeometry(THREE, pit, opts = {}) {
  const benches = opts.benches ?? Math.max(14, Math.round(pit.depthM / 20));
  const segs = opts.segs ?? 64;
  const positions = [];
  const normals = [];
  const colors = [];
  const stops = [
    [0, new THREE.Color(0xc2996f)],
    [0.35, new THREE.Color(0xa2744d)],
    [0.65, new THREE.Color(0x6f6a58)],
    [0.85, new THREE.Color(0x3f8176)],
    [1, new THREE.Color(0x2f6c68)],
  ];
  const colorAt = (s, seg, bench) => {
    let c = stops[stops.length - 1][1];
    for (let i = 1; i < stops.length; i++) {
      if (s <= stops[i][0]) {
        const [s0, c0] = stops[i - 1];
        const [s1, c1] = stops[i];
        c = c0.clone().lerp(c1, (s - s0) / Math.max(0.001, s1 - s0));
        break;
      }
    }
    const h = Math.sin(seg * 127.1 + bench * 311.7) * 43758.5453;
    const f = 0.82 + 0.33 * (h - Math.floor(h));
    return new THREE.Color(c.r * f, c.g * f, c.b * f);
  };
  const pushTri = (A, B, C, clr, mode) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const wantInward = mode === 'inward';
    const dot =
      mode === 'up'
        ? ny
        : nx * (pit.cx - (A[0] + B[0] + C[0]) / 3) + nz * (pit.cz - (A[2] + B[2] + C[2]) / 3);
    let P = A, Q = B, R = C;
    if (dot < 0) {
      Q = C; R = B;
      nx = -nx; ny = -ny; nz = -nz;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    for (const P2 of [P, Q, R]) {
      positions.push(P2[0], P2[1], P2[2]);
      normals.push(nx / nl, ny / nl, nz / nl);
      colors.push(clr.r, clr.g, clr.b);
    }
    void wantInward;
  };
  const pt = (rFrac, a, y) => [pit.cx + Math.cos(a) * pit.rx * rFrac, y, pit.cz + Math.sin(a) * pit.rz * rFrac];

  for (let b = 0; b < benches; b++) {
    const s0 = b / benches;
    const s1 = (b + 1) / benches;
    const r0 = 1 - 0.85 * s0;
    const r1 = 1 - 0.85 * s1;
    const rT = r0 + (r1 - r0) * 0.55;
    const y0 = pitBowlY(pit, r0);
    const yT = pitBowlY(pit, rT);
    const y1 = pitBowlY(pit, r1);
    const cTread = colorAt(s0, 0, b);
    const cRiser = colorAt(s1, 0, b).multiplyScalar(0.72);
    for (let sgi = 0; sgi < segs; sgi++) {
      const a0 = (sgi / segs) * Math.PI * 2;
      const a1 = ((sgi + 1) / segs) * Math.PI * 2;
      const o0 = pt(r0, a0, y0), o1 = pt(r0, a1, y0);
      const m0 = pt(rT, a0, yT), m1 = pt(rT, a1, yT);
      const i0 = pt(r1, a0, y1), i1 = pt(r1, a1, y1);
      const ct = colorAt(s0, sgi, b);
      const cr = colorAt(s1, sgi, b).multiplyScalar(0.82);
      void cTread; void cRiser;
      pushTri(o0, o1, m1, ct, 'up');
      pushTri(o0, m1, m0, ct, 'up');
      pushTri(m0, m1, i1, cr, 'inward');
      pushTri(m0, i1, i0, cr, 'inward');
    }
  }
  // Fondo mineral plano (misma cota que elevationAt dentro del rajo)
  const yBot = pitBowlY(pit, 0.15);
  const cBot = new THREE.Color(0x2d7b74);
  for (let sgi = 0; sgi < segs; sgi++) {
    const a0 = (sgi / segs) * Math.PI * 2;
    const a1 = ((sgi + 1) / segs) * Math.PI * 2;
    pushTri(pt(0.15, a0, yBot), pt(0.15, a1, yBot), [pit.cx, yBot, pit.cz], cBot, 'up');
  }
  // Falda exterior: empalma el borde del rajo con el terreno circundante.
  // Varios anillos concéntricos siguiendo elevationAt (no un plano único
  // borde→anillo exterior, que quedaba como un cono en voladizo sobre el
  // mirador situado 180 m al sur del borde).
  const apronRings = [1.0, 1.015, 1.035, 1.06, 1.09, 1.13, 1.17, 1.22];
  const apronPoint = (r, a) => {
    const raw = pt(r, a, 0);
    const y = r <= 1.0
      ? pitBowlY(pit, 1)
      : elevationAt(raw[0], raw[2]) + 0.35;
    return [raw[0], y, raw[2]];
  };
  for (let sgi = 0; sgi < segs; sgi++) {
    const a0 = (sgi / segs) * Math.PI * 2;
    const a1 = ((sgi + 1) / segs) * Math.PI * 2;
    const cApron = new THREE.Color(0xc7a075).multiplyScalar(0.92 + 0.12 * Math.abs(Math.sin(sgi * 2.3)));
    for (let k = 0; k < apronRings.length - 1; k++) {
      const in0 = apronPoint(apronRings[k], a0);
      const in1 = apronPoint(apronRings[k], a1);
      const out0 = apronPoint(apronRings[k + 1], a0);
      const out1 = apronPoint(apronRings[k + 1], a1);
      pushTri(in0, in1, out1, cApron, 'up');
      pushTri(in0, out1, out0, cApron, 'up');
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/**
 * Normaliza un GLB de vehículo Blender: lo gira para que el frente apunte
 * a -Z local (convención del juego), lo escala a `length` metros en Z,
 * centra XZ en el pivote y apoya el suelo en y=0.
 */
export function normalizeGlbVehicle(THREE, src, length = 13, flip = true) {
  const holder = new THREE.Group();
  holder.add(src);
  if (flip) src.rotation.y = Math.PI;
  holder.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(holder);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.z > 0.01) src.scale.setScalar(length / size.z);
  holder.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(holder);
  const center = new THREE.Vector3();
  box.getCenter(center);
  src.position.x -= center.x;
  src.position.z -= center.z;
  src.position.y -= box.min.y;
  holder.updateMatrixWorld(true);
  return holder;
}

export function buildMiningRegion(THREE, colliderGrid = null, gltfLoader = null) {
  const group = new THREE.Group();
  group.name = 'RegionMineraYPeriferiaCalama';
  const sharedMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x1c130a });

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
  // Cinta vial elevada: sigue elevationAt en cada vértice (la Ruta 24 sube ~600 m)
  const addElevatedRoad = (pts, width = 16, hex = 0x3b3e45) => {
    const pos = [];
    const nrm = [];
    const col = [];
    const c = new THREE.Color(hex);
    const pushTri = (A, B, C) => {
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
      const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (ny < 0) { const t = B; B = C; C = t; nx = -nx; ny = -ny; nz = -nz; }
      const nl = Math.hypot(nx, ny, nz) || 1;
      for (const P of [A, B, C]) {
        pos.push(P[0], P[1], P[2]);
        nrm.push(nx / nl, ny / nl, nz / nl);
        col.push(c.r, c.g, c.b);
      }
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const px = (-dz / len) * (width / 2);
      const pz = (dx / len) * (width / 2);
      const AL = [ax + px, elevationAt(ax + px, az + pz) + 0.18, az + pz];
      const AR = [ax - px, elevationAt(ax - px, az - pz) + 0.18, az - pz];
      const BL = [bx + px, elevationAt(bx + px, bz + pz) + 0.18, bz + pz];
      const BR = [bx - px, elevationAt(bx - px, bz - pz) + 0.18, bz - pz];
      pushTri(AL, AR, BR);
      pushTri(AL, BR, BL);
      // Línea central amarilla discontinua (mejora legibilidad de la ruta)
      if (i % 2 === 0) {
        const cA = [ax, elevationAt(ax, az) + 0.26, az];
        const cB = [bx, elevationAt(bx, bz) + 0.26, bz];
        const hw = 0.35;
        const CL1 = [cA[0] + px * (hw / (width / 2)), cA[1], cA[2] + pz * (hw / (width / 2))];
        const CR1 = [cA[0] - px * (hw / (width / 2)), cA[1], cA[2] - pz * (hw / (width / 2))];
        const CL2 = [cB[0] + px * (hw / (width / 2)), cB[1], cB[2] + pz * (hw / (width / 2))];
        const CR2 = [cB[0] - px * (hw / (width / 2)), cB[1], cB[2] - pz * (hw / (width / 2))];
        const prevCol = col.length;
        pushTri(CL1, CR1, CR2);
        pushTri(CL1, CR2, CL2);
        // repintar estos 6 vértices de amarillo
        for (let vi = prevCol; vi < col.length; vi += 3) {
          col[vi] = 0.91; col[vi + 1] = 0.77; col[vi + 2] = 0.28;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    staticParts.push(geo);
  };
  addElevatedRoad(route24Graph(0).points, 18);
  addElevatedRoad(HALES_ACCESS_ROAD, 12, 0x4a4d52); // acceso este a Ministro Hales
  addElevatedRoad([[MIRADOR.spawnX, MIRADOR.spawnZ], [3900, -17150], [4750, -17350], [5400, -17600]], 12, 0x4a4d52); // spur planta MH
  addRoadStrip(2150, -2450, 3360, -1450, 12, 0x8b7355); // camino de ripio Parque Eólico
  addRoadStrip(2000, 260, 2605, 260, 12, 0x555860); // acceso Obelisco Topáter

  // 2. Rajo Abierto Chuquicamata a escala real (ver TerrainNorth.CHUQUI)
  staticParts.push(buildPitGeometry(THREE, CHUQUI));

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

  // Tortas de estéril gigantes al oeste/este/norte del rajo real
  const torta = (rt, rb, h, x, z, hex) => addCylStatic(rt, rb, h, 12, x, elevationAt(x, z) + h / 2 - 4, z, hex);
  torta(380, 820, 230, CHUQUI.cx - CHUQUI.rx - 950, CHUQUI.cz - 700, 0xaa835c);
  torta(320, 700, 195, CHUQUI.cx + CHUQUI.rx + 850, CHUQUI.cz + 500, 0xb79067);
  torta(280, 620, 170, CHUQUI.cx - 400, CHUQUI.cz - CHUQUI.rz - 800, 0x997352);

  // Mirador Patio 7 en voladizo sobre el borde sur real del rajo (accesible por Ruta 24)
  const mirZ = MIRADOR.z; // = CHUQUI.cz + CHUQUI.rz (borde sur real)
  const mirY = MIRADOR.deckY; // piso de la plataforma = altura jugable (elevationAt)
  addBoxStatic(180, 0.6, 60, MIRADOR.x, mirY - 0.3, mirZ, 0x767d88);
  addBoxStatic(70, 22, 36, MIRADOR.x - 90, mirY + 11, mirZ + 10, 0xd98026);
  addBoxStatic(62, 8, 38, MIRADOR.x - 90, mirY + 19, mirZ + 10, 0x203546); // ventanal panorámico Patio 7
  const signX = MIRADOR.x + 110, signZ = mirZ + 40;
  const signY = elevationAt(signX, signZ);
  addBoxStatic(90, 18, 3, signX, signY + 9, signZ, 0xd85322); // letrero Chuquicamata Codelco
  addBoxStatic(3, 16, 3, signX - 36, signY + 8, signZ, 0x33373d);
  addBoxStatic(3, 16, 3, signX + 36, signY + 8, signZ, 0x33373d);
  // Barandas perimetrales del mirador: filo norte completo sobre el rajo
  // (antes había un vano central de 38 m sin protección), laterales y borde
  // sur con vano de acceso de 20 m alineado con la Ruta 24 / spawn.
  const railHex = 0x8a95a0;
  const railH = 3.2;
  for (const dx of [-72, -36, 0, 36, 72]) {
    addBoxStatic(36.6, railH, 1.6, MIRADOR.x + dx, mirY + railH / 2, mirZ - MIRADOR.halfZ + 2, railHex);
  }
  for (const sx of [-1, 1]) {
    addBoxStatic(1.6, railH, 56, MIRADOR.x + sx * (MIRADOR.halfX - 1), mirY + railH / 2, mirZ, railHex);
    addBoxStatic(80, railH, 1.6, MIRADOR.x + sx * 50, mirY + railH / 2, mirZ + MIRADOR.halfZ - 2, railHex);
  }

  // Fundición y chimenea industrial al este del rajo
  const fundX = CHUQUI.cx + CHUQUI.rx + 1100;
  const fundZ = CHUQUI.cz + 1300;
  const fundY = elevationAt(fundX, fundZ);
  addBoxStatic(420, 85, 190, fundX, fundY + 42, fundZ, 0x6c737d);
  addCylStatic(22, 38, 380, 14, fundX + 120, fundY + 190, fundZ + 60, 0xc7ccd1);
  addCylStatic(23, 24, 40, 14, fundX + 120, fundY + 350, fundZ + 60, 0xd1432a); // franja roja aviación

  // Excavadora minera en un banco sur del rajo: grupo propio para poder
  // reemplazar el fallback procedural por el GLB de Blender cuando cargue.
  const excavatorGroup = new THREE.Group();
  excavatorGroup.name = 'ExcavadoraChuquicamata';
  group.add(excavatorGroup);
  {
    const s = 0.3;
    const rF = 1 - 0.85 * s;
    const ex = CHUQUI.cx + 260;
    const ez = CHUQUI.cz + CHUQUI.rz * rF;
    const ey = pitBowlY(CHUQUI, rF);
    const exParts = [];
    const addPart = (geo, hex, x, y, z, rx2 = 0, ry2 = 0, rz2 = 0) => {
      if (rx2) geo.rotateX(rx2);
      if (ry2) geo.rotateY(ry2);
      if (rz2) geo.rotateZ(rz2);
      geo.translate(x, y, z);
      exParts.push(colorGeo(THREE, geo, hex));
    };
    addPart(new THREE.BoxGeometry(16, 5, 30), 0x2a2d34, ex, ey + 2.5, ez); // orugas/chasis
    addPart(new THREE.BoxGeometry(15, 9, 18), 0xf2b705, ex, ey + 9, ez + 2); // cuerpo giratorio
    addPart(new THREE.BoxGeometry(8, 7, 9), 0x1c3144, ex - 5, ey + 15, ez - 4); // cabina
    addPart(new THREE.BoxGeometry(4, 34, 5), 0xf2b705, ex + 3, ey + 22, ez - 12, -0.7); // pluma
    addPart(new THREE.BoxGeometry(3, 24, 4), 0xd99a06, ex + 3, ey + 18, ez - 26, 0.9); // brazo
    addPart(new THREE.BoxGeometry(10, 7, 12), 0x4a4438, ex + 3, ey + 6, ez - 34, 0.4); // balde
    const exGeo = BufferGeometryUtils.mergeGeometries(exParts, false);
    exGeo.computeBoundingSphere();
    const exMesh = new THREE.Mesh(exGeo, sharedMat);
    exMesh.name = 'ExcavadoraProcedural';
    excavatorGroup.add(exMesh);
    excavatorGroup.userData.anchor = { x: ex, y: ey, z: ez };
  }

  // Bus minero estacionado en el Mirador Sur (fallback procedural, swap por GLB)
  const busGroup = new THREE.Group();
  busGroup.name = 'BusMineroMirador';
  {
    const bx = MIRADOR.x + 230;
    const bz = MIRADOR.z + 55;
    busGroup.position.set(bx, elevationAt(bx, bz), bz);
    busGroup.rotation.y = Math.PI; // frente local -Z -> sur (+Z, hacia la ciudad)
    const busParts = [];
    const bAdd = (w, h, d, x, y, z, hex) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      busParts.push(colorGeo(THREE, g, hex));
    };
    bAdd(2.6, 2.6, 12.5, 0, 1.95, 0, 0xeef1f4);
    bAdd(2.68, 0.55, 12.52, 0, 1.25, 0, 0xe07a24);
    bAdd(2.3, 1.15, 0.25, 0, 2.45, -6.28, 0x1c3144);
    const busGeo = BufferGeometryUtils.mergeGeometries(busParts, false);
    busGeo.computeBoundingSphere();
    busGroup.add(new THREE.Mesh(busGeo, sharedMat));
    group.add(busGroup);
  }

  // 3. Mina Ministro Hales (Codelco) a escala OSM real + planta al este de Chuqui
  staticParts.push(buildPitGeometry(THREE, HALES));
  // Garita en el acceso este del rajo Hales
  const garX = HALES.cx + HALES.rx + 240;
  const garY = elevationAt(garX, HALES.cz);
  addBoxStatic(36, 14, 22, garX, garY + 7, HALES.cz, 0xe07a24);
  // Planta concentradora MH (domo blanco + correa cubierta) al este del rajo Chuqui
  const plantX = 5400;
  const plantZ = -17600;
  const plantY = elevationAt(plantX, plantZ);
  const dome = new THREE.SphereGeometry(95, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  dome.translate(plantX, plantY, plantZ);
  staticParts.push(colorGeo(THREE, dome, 0xe8edf2));
  addBoxStatic(520, 22, 34, plantX - 330, plantY + 26, plantZ + 30, 0x8a95a0, 0.1); // correa cubierta
  addBoxStatic(260, 45, 120, plantX + 260, plantY + 22, plantZ - 160, 0x6c737d); // nave de proceso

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

  // Flota CAEX por niveles de los rajos reales (~6 m/s lineales, radios reales)
  const orbitFor = (pit, s, dir, angle, kmh = 22) => {
    const rF = 1 - 0.85 * s;
    const rx = pit.rx * rF;
    const rz = pit.rz * rF;
    const linear = (kmh * 1000) / 3600;
    const approxCirc = Math.PI * (rx + rz); // ~perímetro elíptico simplificado
    return {
      cx: pit.cx, cz: pit.cz, rx, rz,
      y: pitBowlY(pit, rF),
      speed: dir * ((2 * Math.PI * linear) / Math.max(100, approxCirc)),
      angle,
    };
  };
  const caexOrbits = [
    orbitFor(CHUQUI, 0.08, 1, 0.4),
    orbitFor(CHUQUI, 0.2, -1, 2.2),
    orbitFor(CHUQUI, 0.32, 1, 4.1),
    orbitFor(CHUQUI, 0.44, -1, 1.3),
    orbitFor(CHUQUI, 0.56, 1, 5.0),
    orbitFor(CHUQUI, 0.68, -1, 3.3),
    orbitFor(CHUQUI, 0.82, 1, 0.9),
    orbitFor(HALES, 0.15, 1, 0.5),
    orbitFor(HALES, 0.45, -1, 2.8),
    orbitFor(HALES, 0.75, 1, 4.4),
  ];
  const caexUnits = caexOrbits.map((orb) => {
    const mesh = buildCaexTruck(THREE, sharedMat);
    group.add(mesh);
    return { ...orb, mesh };
  });

  // Swap por GLB Blender (CAEX, excavadora, bus) con fallback procedural
  if (gltfLoader && typeof gltfLoader.load === 'function') {
    gltfLoader.load('./assets/models/caex.glb', (gltf) => {
      if (!gltf?.scene) return;
      for (const u of caexUnits) {
        const holder = normalizeGlbVehicle(THREE, gltf.scene.clone(true), 13);
        u.mesh.clear();
        u.mesh.add(holder);
        u.mesh.userData.glbLoaded = true;
      }
    }, undefined, () => {});
    gltfLoader.load('./assets/models/excavadora.glb', (gltf) => {
      if (!gltf?.scene) return;
      const anchor = excavatorGroup.userData.anchor || { x: CHUQUI.cx, y: 0, z: CHUQUI.cz };
      const holder = normalizeGlbVehicle(THREE, gltf.scene, 34);
      holder.position.set(anchor.x, anchor.y, anchor.z);
      excavatorGroup.clear();
      excavatorGroup.add(holder);
      excavatorGroup.userData.glbLoaded = true;
    }, undefined, () => {});
    gltfLoader.load('./assets/models/bus_minero.glb', (gltf) => {
      if (!gltf?.scene) return;
      const holder = normalizeGlbVehicle(THREE, gltf.scene, 12.5);
      busGroup.clear();
      busGroup.add(holder);
      busGroup.userData.glbLoaded = true;
    }, undefined, () => {});
  }

  // Colisiones: caseta y barandas del mirador, garita Hales, accesos y Topáter
  if (colliderGrid) {
    const mx = MIRADOR.x;
    const mz2 = MIRADOR.z;
    colliderGrid.addPolygon([
      CHUQUI.cx - 125, mz2 - 8, CHUQUI.cx - 55, mz2 - 8,
      CHUQUI.cx - 55, mz2 + 28, CHUQUI.cx - 125, mz2 + 28,
    ], { kind: 'mine_patio7' });
    // Perímetro del mirador (filo norte completo, laterales y sur con vano central)
    colliderGrid.addPolygon([mx - 92, mz2 - 30, mx + 92, mz2 - 30, mx + 92, mz2 - 27, mx - 92, mz2 - 27], { kind: 'mine_mirador_rail' });
    colliderGrid.addPolygon([mx - 92, mz2 - 30, mx - 89, mz2 - 30, mx - 89, mz2 + 30, mx - 92, mz2 + 30], { kind: 'mine_mirador_rail' });
    colliderGrid.addPolygon([mx + 89, mz2 - 30, mx + 92, mz2 - 30, mx + 92, mz2 + 30, mx + 89, mz2 + 30], { kind: 'mine_mirador_rail' });
    colliderGrid.addPolygon([mx - 92, mz2 + 27, mx - 10, mz2 + 27, mx - 10, mz2 + 30, mx - 92, mz2 + 30], { kind: 'mine_mirador_rail' });
    colliderGrid.addPolygon([mx + 10, mz2 + 27, mx + 92, mz2 + 27, mx + 92, mz2 + 30, mx + 10, mz2 + 30], { kind: 'mine_mirador_rail' });
    // Garita de acceso este a Ministro Hales (spawn al oeste de la garita)
    colliderGrid.addPolygon([
      garX - 18, HALES.cz - 11, garX + 18, HALES.cz - 11,
      garX + 18, HALES.cz + 11, garX - 18, HALES.cz + 11,
    ], { kind: 'mine_hales_garita' });
    colliderGrid.addPolygon([2644, 254, 2656, 254, 2656, 266, 2644, 266], { kind: 'topater_obelisk' });
    const rGraph = route24Graph(0);
    for (const [pts, name, w] of [[rGraph.points, 'Ruta 24 Minera', 18], [rGraph.accessPoints, 'Acceso Ministro Hales', 12]]) {
      for (let i = 0; i < pts.length - 1; i++) {
        colliderGrid.addRoadSegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], { n: name, w });
      }
    }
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
    pitOutline: { cx: CHUQUI.cx, cz: CHUQUI.cz, rx: CHUQUI.rx, rz: CHUQUI.rz },
    halesOutline: { cx: HALES.cx, cz: HALES.cz, rx: HALES.rx, rz: HALES.rz },
    caexCount: caexUnits.length,
    caexUnits,
    excavatorGroup,
    busGroup,
  };
}
