import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from '../../web/vendor/three.module.min.js';
import { GameClock } from '../../web/src/core/GameClock.js';
import { EarthquakeSystem } from '../../web/src/core/EarthquakeSystem.js';
import { CALAMA_NEWS_ITEMS, pickNpcLine } from '../../web/src/core/CalamaNews.js';
import { MissionSystem } from '../../web/src/core/MissionSystem.js';
import { buildMiningRegion, EXPANDED_LANDMARKS, route24Graph } from '../../web/src/world/MiningRegion.js';
import { createAtmosphereFX, contextualFarAt } from '../../web/src/world/AtmosphereFX.js';
import { VehicleController } from '../../web/src/entities/VehicleController.js';
import { TrafficAndPeds } from '../../web/src/entities/TrafficAndPeds.js';
import { computeRoutePolyline, searchMap } from '../../web/src/ui/MapGPS.js';
import {
  CHUQUI, HALES, HALES_ACCESS, MIRADOR, pitRadius,
} from '../../web/src/world/TerrainNorth.js';

const mapData = JSON.parse(fs.readFileSync(path.resolve('web/data/calama_map.json'), 'utf-8'));

test('GameClock rolls over months, fires monthly earthquake hook, and detects Calama shift/wind hours', () => {
  const months = [];
  const clk = new GameClock({
    hour: 7.5,
    day: 30,
    month: 1,
    onNewMonth: (m) => months.push(m),
  });
  assert.equal(clk.isShiftChange, true, '07:30 must be mining shift change');
  assert.equal(clk.isAfternoonWind, false);

  clk.advanceHours(8); // 15:30
  assert.equal(clk.isAfternoonWind, true, '15:30 must trigger Calama afternoon wind');

  clk.advanceHours(10); // wraps past midnight day 30 -> day 1 month 2
  assert.equal(clk.day, 1);
  assert.equal(clk.month, 2);
  assert.deepEqual(months, [2]);
});

test('EarthquakeSystem steps through P-wave, S-wave, aftershock and calms down', () => {
  const eq = new EarthquakeSystem();
  const ev = eq.trigger(2, 1, 6.9);
  assert.equal(ev.magnitude, 6.9);
  assert.equal(eq.active, true);

  const pState = eq.update(0.5);
  assert.equal(pState.phase, 'Onda P');
  assert.ok(pState.intensity > 0);

  const sState = eq.update(4.0);
  assert.equal(sState.phase, 'Onda S');
  assert.ok(sState.intensity > pState.intensity);

  const calm = eq.update(20.0);
  assert.equal(calm.active, false);
  assert.equal(calm.intensity, 0);
  assert.equal(calm.shakeX, 0);
});

test('buildMiningRegion creates NaN-free Chuquicamata, Ministro Hales, Wind Farm and Topáter with animated CAEX', () => {
  const reg = buildMiningRegion(THREE);
  assert.ok(reg.group.isGroup);
  assert.equal(reg.landmarks.length, 4);

  let meshCount = 0;
  reg.group.traverse((o) => {
    if (o.isMesh) {
      meshCount++;
      const arr = o.geometry.attributes.position.array;
      for (let i = 0; i < Math.min(30, arr.length); i++) {
        assert.equal(Number.isFinite(arr[i]), true);
      }
    }
  });
  assert.ok(meshCount >= 10 && meshCount <= 24, `Unexpected mining region mesh count: ${meshCount}`);

  // Update CAEX & wind turbines
  reg.update(1.0, 1.8);
});

test('Upgraded pickup_minera (with pértiga) and new bus_minero respect <= 7 mesh draw-call cap', () => {
  for (const variant of ['pickup_minera', 'colectivo', 'bus_minero']) {
    const v = new VehicleController(THREE, { variant });
    let count = 0;
    v.mesh.traverse((o) => { if (o.isMesh) count++; });
    assert.ok(count <= 7, `${variant} exceeded 7 meshes: ${count}`);
  }
});

test('TrafficAndPeds supports NPC dialogue archetypes and halts/crouches during earthquake', () => {
  const fakeMap = {
    graph: { nodes: [0, 60, 0, 0], edges: [[0, 1, 0, 1]] },
    signals: [],
    plazas: [],
    parks: [],
  };
  const traffic = new TrafficAndPeds(THREE, fakeMap, null, { maxCars: 2, maxPeds: 6 });
  assert.ok(traffic.peds.some((p) => p.archetype === 'minero'));
  const near = traffic.findNearestNpc(traffic.peds[0].x, traffic.peds[0].z, 2.0);
  assert.ok(near && near.roleLabel);

  traffic.setQuakeIntensity(0.85);
  for (let i = 0; i < 30; i++) traffic.update(0.05, 0, 0, 1.0 + i * 0.05);
  assert.ok(traffic.cars[0].speed < 0.5, 'Traffic must stop during earthquake');
  assert.ok(traffic.peds[0].mesh.position.y < -0.1, 'NPCs must crouch during earthquake');
});

test('MissionSystem rewards contracts + expanded mining landmarks, searchable in MapGPS', () => {
  const expandedData = {
    ...mapData,
    landmarks: [...mapData.landmarks, ...EXPANDED_LANDMARKS],
  };
  const ms = new MissionSystem(expandedData.landmarks);
  assert.equal(ms.totalCount, 20);
  const startCash = ms.cash;
  const c = ms.activeContract;
  const finished = ms.checkContractCompletion(c.x, c.z);
  assert.equal(finished.id, c.id);
  assert.equal(ms.cash, startCash + c.reward);
  assert.equal(ms.completedContracts, 1);

  assert.ok(searchMap(expandedData, 'chuquicamata').length >= 1);
  assert.ok(searchMap(expandedData, 'hales').length >= 1);
  assert.ok(searchMap(expandedData, 'eolico').length >= 1);
  assert.ok(searchMap(expandedData, 'topater').length >= 1);

  // Atmosphere FX & Calama news sanity check
  const atmo = createAtmosphereFX(THREE);
  assert.ok(atmo.group.isGroup);
  assert.ok(CALAMA_NEWS_ITEMS.length >= 6);
  assert.ok(pickNpcLine('minero', false, 1).length > 5);
  assert.ok(pickNpcLine('minero', true, 0).includes('tembl'));
});

test('All mission contracts use real landmark spawn coordinates and never a pit interior', () => {
  const landmarks = [...mapData.landmarks, ...EXPANDED_LANDMARKS];
  for (let i = 0; i < 6; i++) {
    const ms = new MissionSystem(landmarks, { activeContractIdx: i });
    const c = ms.activeContract;
    assert.ok(c, `template ${i} missing`);
    const lm = landmarks.find((l) => l.name === c.targetName);
    assert.ok(lm, `contract ${c.id} targets unknown landmark "${c.targetName}"`);
    const sx = lm.spawnX ?? lm.cx;
    const sz = lm.spawnZ ?? lm.cz;
    const d = Math.hypot(c.x - sx, c.z - sz);
    assert.ok(d < 5, `contract ${c.id} is ${d.toFixed(0)} m from ${c.targetName} spawn (stale fake coords?)`);
    assert.ok(pitRadius(CHUQUI, c.x, c.z) > 1.001, `contract ${c.id} lands inside Chuqui pit`);
    assert.ok(pitRadius(HALES, c.x, c.z) > 1.001, `contract ${c.id} lands inside Hales pit`);
  }
  // Explicit regressions for the two old fake-coordinate contracts
  const hales = new MissionSystem(landmarks, { activeContractIdx: 0 }).activeContract;
  assert.ok(Math.hypot(hales.x - HALES_ACCESS.spawnX, hales.z - HALES_ACCESS.spawnZ) < 1);
  const chuqui = new MissionSystem(landmarks, { activeContractIdx: 1 }).activeContract;
  assert.ok(Math.hypot(chuqui.x - MIRADOR.spawnX, chuqui.z - MIRADOR.spawnZ) < 1);
});

test('Search returns safe landmark spawns and A* GPS follows Ruta 24 and Hales access without crossing pits', () => {
  const map = {
    ...mapData,
    graph: { nodes: [...mapData.graph.nodes], edges: [...mapData.graph.edges] },
    landmarks: [...mapData.landmarks, ...EXPANDED_LANDMARKS.map((lm) => ({ ...lm, expanded: true }))],
  };
  const r24 = route24Graph(Math.floor(map.graph.nodes.length / 2), map.graph);
  map.graph.nodes.push(...r24.nodes);
  map.graph.edges.push(...r24.edges);

  const hales = searchMap(map, 'Mina Ministro Hales')[0];
  assert.ok(hales, 'Hales mine should be searchable');
  assert.ok(Math.hypot(hales.x - HALES_ACCESS.spawnX, hales.z - HALES_ACCESS.spawnZ) < 1,
    `Hales search should return access spawn, got (${hales.x},${hales.z})`);
  const chuqui = searchMap(map, 'Rajo Abierto')[0];
  assert.ok(chuqui, 'Chuqui mirador should be searchable');
  assert.ok(Math.hypot(chuqui.x - MIRADOR.spawnX, chuqui.z - MIRADOR.spawnZ) < 1,
    `Chuqui search should return mirador spawn, got (${chuqui.x},${chuqui.z})`);
  // El HUD pide 12 sugerencias con búsqueda vacía: las 4 zonas expandidas
  // deben aparecer ahí, con su spawn seguro (y no solo con limit=50).
  const defaults = searchMap(map, '', 12);
  const defChuqui = defaults.find((r) => r.label === 'Mina Chuquicamata (Rajo Abierto)');
  assert.ok(defChuqui && Math.hypot(defChuqui.x - MIRADOR.spawnX, defChuqui.z - MIRADOR.spawnZ) < 1,
    'default empty-query list must include Chuquicamata with the safe mirador spawn');
  const defHales = defaults.find((r) => r.label === 'Mina Ministro Hales (Codelco)');
  assert.ok(defHales && Math.hypot(defHales.x - HALES_ACCESS.spawnX, defHales.z - HALES_ACCESS.spawnZ) < 1,
    'default empty-query list must include Ministro Hales with the safe access spawn');
  assert.ok(defaults.some((r) => r.label === 'Parque Eólico Valle de Los Vientos'));
  assert.ok(defaults.some((r) => r.label === 'Obelisco Batalla de Topáter'));

  const cases = [
    { name: 'Hales', dest: hales, minDist: 14000 },
    { name: 'Chuqui', dest: chuqui, minDist: 18000 },
  ];
  for (const { name, dest, minDist } of cases) {
    const path = computeRoutePolyline(map.graph, 0, 0, dest.x, dest.z);
    assert.ok(path.length > 25, `${name}: GPS fell back to a straight line (${path.length} pts)`);
    let total = 0;
    let minChuqui = Infinity, minHales = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i];
      const [bx, bz] = path[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      total += len;
      const steps = Math.max(1, Math.ceil(len / 15));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        minChuqui = Math.min(minChuqui, pitRadius(CHUQUI, x, z));
        minHales = Math.min(minHales, pitRadius(HALES, x, z));
      }
    }
    assert.ok(minChuqui > 1.0, `${name}: GPS crosses Chuqui pit (min r=${minChuqui.toFixed(3)})`);
    assert.ok(minHales > 1.0, `${name}: GPS crosses Hales pit (min r=${minHales.toFixed(3)})`);
    assert.ok(total > minDist, `${name}: route too short (${Math.round(total)} m), likely not following Ruta 24`);
    const last = path[path.length - 1];
    assert.ok(Math.hypot(last[0] - dest.x, last[1] - dest.z) < 0.01, `${name}: route does not reach destination`);
    // Both routes must pass through the Ruta 24/Hales branch junction [620,-10900]
    const nearJunction = path.some(([x, z]) => Math.hypot(x - 620, z + 10900) < 2);
    assert.ok(nearJunction, `${name}: route does not pass through Ruta 24 junction`);
  }
  // Chuqui route specifically crosses the mirador rim approach, not a cross-country line
  const chuquiPath = computeRoutePolyline(map.graph, 0, 0, chuqui.x, chuqui.z);
  assert.ok(chuquiPath.some(([x, z]) => Math.abs(x - 2300) < 2 && Math.abs(z + 15200) < 2),
    'Chuqui route should include Ruta 24 waypoint (2300,-15200)');
});

test('contextual camera far is continuous and fog always closes before camera.far', () => {
  assert.equal(contextualFarAt(7800, -3000), 7800, 'city keeps crisp draw distance');
  assert.equal(contextualFarAt(7800, -12000), 32000, 'mine region sees the 20 km pit');
  // Continuo en el antiguo umbral duro de -5500: 2 m de avance cambian el far
  // ~11 m (pendiente máxima ~5.5 m/m), no un salto de 24.200 m.
  const a = contextualFarAt(7800, -5499), b = contextualFarAt(7800, -5501);
  assert.ok(Math.abs(a - b) < 20, `jump around old -5500 threshold: ${a} vs ${b}`);
  assert.ok(Math.abs(contextualFarAt(7800, -4480) - 7800) < 1, 'far starts gently at -4500');
  let prev = 7800;
  for (let z = -4500; z >= -9000; z -= 50) {
    const f = contextualFarAt(7800, z);
    assert.ok(f >= prev - 1e-6 && f <= 32000 + 1e-6, 'far must grow monotonically');
    prev = f;
  }

  const atmo = createAtmosphereFX(THREE);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9cbb5, 620, 4600);
  const cam = { far: 7800 };
  const lights = {
    scene,
    camera: cam,
    sunLight: new THREE.DirectionalLight(),
    hemiLight: new THREE.HemisphereLight(),
  };
  const clock = new GameClock({ hour: 12.5 }); // midday Atacama
  atmo.update(0.016, 1, 0, 0, clock, lights, null, 0, null);
  assert.ok(scene.fog.far <= cam.far * 0.96 + 0.01, `city fog ${scene.fog.far} clipped beyond far ${cam.far}`);
  assert.ok(scene.fog.far > scene.fog.near && scene.fog.far > 3000);

  cam.far = contextualFarAt(7800, -17500);
  assert.ok(cam.far > 31000);
  atmo.update(0.016, 1, 2801, -17559, clock, lights, null, 0, null);
  assert.ok(scene.fog.far <= cam.far * 0.96 + 0.01, `mine fog ${scene.fog.far} clipped beyond far ${cam.far}`);
  assert.ok(scene.fog.far > 20000, `mine fog too short to show real pit: ${scene.fog.far}`);
  assert.ok(scene.fog.near < scene.fog.far);
});
