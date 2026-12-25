import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { buildWorld } from './world/WorldBuilder.js';
import { PlayerController } from './entities/PlayerController.js';
import { VehicleController } from './entities/VehicleController.js';
import { TrafficAndPeds } from './entities/TrafficAndPeds.js';
import { ThirdPersonCamera } from './entities/ThirdPersonCamera.js';
import { MapGPSController } from './ui/MapGPS.js';
import { HUDController } from './ui/HUD.js';
import { AudioSystem } from './audio/AudioSystem.js';
import { loadGameState, saveGameState, clearGameState } from './core/SaveSystem.js';
import { MissionSystem } from './core/MissionSystem.js';
import { GameClock } from './core/GameClock.js';
import { EarthquakeSystem } from './core/EarthquakeSystem.js';
import { CALAMA_NEWS_ITEMS, pickNpcLine } from './core/CalamaNews.js';
import { EXPANDED_LANDMARKS, route24Graph } from './world/MiningRegion.js';
import { elevationAt } from './world/TerrainNorth.js';
import { createAtmosphereFX, contextualFarAt } from './world/AtmosphereFX.js';
import { WeatherLive } from './core/WeatherLive.js';

const TIME_PRESETS = [
  {
    key: 'day',
    label: 'Día Atacama',
    sky: 0x72b4eb,
    fog: 0xd9cbb5,
    fogNear: 280,
    fogFar: 2800,
    hemiSky: 0x9fd0ff,
    hemiGround: 0xc2a882,
    hemiInt: 0.78,
    sunColor: 0xfff6e5,
    sunInt: 1.25,
    sunPos: [260, 420, 180],
    lampHex: 0xcfc8b8,
  },
  {
    key: 'sunset',
    label: 'Atardecer Calameño',
    sky: 0xd97543,
    fog: 0xd47d50,
    fogNear: 190,
    fogFar: 2200,
    hemiSky: 0xff9e6d,
    hemiGround: 0x5c3c33,
    hemiInt: 0.68,
    sunColor: 0xff8547,
    sunInt: 1.35,
    sunPos: [-420, 95, 160],
    lampHex: 0xffe49e,
  },
  {
    key: 'night',
    label: 'Noche Urbana',
    sky: 0x0b1322,
    fog: 0x10192b,
    fogNear: 140,
    fogFar: 1750,
    hemiSky: 0x2a436e,
    hemiGround: 0x1a1816,
    hemiInt: 0.42,
    sunColor: 0x6b8ec2,
    sunInt: 0.35,
    sunPos: [-150, 280, -200],
    lampHex: 0xfff0b5,
  },
];

async function initCalamaCity() {
  const loadingEl = document.getElementById('loading-overlay');
  const loadingStatusEl = document.getElementById('loading-status');

  try {
    if (loadingStatusEl) loadingStatusEl.textContent = 'Cargando cartografía real de Calama (OSM)...';
    const resp = await fetch('./data/calama_map.json');
    if (!resp.ok) throw new Error(`HTTP ${resp.status} al cargar calama_map.json`);
    const mapData = await resp.json();
    // Agregar hitos mineros/energía/historia a la lista de búsqueda, GPS y misiones
    mapData.landmarks = [
      ...(mapData.landmarks || []),
      ...EXPANDED_LANDMARKS.map((lm) => ({ ...lm, expanded: true })),
    ];

    // Anexar la Ruta 24 minera real (ciudad -> Chuquicamata) al grafo vial OSM
    if (mapData.graph) {
      const r24 = route24Graph(Math.floor(mapData.graph.nodes.length / 2), mapData.graph);
      mapData.graph.nodes.push(...r24.nodes);
      mapData.graph.edges.push(...r24.edges);
    }

    if (loadingStatusEl) loadingStatusEl.textContent = 'Construyendo Calama, minas, parque eólico e hitos 3D...';
    const canvas = document.getElementById('game-canvas');
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xd9cbb5, 620, 4600);
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 7800);

    const hemiLight = new THREE.HemisphereLight(0x9fd0ff, 0xc2a882, 0.78);
    const sunLight = new THREE.DirectionalLight(0xfff6e5, 1.25);
    scene.add(hemiLight, sunLight);

    const atmo = createAtmosphereFX(THREE);
    scene.add(atmo.group);

    const gltfLoader = new GLTFLoader();
    const world = buildWorld(THREE, mapData, {
      chunkSize: 950,
      doc: document,
      gltfLoader,
      includeMiningRegion: true,
    });
    scene.add(world.root);

    const saved = loadGameState();

    // Reloj dinámico + sismo automático cada mes del juego
    let hudRef = null;
    let currentNewsIdx = 0;
    let newsTimer = 9;
    let lastShiftAnnounced = false;
    const earthquakes = new EarthquakeSystem({
      history: saved?.quakeHistory || [],
      onQuakeStart: (ev) => {
        audio.unlock();
        audio.playQuakeAlert();
        hudRef?.setNewsHeadline('URGENTE · SISMO', `Sismo M ${ev.magnitude.toFixed(1)} (${ev.epicenter}) — ${ev.tsunami}`);
        hudRef?.showToast(`¡Sismo mensual M ${ev.magnitude.toFixed(1)} en Calama!`, 4200);
        newsTimer = 16;
      },
      onQuakeEnd: (ev) => {
        hudRef?.showToast(`Sismo finalizado (M ${ev.magnitude.toFixed(1)}). Revisa Radio El Loa.`, 3200);
      },
    });
    // Clima real de Calama (Open-Meteo, sin clave); fallback simulado si falla
    const weatherLive = new WeatherLive();
    let currentWeather = null;
    let weatherTimer = 0;

    const clock = new GameClock({
      hour: saved?.clock?.hour ?? 10.5,
      day: saved?.clock?.day ?? 1,
      month: saved?.clock?.month ?? 1,
      onNewMonth: (newMonth) => {
        earthquakes.trigger(newMonth, 1);
      },
    });

    // Compatibilidad con applyTimePreset (ahora adelanta el reloj +4h)
    let timeIdx = 0;
    let currentQuality = saved?.quality || 'medium';
    const applyTimePreset = (idx) => {
      timeIdx = ((idx % TIME_PRESETS.length) + TIME_PRESETS.length) % TIME_PRESETS.length;
      if (idx === 0) clock.hour = 10.5;
      else if (idx === 1) clock.hour = 18.2;
      else clock.hour = 22.0;
      return clock.getPeriodLabel();
    };

    // Audio procedural (Web Audio API) y progreso de hitos reales + contratos
    const audio = new AudioSystem({
      muted: saved?.audio?.muted ?? false,
      volume: saved?.audio?.volume ?? 0.6,
    });
    const missions = new MissionSystem(mapData.landmarks || [], {
      discoverRadius: 60,
      initialDiscovered: saved?.discoveredLandmarks || [],
      cash: saved?.cash ?? 50000,
      completedContracts: saved?.completedContracts ?? 0,
      activeContractIdx: saved?.activeContractIdx ?? 0,
    });

    // Posición inicial en el borde oriental de Plaza 23 de Marzo (o restaurada de localStorage)
    const defaultStart = world.colliderGrid.resolveCircle(21.5, 9.5, 0.8);
    const startX = saved?.player?.x ?? defaultStart.x;
    const startZ = saved?.player?.z ?? defaultStart.z;
    const startPos = world.colliderGrid.resolveCircle(startX, startZ, 0.8);
    const player = new PlayerController(THREE, {
      x: startPos.x,
      z: startPos.z,
      yaw: saved?.player?.yaw ?? 1.25,
      groundAt: elevationAt,
    });
    scene.add(player.mesh);

    // Camioneta minera 4x4 estacionada sobre el asfalto de calle Balmaceda junto a la acera (a 3.5m -> aviso E inmediato)
    const pickupPos = world.colliderGrid.resolveCircle(25.0, 9.5, 1.5);
    const heroPickup = new VehicleController(THREE, {
      variant: 'pickup_minera',
      x: pickupPos.x,
      z: pickupPos.z,
      yaw: 0.04,
      groundAt: elevationAt,
    });
    const colectivoPos = world.colliderGrid.resolveCircle(25.2, -4.0, 1.5);
    const heroColectivo = new VehicleController(THREE, {
      variant: 'colectivo',
      x: colectivoPos.x,
      z: colectivoPos.z,
      yaw: 0.04,
      groundAt: elevationAt,
    });
    scene.add(heroPickup.mesh, heroColectivo.mesh);
    const parkedVehicles = [heroPickup, heroColectivo];

    // Tránsito IA sobre el grafo vial real y peatones cercanos
    const traffic = new TrafficAndPeds(THREE, mapData, world.propsCtrl, {
      maxCars: 40,
      maxPeds: 26,
      groundAt: elevationAt,
      clock,
      focus: { x: startPos.x, z: startPos.z },
    });
    scene.add(traffic.group);

    const camCtrl = new ThirdPersonCamera(camera);
    camCtrl.yaw = player.yaw;

    const gpsCtrl = new MapGPSController(mapData, { useOnlineTiles: false });
    if (saved?.gpsDestination) {
      gpsCtrl.setDestination(
        saved.gpsDestination.x,
        saved.gpsDestination.z,
        saved.gpsDestination.label,
        player.x,
        player.z
      );
    }

    let baseFar = 7800;
    const applyQuality = (level) => {
      currentQuality = level;
      if (level === 'low') {
        renderer.setPixelRatio(1.0);
        baseFar = 7200;
        traffic.group.visible = true;
      } else if (level === 'high') {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
        baseFar = 8200;
      } else {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        baseFar = 7800;
      }
      camera.far = baseFar;
      camera.updateProjectionMatrix();
      const qSel = document.getElementById('select-quality');
      if (qSel && qSel.value !== level) qSel.value = level;
    };
    applyQuality(currentQuality);

    const getActiveFocus = () => {
      if (player.inVehicle) {
        return {
          x: player.inVehicle.x,
          y: Number.isFinite(player.inVehicle.y) ? player.inVehicle.y : elevationAt(player.inVehicle.x, player.inVehicle.z),
          z: player.inVehicle.z,
          yaw: player.inVehicle.yaw,
          speed: player.inVehicle.speed,
          speedKmh: player.inVehicle.speedKmh,
          inVehicle: true,
          vehicle: player.inVehicle,
        };
      }
      return {
        x: player.x,
        y: player.y,
        z: player.z,
        yaw: player.yaw,
        speed: player.currentSpeed,
        speedKmh: player.currentSpeed * 3.6,
        inVehicle: false,
        vehicle: null,
      };
    };

    const persistNow = () => {
      const focus = getActiveFocus();
      return saveGameState({
        player: {
          x: focus.x,
          z: focus.z,
          yaw: focus.yaw,
          inVehicleVariant: focus.vehicle ? focus.vehicle.variant : null,
        },
        timeIdx,
        quality: currentQuality,
        audio: { muted: audio.muted, volume: audio.volume },
        gpsDestination: gpsCtrl.destination,
        discoveredLandmarks: missions.getDiscoveredList(),
        cash: missions.cash,
        completedContracts: missions.completedContracts,
        activeContractIdx: missions.activeContractIdx,
        clock: clock.serialize(),
        quakeHistory: earthquakes.history,
      });
    };

    const routeActiveContract = () => {
      const c = missions.activeContract;
      const focus = getActiveFocus();
      if (!c) return;
      gpsCtrl.setDestination(c.x, c.z, c.targetName, focus.x, focus.z);
      atmo.setWaypoint(c.x, c.z, 0xf5c242, elevationAt(c.x, c.z));
      hudRef?.showToast(`GPS contrato → ${c.targetName}`, 2600);
    };

    const hud = new HUDController(document, mapData, gpsCtrl, {
      onCycleTime: () => {
        clock.advanceHours(4);
        hud.setClockUI(clock);
        return clock.getPeriodLabel();
      },
      onSetClockSpeed: (spd) => {
        clock.setSpeed(spd);
        hud.showToast(`Velocidad reloj: ${spd}×`, 1600);
      },
      onJumpMonth: () => {
        clock.advanceToNextMonth();
        hud.setClockUI(clock);
      },
      onTriggerQuake: () => {
        earthquakes.trigger(clock.month, clock.day);
      },
      onRouteContract: () => routeActiveContract(),
      onNextContract: () => {
        const c = missions.cycleContract();
        hud.setCashAndContractUI(missions.cash, c);
        atmo.setWaypoint(c.x, c.z, 0xf5c242, elevationAt(c.x, c.z));
        hud.showToast(`Nuevo contrato: ${c.title}`, 2800);
      },
      onCycleCamera: () => camCtrl.cyclePreset(),
      onChangeQuality: (q) => applyQuality(q),
      onToggleMute: () => {
        audio.unlock();
        audio.resumeIfSuspended();
        const m = audio.toggleMute();
        persistNow();
        return m;
      },
      onChangeVolume: (v) => {
        audio.unlock();
        audio.resumeIfSuspended();
        audio.setVolume(v);
      },
      onSaveGame: () => persistNow(),
      onResetSave: () => {
        clearGameState();
        missions.reset();
        clock.hour = 10.5;
        clock.day = 1;
        clock.month = 1;
        gpsCtrl.clearDestination();
        hud.setMissionProgress(missions.discoveredCount, missions.totalCount);
        hud.setCashAndContractUI(missions.cash, missions.activeContract);
        hud.setClockUI(clock);
        const resetPos = world.colliderGrid.resolveCircle(21.5, 9.5, 0.8);
        if (player.inVehicle) player.exitVehicle(world.colliderGrid);
        player.teleportTo(resetPos.x, resetPos.z, world.colliderGrid);
        player.yaw = 1.25;
        player._syncTransform();
        camCtrl.yaw = 1.25;
        atmo.setWaypoint(missions.activeContract.x, missions.activeContract.z, 0xf5c242, elevationAt(missions.activeContract.x, missions.activeContract.z));
      },
      getPlayerState: () => getActiveFocus(),
      getVehicles: () => traffic.vehicles,
      getContractTarget: () => missions.activeContract,
      onTeleport: (tx, tz) => {
        // Los hitos expandidos se buscan por su spawn o su centro real (el
        // buscador ya entrega el spawn seguro: mirador, estacionamiento Hales...)
        const expLm = EXPANDED_LANDMARKS.find((l) =>
          Math.hypot((l.spawnX ?? l.cx) - tx, (l.spawnZ ?? l.cz) - tz) < 5 ||
          Math.hypot(l.cx - tx, l.cz - tz) < 5);
        const safe = expLm
          ? world.colliderGrid.resolveCircle(expLm.spawnX ?? expLm.cx, expLm.spawnZ ?? expLm.cz, 2.0)
          : world.colliderGrid.resolveCircle(tx + 4, tz + 38, 2.0);
        player.teleportTo(safe.x, safe.z, world.colliderGrid);
        const lookX = expLm ? expLm.cx : tx;
        const lookZ = expLm ? expLm.cz : tz;
        const lookYaw = Math.atan2(-(lookX - safe.x), -(lookZ - safe.z));
        if (player.inVehicle) {
          player.inVehicle.yaw = lookYaw;
          player.inVehicle._syncTransform();
        } else {
          player.yaw = lookYaw;
          player._syncTransform();
        }
        camCtrl.yaw = lookYaw;
      },
    });
    hudRef = hud;
    hud.setAudioUI(audio.muted, audio.volume);
    hud.setMissionProgress(missions.discoveredCount, missions.totalCount);
    hud.setCashAndContractUI(missions.cash, missions.activeContract);
    hud.setClockUI(clock);
    hud.setNewsHeadline(CALAMA_NEWS_ITEMS[0].tag, `${CALAMA_NEWS_ITEMS[0].text} (${CALAMA_NEWS_ITEMS[0].source})`);
    atmo.setWaypoint(missions.activeContract.x, missions.activeContract.z, 0xf5c242, elevationAt(missions.activeContract.x, missions.activeContract.z));

    // Desbloquear Web Audio tras la primera interacción del usuario
    const unlockAudioOnce = () => {
      audio.unlock();
      audio.resumeIfSuspended();
    };
    window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
    window.addEventListener('keydown', unlockAudioOnce, { once: true });
    window.addEventListener('beforeunload', () => persistNow());

    // Controles de teclado, ratón y botones táctiles
    const keys = new Set();
    const touchInput = { forward: 0, right: 0, sprint: false, jump: false };

    const tryToggleVehicle = () => {
      if (player.inVehicle) {
        player.exitVehicle(world.colliderGrid);
        return;
      }
      const near = traffic.findClosestEnterableVehicle(player.x, player.z, 4.6, parkedVehicles);
      if (near) {
        player.enterVehicle(near);
      }
    };

    window.addEventListener('keydown', (e) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') {
        if (e.code === 'Escape') hud.toggleMap(false);
        return;
      }
      keys.add(e.code);

      if (e.code === 'KeyE' || e.code === 'KeyF') {
        tryToggleVehicle();
      } else if (e.code === 'KeyM') {
        hud.toggleMap();
      } else if (e.code === 'KeyC') {
        camCtrl.cyclePreset();
      } else if (e.code === 'KeyT') {
        clock.advanceHours(4);
        hud.setClockUI(clock);
      } else if (e.code === 'KeyH') {
        audio.playHorn();
      } else if (e.code === 'KeyK') {
        earthquakes.trigger(clock.month, clock.day);
      } else if (e.code === 'KeyR') {
        const c = missions.cycleContract();
        hud.setCashAndContractUI(missions.cash, c);
        atmo.setWaypoint(c.x, c.z, 0xf5c242, elevationAt(c.x, c.z));
        hud.showToast(`Nuevo contrato: ${c.title}`, 2600);
      } else if (e.code === 'KeyG') {
        const npc = traffic.findNearestNpc(player.x, player.z, 7.0);
        if (npc) {
          const line = pickNpcLine(npc.archetype, earthquakes.active, Math.floor(elapsedSec) + player.x);
          hud.showNpcDialog(npc.roleLabel, line);
        } else {
          hud.showToast('Acércate a un peatón o minero para conversar', 2000);
        }
      } else if (e.code === 'Escape') {
        if (hud.mapOpen) hud.toggleMap(false);
        else hud.togglePause();
      }
    });

    window.addEventListener('keyup', (e) => {
      keys.delete(e.code);
    });

    // Rotación orbital suave arrastrando con el ratón sobre el canvas 3D
    let draggingLook = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      draggingLook = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!draggingLook || hud.mapOpen || hud.paused) return;
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      camCtrl.rotateBy(dx * 0.0055, dy * 0.004);
    });
    window.addEventListener('mouseup', () => {
      draggingLook = false;
    });

    // Botones táctiles en móvil (con touchcancel y mouseleave para evitar teclas pegadas)
    const bindHoldBtn = (id, onDown, onUp) => {
      const el = document.getElementById(id);
      if (!el) return;
      const start = (ev) => { ev.preventDefault(); unlockAudioOnce(); onDown(); };
      const end = (ev) => { if (ev.cancelable) ev.preventDefault(); onUp(); };
      el.addEventListener('touchstart', start, { passive: false });
      el.addEventListener('touchend', end, { passive: false });
      el.addEventListener('touchcancel', end, { passive: false });
      el.addEventListener('mousedown', onDown);
      el.addEventListener('mouseup', onUp);
      el.addEventListener('mouseleave', onUp);
    };
    bindHoldBtn('touch-up', () => { touchInput.forward = 1; }, () => { touchInput.forward = 0; });
    bindHoldBtn('touch-down', () => { touchInput.forward = -1; }, () => { touchInput.forward = 0; });
    bindHoldBtn('touch-left', () => { touchInput.right = -1; }, () => { touchInput.right = 0; });
    bindHoldBtn('touch-right', () => { touchInput.right = 1; }, () => { touchInput.right = 0; });
    bindHoldBtn('touch-action', () => { touchInput.jump = true; }, () => { touchInput.jump = false; });
    document.getElementById('touch-car')?.addEventListener('click', () => { unlockAudioOnce(); tryToggleVehicle(); });
    document.getElementById('touch-horn')?.addEventListener('click', () => { unlockAudioOnce(); audio.playHorn(); });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    if (loadingEl) loadingEl.hidden = true;

    // Bucle principal de simulación y renderizado
    let lastTime = performance.now();
    let elapsedSec = 0;
    let fpsFrames = 0;
    let fpsAccum = 0;
    let currentStreet = 'Plaza 23 de Marzo';
    let streetTimer = 0;
    let saveTimer = 10;
    let perfText = '';

    // Exponer handle de inspección para verificación y depuración
    window.__CALAMA_GAME__ = {
      scene,
      camera,
      renderer,
      world,
      player,
      heroPickup,
      heroColectivo,
      traffic,
      gpsCtrl,
      hud,
      audio,
      missions,
      clock,
      earthquakes,
      atmo,
      applyTimePreset,
      tryToggleVehicle,
      persistNow,
      getStats: () => ({
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        x: getActiveFocus().x,
        z: getActiveFocus().z,
        street: currentStreet,
        inVehicle: Boolean(player.inVehicle),
        discovered: missions.discoveredCount,
        totalLandmarks: missions.totalCount,
        cash: missions.cash,
        clock: clock.formatTime(),
        date: clock.formatDate(),
        quakeActive: earthquakes.active,
      }),
    };

    const animate = (now) => {
      requestAnimationFrame(animate);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      if (!hud.paused) {
        elapsedSec += dt;

        const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
                  - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
                  + touchInput.forward;
        const right = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
                    - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
                    + touchInput.right;
        const space = keys.has('Space') || touchInput.jump;
        const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');

        if (player.inVehicle) {
          player.inVehicle.update(dt, {
            throttle: Math.max(-1, Math.min(1, fwd)),
            steer: Math.max(-1, Math.min(1, right)),
            handbrake: space,
          }, world.colliderGrid);
          player.update(dt, {}, camCtrl.yaw, world.colliderGrid);
        } else {
          player.update(dt, {
            forward: Math.max(-1, Math.min(1, fwd)),
            right: Math.max(-1, Math.min(1, right)),
            sprint,
            jump: space,
          }, camCtrl.yaw, world.colliderGrid);
        }

        // Actualizar vehículos estacionados si tenían inercia residual
        for (const pv of parkedVehicles) {
          if (!pv.isPlayerDriven && Math.abs(pv.speed) > 0.02) {
            pv.update(dt, { throttle: 0, steer: 0, handbrake: true }, world.colliderGrid);
          }
        }

        const focus = getActiveFocus();
        focus.groundAt = elevationAt;
        // Far contextual continuo: precisión en la ciudad, alcance al rajo real al salir al norte
        const desiredFar = contextualFarAt(baseFar, focus.z);
        if (Math.abs(camera.far - desiredFar) > 0.5) {
          camera.far = desiredFar;
          camera.updateProjectionMatrix();
        }
        clock.update(dt);
        const quakeState = earthquakes.update(dt);

        world.propsCtrl.updateSignalPhase(elapsedSec);
        world.miningRegion?.update(dt, weatherLive.windFactor(currentWeather) ?? (clock.isAfternoonWind ? 1.85 : 1.0));
        traffic.setQuakeIntensity(quakeState.intensity);
        traffic.update(dt, focus.x, focus.z, elapsedSec, world.colliderGrid);
        camCtrl.update(dt, focus);

        // Aplicar sacudida sísmica real a la cámara durante el sismo mensual
        if (quakeState.active) {
          camera.position.x += quakeState.shakeX;
          camera.position.y += quakeState.shakeY;
          camera.rotation.z += quakeState.shakeRoll;
        }

        atmo.update(dt, elapsedSec, focus.x, focus.z, clock, { scene, sunLight, hemiLight, camera }, world, quakeState.dustBoost, currentWeather);

        audio.update(dt, {
          inVehicle: focus.inVehicle,
          speed: focus.speed,
          y: focus.y,
          braking: focus.vehicle?.braking,
          quakeIntensity: quakeState.intensity,
        });

        hud.setClockUI(clock);
        hud.setQuakeBanner(quakeState);

        // Refresco periódico del clima real (cacheado 10 min en WeatherLive)
        weatherTimer -= dt;
        if (weatherTimer <= 0) {
          weatherTimer = 30;
          weatherLive.refresh().then((data) => {
            currentWeather = data;
            hud.setWeatherUI(data);
          }).catch(() => {});
        }

        // Titulares Radio El Loa (reales + avisos de cambio de turno minero)
        if (clock.isShiftChange && !lastShiftAnnounced) {
          lastShiftAnnounced = true;
          hud.setNewsHeadline('TRÁNSITO', 'Cambio de turno minero activo: buses de personal con prioridad hacia Chuquicamata y Ministro Hales.');
          newsTimer = 11;
        } else if (!clock.isShiftChange) {
          lastShiftAnnounced = false;
        }
        newsTimer -= dt;
        if (newsTimer <= 0 && !quakeState.active) {
          newsTimer = 11;
          currentNewsIdx = (currentNewsIdx + 1) % CALAMA_NEWS_ITEMS.length;
          const it = CALAMA_NEWS_ITEMS[currentNewsIdx];
          hud.setNewsHeadline(it.tag, `${it.text} (${it.source})`);
        }

        const newlyFound = missions.checkProximity(focus.x, focus.z);
        if (newlyFound.length > 0) {
          hud.setMissionProgress(missions.discoveredCount, missions.totalCount);
          hud.setCashAndContractUI(missions.cash, missions.activeContract);
          const lm = newlyFound[0];
          hud.showToast(`Hito descubierto: ${lm.name} (+$35.000) · ${missions.discoveredCount}/${missions.totalCount}`);
          audio.playDiscoveryChime();
          persistNow();
        }

        const doneContract = missions.checkContractCompletion(focus.x, focus.z);
        if (doneContract) {
          hud.setCashAndContractUI(missions.cash, missions.activeContract);
          atmo.setWaypoint(missions.activeContract.x, missions.activeContract.z, 0xf5c242, elevationAt(missions.activeContract.x, missions.activeContract.z));
          hud.showToast(`¡Contrato completado! +$${doneContract.reward.toLocaleString('es-CL')} · Siguiente: ${missions.activeContract.title}`, 4000);
          audio.playCashChime();
          persistNow();
        }

        saveTimer -= dt;
        if (saveTimer <= 0) {
          saveTimer = 10;
          persistNow();
        }

        streetTimer -= dt;
        if (streetTimer <= 0) {
          streetTimer = 0.35;
          const nearRd = world.colliderGrid.findNearestRoad(focus.x, focus.z, 42);
          if (Math.hypot(focus.x + 17.7, focus.z + 2.1) < 42) {
            currentStreet = 'Plaza 23 de Marzo';
          } else if (nearRd?.n) {
            currentStreet = nearRd.n;
          } else {
            currentStreet = 'Sector Urbano de Calama';
          }
        }

        const nearbyVehicle = player.inVehicle
          ? null
          : traffic.findClosestEnterableVehicle(player.x, player.z, 4.6, parkedVehicles);
        const nearbyNpc = player.inVehicle || nearbyVehicle
          ? null
          : traffic.findNearestNpc(player.x, player.z, 6.2);

        fpsFrames++;
        fpsAccum += dt;
        if (fpsAccum >= 0.5) {
          const fps = Math.round(fpsFrames / fpsAccum);
          perfText = `${fps} FPS · ${renderer.info.render.calls} draws`;
          fpsFrames = 0;
          fpsAccum = 0;
        }

        hud.update({
          ...focus,
          streetName: currentStreet,
          nearbyVehicle,
          nearbyNpc,
          perfText,
          vehicles: traffic.vehicles,
          contractTarget: missions.activeContract,
        });
      }

      renderer.render(scene, camera);
    };

    requestAnimationFrame(animate);
  } catch (err) {
    console.error('Error iniciando Calama City Web:', err);
    if (loadingStatusEl) {
      loadingStatusEl.textContent = `Error al iniciar: ${err.message}`;
    }
  }
}

initCalamaCity();
