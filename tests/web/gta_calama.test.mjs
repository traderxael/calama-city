import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from '../../web/vendor/three.module.min.js';
import { GameClock } from '../../web/src/core/GameClock.js';
import { EarthquakeSystem } from '../../web/src/core/EarthquakeSystem.js';
import { CALAMA_NEWS_ITEMS, pickNpcLine } from '../../web/src/core/CalamaNews.js';
import { MissionSystem } from '../../web/src/core/MissionSystem.js';
import { buildMiningRegion, EXPANDED_LANDMARKS } from '../../web/src/world/MiningRegion.js';
import { createAtmosphereFX } from '../../web/src/world/AtmosphereFX.js';
import { VehicleController } from '../../web/src/entities/VehicleController.js';
import { TrafficAndPeds } from '../../web/src/entities/TrafficAndPeds.js';
import { searchMap } from '../../web/src/ui/MapGPS.js';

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
