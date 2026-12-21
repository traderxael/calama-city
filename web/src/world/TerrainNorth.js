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
const RISE_END_Z = -20189;
export const NORTH_RISE_M = 600;

/** Subida base del desierto hacia el norte (0 en la ciudad, 600 m en el rajo). */
export function baseRiseAt(z) {
  return NORTH_RISE_M * smooth((CITY_NORTH_Z - z) / (CITY_NORTH_Z - RISE_END_Z));
}

export const CHUQUI = {
  cx: 2801,
  cz: -20189,
  rx: 1564,
  rz: 2616,
  depthM: 1000,
  rimY: 600,
};

export const HALES = {
  cx: 1400,
  cz: -9008,
  rx: 716,
  rz: 1158,
  depthM: 280,
  rimY: Math.round(baseRiseAt(-9008)),
};

export const PITS = [CHUQUI, HALES];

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
 * oeste y llega al mirador sur de Chuquicamata (180 m al sur del borde).
 */
export const ROUTE24_POINTS = [
  [1005, -3250],
  [900, -6000],
  [480, -8500],
  [620, -10900],
  [1500, -12600],
  [2300, -15200],
  [2801, -17393],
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
 * Altura jugable en (x,z): 0 en la ciudad, subida suave al norte, colinas
 * fuera del corredor de la ruta y depresión del rajo dentro de cada pit.
 */
export function elevationAt(x, z) {
  if (z >= CITY_NORTH_Z) return 0;
  let y = baseRiseAt(z);

  // Colinas alejadas del corredor vial (no dentro de los rajos)
  const nearPit = PITS.some((p) => pitRadius(p, x, z) < 1.35);
  if (!nearPit) {
    const distRoute = Math.abs(x - routeXAt(z));
    const amp = Math.min(70, Math.max(0, (distRoute - 180) * 0.03));
    const fade = smooth((-z - 3350) / 4000);
    y += amp * fade * (0.5 + 0.5 * Math.sin(x * 0.0013 + z * 0.0011 + Math.sin(x * 0.00031) * 2.1));
  }

  // Depresión interior de cada rajo
  for (const pit of PITS) {
    const r = pitRadius(pit, x, z);
    if (r < 1) y = Math.min(y, pitBowlY(pit, r));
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
  const NX = 90, NZ = 100;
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
      positions.push(x, elevationAt(x, z) + 0.05, z);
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
  return mesh;
}
