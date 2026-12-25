/**
 * Terreno norte y constantes reales de la región minera de Calama.
 *
 * Coordenadas derivadas de bounding boxes OSM (landuse=quarry) transformadas
 * desde Plaza 23 de Marzo (-22,4624; -68,9272) con la misma proyección de
 * MapGPS.js: 1 unidad = 1 metro, +X este, +Z sur.
 * - Mina Chuquicamata (OSM): lon -68,91518..-68,88477, lat -22,30347..-22,25615
 *   => centro ~(2801, -20189), radios ~1564 x 2616 m, profundidad 1000 m.
 * - Mina Ministro Hales (OSM): lon -68,92056..-68,90663, lat -22,39139..-22,37045
 *   => centro ~(1400, -9008), radios ~716 x 1158 m. Profundidad de faena no
 *   publicada en las fuentes revisadas: se usa 280 m visuales (ver docs).
 * La altura de Calama es ~2260 msnm y Chuquicamata ~2870 msnm: el terreno
 * jugable sube ~600 m entre el borde urbano y el borde sur del rajo.
 */

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (t) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

export const CITY_NORTH_Z = -3350;
export const NORTH_RISE_M = 600;

export const CHUQUI = {
  cx: 2801,
  cz: -20189,
  rx: 1564,
  rz: 2616,
  depthM: 1000,
  rimY: 600,
};

// El terreno alcanza la altura del borde (600 m) ya en el borde sur real del
// rajo, no en el centro del cráter: así el mirador, la Ruta 24 y la falda
// exterior del rajo quedan a nivel y la falda no tapa el mirador.
const RISE_END_Z = CHUQUI.cz + CHUQUI.rz;

/** Subida base del desierto hacia el norte (0 en la ciudad, 600 m en el borde sur del rajo). */
export function baseRiseAt(z) {
  return NORTH_RISE_M * smooth((CITY_NORTH_Z - z) / (CITY_NORTH_Z - RISE_END_Z));
}

export const HALES = {
  cx: 1400,
  cz: -9008,
  rx: 716,
  rz: 1158,
  depthM: 280,
  rimY: Math.round(baseRiseAt(-9008)),
};

/**
 * Plataforma de acceso a Ministro Hales al este del rajo (fuera del cráter):
 * estacionamiento/garita sobre terreno firme, no dentro de la garita.
 */
export const HALES_ACCESS = {
  x: HALES.cx + HALES.rx + 164,
  z: HALES.cz,
  spawnX: HALES.cx + HALES.rx + 164,
  spawnZ: HALES.cz,
};

export const PITS = [CHUQUI, HALES];

// Radio normalizado donde la plataforma de Hales empalma con la subida base
// del desierto: 1.0 = borde del rajo, 1.45 = ~320-520 m hacia afuera.
const HALES_SHELF_BLEND = 0.45;

/**
 * Mirador Patio 7 en voladizo sobre el borde sur real del rajo: la plataforma
 * centrada en el borde (z = CHUQUI.cz + CHUQUI.rz) sobresale 30 m sobre el
 * crater para que desde el mirador se vean los bancos del rajo de verdad.
 */
export const MIRADOR = {
  x: CHUQUI.cx,
  z: CHUQUI.cz + CHUQUI.rz,
  halfX: 90,
  halfZ: 30,
  deckY: CHUQUI.rimY + 1,
  spawnX: CHUQUI.cx,
  spawnZ: CHUQUI.cz + CHUQUI.rz + 14,
};

/** Radio elíptico normalizado (1 = borde del rajo). */
export function pitRadius(pit, x, z) {
  return Math.hypot((x - pit.cx) / pit.rx, (z - pit.cz) / pit.rz);
}

/** Altura del fondo/banco según radio normalizado: borde -> fondo del rajo. */
export function pitBowlY(pit, rFrac) {
  const s = clamp01((1 - rFrac) / 0.85);
  return pit.rimY - pit.depthM * Math.pow(s, 0.9);
}

/**
 * Ruta 24 minera realista: sale de Balmaceda, bordea Ministro Hales por el
 * oeste y llega al Mirador Patio 7 sobre el borde sur de Chuquicamata.
 */
export const ROUTE24_POINTS = [
  [1005, -3250],
  [900, -6000],
  [480, -8500],
  [620, -10900],
  [1500, -12600],
  [2300, -15200],
  [MIRADOR.x, MIRADOR.z + 16],
];

/** Acceso vial desde la Ruta 24 (cerca de [620,-10900]) al estacionamiento de Hales. */
export const HALES_ACCESS_ROAD = [
  [620, -10900],
  [2400, -11800],
  [2320, -9040],
  [HALES_ACCESS.x, HALES_ACCESS.z],
];

/** X de la ruta para una Z dada (interpolación lineal entre puntos de ruta). */
export function routeXAt(z) {
  const pts = ROUTE24_POINTS;
  if (z >= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) {
    if (z >= pts[i][1]) {
      const [x0, z0] = pts[i - 1];
      const [x1, z1] = pts[i];
      const t = (z0 - z) / Math.max(1, z0 - z1);
      return x0 + (x1 - x0) * clamp01(t);
    }
  }
  return pts[pts.length - 1][0];
}

/**
 * Superficie del terreno norte SIN excavar los rajos ni la plataforma del
 * mirador: subida base + colinas. Es la que usa la malla del terreno para que
 * los vértices del borde de un rajo no hereden el fondo del rajo (eso dejaba
 * pozos de hasta 22 m en las caras contiguas al borde).
 */
function northShellAt(x, z) {
  let y = baseRiseAt(z);

  // Ministro Hales está en una ladera donde baseRiseAt varía ~142..281 m a lo
  // largo del borde. Sin aplanar su collado, el rajo (rimY fijo) quedaba hasta
  // 68 m por debajo del terreno al sur y enterrado al norte. Una plataforma
  // local a nivel del borde (r <= 1.0 exacto, empalme suave hasta r = 1.45)
  // mantiene malla, apron y suelo jugable en la misma cota.
  const rHales = pitRadius(HALES, x, z);
  const shelf = 1 - smooth((rHales - 1) / HALES_SHELF_BLEND);
  if (shelf > 0) y += (HALES.rimY - y) * shelf;

  // Colinas alejadas del corredor vial y con transición suave lejos de los
  // rajos (pitFade=0 en el borde exacto del rajo).
  const rPit = Math.min(...PITS.map((p) => pitRadius(p, x, z)));
  const pitFade = smooth((rPit - 1.25) / 0.9);
  if (pitFade > 0) {
    const distRoute = Math.abs(x - routeXAt(z));
    const amp = Math.min(70, Math.max(0, (distRoute - 180) * 0.03));
    const fade = smooth((-z - 3350) / 4000) * pitFade;
    y += amp * fade * (0.5 + 0.5 * Math.sin(x * 0.0013 + z * 0.0011 + Math.sin(x * 0.00031) * 2.1));
  }
  return y;
}

/**
 * Altura jugable en (x,z): 0 en la ciudad, subida suave al norte, colinas
 * fuera del corredor de la ruta, depresión del rajo dentro de cada pit y
 * plataforma del mirador en voladizo.
 */
export function elevationAt(x, z) {
  if (z >= CITY_NORTH_Z) return 0;
  let y = northShellAt(x, z);

  // Depresión interior de cada rajo
  for (const pit of PITS) {
    const r = pitRadius(pit, x, z);
    if (r < 1) y = Math.min(y, pitBowlY(pit, r));
  }

  // Plataforma en voladizo del Mirador Patio 7 (piso jugable a nivel del borde)
  if (Math.abs(x - MIRADOR.x) <= MIRADOR.halfX && Math.abs(z - MIRADOR.z) <= MIRADOR.halfZ) {
    y = Math.max(y, MIRADOR.deckY);
  }
  return y;
}

/**
 * Malla de terreno norte (desde el borde urbano hasta más allá del rajo).
 * Grilla manual desplazada por elevationAt; se omiten las caras cuyo
 * centroide cae dentro de un rajo (el pit aterrazado va encima, Task 3).
 */
export function buildNorthTerrain(THREE) {
  const xMin = -8500, xMax = 9500, zMin = -23200, zMax = CITY_NORTH_Z;
  // Grilla de ~100 m: con celdas de 200 m la malla se separaba hasta 6.6 m de
  // la altura jugable (elevationAt) en las laderas de las colinas del norte.
  const NX = 180, NZ = 199;
  const dx = (xMax - xMin) / NX;
  const dz = (zMax - zMin) / NZ;
  const positions = [];
  const colors = [];
  const uvs = [];
  const cBase = new THREE.Color(0xcab596);
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = xMin + i * dx;
      const z = zMin + j * dz;
      // Malla = superficie sin excavar; el rajo aterrazado va encima y su
      // falda exterior empalma con esta malla.
      positions.push(x, northShellAt(x, z) + 0.05, z);
      const v = 0.92 + 0.08 * Math.sin(x * 0.004 + z * 0.003) * Math.sin(x * 0.0007 - z * 0.0013);
      colors.push(cBase.r * v, cBase.g * v, cBase.b * v);
      uvs.push(x * 0.02, z * 0.02);
    }
  }
  const indices = [];
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const cx = xMin + (i + 0.5) * dx;
      const cz = zMin + (j + 0.5) * dz;
      if (PITS.some((p) => pitRadius(p, cx, cz) < 1.03)) continue;
      const a = j * (NX + 1) + i;
      const b = a + 1;
      const c = a + (NX + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'TerrenoNorteRutaMinera';

  // Cinturón exterior de horizonte: desde el borde de la malla detallada
  // hasta ~42 km al norte/este/oeste, de modo que desde el mirador (camera.far
  // 32 km) el terreno no termine en el aire mostrando el vacío.
  const OUTER_X_MIN = -42000, OUTER_X_MAX = 42000, OUTER_Z_MIN = -62000;
  const oPos = [], oCol = [], oUv = [], oIdx = [];
  const addOuterGrid = (xs, zs) => {
    const nx = xs.length, nz = zs.length;
    const base = oPos.length / 3;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = xs[i], z = zs[j];
        oPos.push(x, northShellAt(x, z) + 0.05, z);
        const v = 0.92 + 0.08 * Math.sin(x * 0.004 + z * 0.003) * Math.sin(x * 0.0007 - z * 0.0013);
        oCol.push(cBase.r * v, cBase.g * v, cBase.b * v);
        oUv.push(x * 0.02, z * 0.02);
      }
    }
    for (let j = 1; j < nz; j++) {
      for (let i = 1; i < nx; i++) {
        const a = base + (j - 1) * nx + (i - 1);
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        oIdx.push(a, c, b, b, c, d);
      }
    }
  };
  const coarseZ = 16;
  const zSide = [];
  for (let k = 0; k < coarseZ; k++) {
    zSide.push(OUTER_Z_MIN + ((zMin - OUTER_Z_MIN) * k) / coarseZ);
  }
  for (let j = 0; j <= NZ; j++) zSide.push(zMin + j * dz);
  const coarseX = 12;
  const xLeft = [];
  for (let k = 0; k <= coarseX; k++) {
    xLeft.push(k === coarseX ? xMin : OUTER_X_MIN + ((xMin - OUTER_X_MIN) * k) / coarseX);
  }
  const xRight = [];
  for (let k = 0; k <= coarseX; k++) {
    xRight.push(k === 0 ? xMax : xMax + ((OUTER_X_MAX - xMax) * k) / coarseX);
  }
  addOuterGrid(xLeft, zSide);
  addOuterGrid(xRight, zSide);

  const xNorth = [];
  for (let i = 0; i <= NX; i++) xNorth.push(xMin + i * dx);
  const zNorth = [];
  const coarseNorthZ = 14;
  for (let k = 0; k <= coarseNorthZ; k++) {
    zNorth.push(k === coarseNorthZ ? zMin : OUTER_Z_MIN + ((zMin - OUTER_Z_MIN) * k) / coarseNorthZ);
  }
  addOuterGrid(xNorth, zNorth);

  const outerGeo = new THREE.BufferGeometry();
  outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(oPos, 3));
  outerGeo.setAttribute('color', new THREE.Float32BufferAttribute(oCol, 3));
  outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(oUv, 2));
  outerGeo.setIndex(oIdx);
  outerGeo.computeVertexNormals();
  outerGeo.computeBoundingSphere();
  outerGeo.computeBoundingBox();
  const outerMesh = new THREE.Mesh(outerGeo, mat);
  outerMesh.name = 'TerrenoNorteHorizonte';
  mesh.add(outerMesh);
  return mesh;
}
