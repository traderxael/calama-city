import { VehicleController } from './VehicleController.js';
import { PlayerController } from './PlayerController.js';
import { densityAt, pedDensityAt, isShiftWindow } from './TrafficDensity.js';

/**
 * Simulación ligera de vida urbana de Calama:
 * - Flota de vehículos IA (camionetas mineras, colectivos y sedanes) circulando por el
 *   grafo vial real respetando calles de un sentido (oneway) y los 209 semáforos.
 * - Peatones articulados paseando por Plaza 23 de Marzo, Paseo Ramírez y veredas cercanas.
 * - Cualquier vehículo IA puede ser abordado por el jugador con la tecla E.
 */

const CAR_PALETTE = [0xc8232c, 0xf2f4f7, 0x2d669b, 0xd4882a, 0x4f5d6b, 0x8b2635];
const PED_JACKETS = [0x2b5d8c, 0xc85a32, 0x3b7a57, 0x8e44ad, 0xd4a017, 0xc0392b];

export class TrafficAndPeds {
  constructor(THREE, mapData, propsCtrl = null, opts = {}) {
    this.THREE = THREE;
    this.mapData = mapData;
    this.propsCtrl = propsCtrl;
    this.maxCars = opts.maxCars ?? 18;
    this.maxPeds = opts.maxPeds ?? 22;
    this.groundAt = typeof opts.groundAt === 'function' ? opts.groundAt : null;
    this.clock = opts.clock || null;
    this.focusStart = opts.focus || { x: 0, z: 0 };

    this.group = new THREE.Group();
    this.group.name = 'TraficoYPeatonesCalama';

    this.nodes = mapData.graph?.nodes || [];
    this.edges = mapData.graph?.edges || [];
    this.adj = new Map();
    for (let i = 0; i < this.edges.length; i++) {
      const [u, v, roadIdx, oneway] = this.edges[i];
      let list = this.adj.get(u);
      if (!list) {
        list = [];
        this.adj.set(u, list);
      }
      list.push({ to: v, roadIdx, oneway });
    }

    // Indexar semáforos con grilla espacial O(S + N) en lugar de doble bucle O(S * N)
    this.signalNodes = new Set();
    const sigs = mapData.signals || [];
    if (sigs.length > 0 && this.nodes.length > 0) {
      const sigCell = 16;
      const sigBuckets = new Map();
      for (let s = 0; s < sigs.length; s += 2) {
        const sx = sigs[s], sz = sigs[s + 1];
        const key = `${Math.floor(sx / sigCell)},${Math.floor(sz / sigCell)}`;
        let arr = sigBuckets.get(key);
        if (!arr) {
          arr = [];
          sigBuckets.set(key, arr);
        }
        arr.push(sx, sz);
      }
      const nCount = this.nodes.length / 2;
      for (let n = 0; n < nCount; n++) {
        const nx = this.nodes[2 * n], nz = this.nodes[2 * n + 1];
        const cx = Math.floor(nx / sigCell), cz = Math.floor(nz / sigCell);
        let found = false;
        for (let dx = -1; dx <= 1 && !found; dx++) {
          for (let dz = -1; dz <= 1 && !found; dz++) {
            const list = sigBuckets.get(`${cx + dx},${cz + dz}`);
            if (!list) continue;
            for (let k = 0; k < list.length; k += 2) {
              const rx = nx - list[k], rz = nz - list[k + 1];
              if (rx * rx + rz * rz < 196) {
                this.signalNodes.add(n);
                found = true;
                break;
              }
            }
          }
        }
      }
    }

    // Índices de vías urbanas reales (excluye ejes sintéticos roadIdx < 0:
    // Ruta 24, ramal Hales y empalme), y ejes norte de la Ruta 24.
    this.cityEdgeIndices = [];
    for (let i = 0; i < this.edges.length; i++) {
      const rc = this.edges[i][2] ?? 0;
      if (rc >= 0) this.cityEdgeIndices.push(i);
    }
    this.routeForwardEdges = [];
    for (let i = 0; i < this.edges.length; i++) {
      const e = this.edges[i];
      if (e[2] !== -1) continue;
      if (this.nodes[e[1] * 2 + 1] < this.nodes[e[0] * 2 + 1]) this.routeForwardEdges.push(e);
    }

    this.cars = [];
    this.vehicles = [];
    this._initCars();

    this.peds = [];
    this._initPeds();
  }

  _pickSpawnEdge(centerX = 0, centerZ = 0, minDist = 0, maxDist = 240, seed = 0) {
    const pool = this.cityEdgeIndices;
    if (!pool || !pool.length) return null;
    const total = pool.length;
    const evalEdge = (idx) => {
      const [u, v] = this.edges[idx];
      const ux = this.nodes[2 * u], uz = this.nodes[2 * u + 1];
      const vx = this.nodes[2 * v], vz = this.nodes[2 * v + 1];
      const len = Math.hypot(vx - ux, vz - uz);
      if (len < 10) return null;
      const d = Math.hypot(ux - centerX, uz - centerZ);
      return { u, v, d };
    };
    for (let attempt = 0; attempt < 80; attempt++) {
      const idx = pool[(seed * 97 + attempt * 131) % total];
      const c = evalEdge(idx);
      if (c && c.d >= minDist && c.d <= maxDist) return { u: c.u, v: c.v };
    }
    // Barrido completo: nunca devolver un tramo fuera del rango pedido.
    for (let k = 0; k < total; k++) {
      const c = evalEdge(pool[k]);
      if (c && c.d >= minDist && c.d <= maxDist) return { u: c.u, v: c.v };
    }
    return null;
  }

  _initCars() {
    if (!this.edges.length) return;
    const variants = ['pickup_minera', 'colectivo', 'bus_minero', 'sedan', 'colectivo', 'pickup_minera'];

    // Ruta minera: ejes sintéticos roadIdx=-1 que avanzan hacia el norte (-Z)
    const routeForward = this.routeForwardEdges;
    const routeCarCount = routeForward.length
      ? Math.max(0, Math.min(6, this.maxCars - 4))
      : 0;
    this.routeCarCount = routeCarCount;
    let routeIdx = 0;

    for (let i = 0; i < this.maxCars; i++) {
      const isRoute = routeCarCount > 0 && i >= this.maxCars - routeCarCount;
      let edge;
      if (isRoute) {
        const re = routeForward[routeIdx % routeForward.length];
        edge = { u: re[0], v: re[1] };
      } else {
        edge = this._pickSpawnEdge(this.focusStart.x, this.focusStart.z, 20, 220, i + 1)
          || this._pickSpawnEdge(this.focusStart.x, this.focusStart.z, 0, Infinity, i + 1);
        // Sin vía urbana real no se crea un auto de ciudad sobre un eje sintético.
        if (!edge) continue;
      }
      const variant = isRoute
        ? (routeIdx % 2 === 0 ? 'bus_minero' : 'pickup_minera')
        : variants[i % variants.length];
      const color = variant === 'colectivo'
        ? 0x1c1e22
        : (variant === 'bus_minero' ? 0xf0f4f8 : (variant === 'pickup_minera' ? (i % 2 === 0 ? 0xf4f4f2 : 0xc8232c) : CAR_PALETTE[i % CAR_PALETTE.length]));
      const veh = new VehicleController(this.THREE, { variant, color, x: 0, z: 0, groundAt: this.groundAt });
      this.group.add(veh.mesh);
      this.vehicles.push(veh);
      if (isRoute) routeIdx++;
      const ai = {
        vehicle: veh,
        route: isRoute,
        fromNode: edge.u,
        toNode: edge.v,
        progress: isRoute ? (routeIdx * 0.31) % 0.9 : (i * 0.19) % 0.85,
        speed: 7.5 + (i % 4) * 1.4,
        cruiseSpeed: isRoute
          ? (variant === 'bus_minero' ? 11 : 14)
          : (variant === 'bus_minero' ? 6.8 + (i % 3) : 8.5 + (i % 4) * 1.5),
      };
      this._placeAiCar(ai);
      this.cars.push(ai);
    }
    this.cityCarCount = this.cars.filter((c) => !c.route).length;
  }

  _placeAiCar(ai) {
    const ux = this.nodes[2 * ai.fromNode], uz = this.nodes[2 * ai.fromNode + 1];
    const vx = this.nodes[2 * ai.toNode], vz = this.nodes[2 * ai.toNode + 1];
    const dx = vx - ux, dz = vz - uz;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len, dirZ = dz / len;
    // En Chile se conduce por la pista derecha: perpendicular derecha a (dirX, dirZ) en plano (X=Este, Z=Sur) es (-dirZ, dirX)
    const rightX = -dirZ;
    const rightZ = dirX;
    const laneOffset = 1.85;

    ai.vehicle.x = ux + dx * ai.progress + rightX * laneOffset;
    ai.vehicle.z = uz + dz * ai.progress + rightZ * laneOffset;
    ai.vehicle.yaw = Math.atan2(-dirX, -dirZ);
    ai.vehicle._syncTransform();
  }

  _initPeds() {
    const count = this.maxPeds;
    const archetypes = [
      { id: 'minero', label: 'Minero de turno', jacket: 0xf27d16, helmet: 0xf7d02c },
      { id: 'cobreloa', label: 'Hincha de Cobreloa', jacket: 0xe6651c, helmet: null },
      { id: 'vecino', label: 'Vecino de Calama', jacket: 0x3b6e9c, helmet: null },
      { id: 'estudiante', label: 'Estudiante', jacket: 0x2d8a6e, helmet: null },
      { id: 'minero', label: 'Técnico Codelco', jacket: 0xd9e021, helmet: 0xf7f7f7 },
      { id: 'vecino', label: 'Comerciante', jacket: 0x9b3b48, helmet: null },
    ];
    for (let i = 0; i < count; i++) {
      const arch = archetypes[i % archetypes.length];
      const built = PlayerController.createCharacterMesh(this.THREE, arch.jacket);
      const mesh = built.root;
      if (arch.helmet !== null) {
        const helmet = new this.THREE.Mesh(
          new this.THREE.SphereGeometry(0.24, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
          new this.THREE.MeshLambertMaterial({ color: arch.helmet })
        );
        helmet.position.set(0, 1.54, 0);
        mesh.add(helmet);
      }
      mesh.scale.setScalar(0.94 + (i % 3) * 0.04);
      this.group.add(mesh);

      // Distribuir entre Plaza 23 de Marzo, Paseo Ramírez y veredas cercanas
      const angle = (i / count) * Math.PI * 2;
      const rad = 10 + (i * 11) % 95;
      const startX = -15 + Math.cos(angle) * rad;
      const startZ = -2 + Math.sin(angle) * rad;

      this.peds.push({
        mesh,
        archetype: arch.id,
        roleLabel: arch.label,
        leftLeg: built.leftLegPivot,
        rightLeg: built.rightLegPivot,
        leftArm: built.leftArmPivot,
        rightArm: built.rightArmPivot,
        x: startX,
        z: startZ,
        dirAngle: angle + Math.PI * 0.5,
        speed: 1.25 + (i % 4) * 0.22,
        phase: i * 1.1,
        timer: 3 + (i % 5),
      });
    }
  }

  findNearestNpc(px, pz, maxDist = 5.5) {
    let best = null;
    let bestD2 = maxDist * maxDist;
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      const dx = p.x - px, dz = p.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best;
  }

  setQuakeIntensity(q) {
    this.quakeIntensity = Math.max(0, Math.min(1, Number(q) || 0));
  }

  findClosestEnterableVehicle(px, pz, maxDist = 4.4, extraVehicles = []) {
    let best = null;
    let bestD2 = maxDist * maxDist;
    for (let i = 0; i < extraVehicles.length; i++) {
      const v = extraVehicles[i];
      if (!v || v.isPlayerDriven) continue;
      const dx = v.x - px, dz = v.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = v;
      }
    }
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (!v || v.isPlayerDriven) continue;
      if (v.mesh && v.mesh.visible === false) continue; // inactivo por densidad horaria
      const dx = v.x - px, dz = v.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = v;
      }
    }
    return best;
  }

  update(dt, focusX = 0, focusZ = 0, timeSec = 0, colliderGrid = null) {
    const hour = Number.isFinite(this.clock?.hour) ? this.clock.hour : 10.5;
    const cityDensity = densityAt(hour, 'city');
    const cityTotal = this.cityCarCount ?? this.cars.length;
    const activeCityLimit = Math.max(1, Math.min(cityTotal, Math.ceil(cityTotal * cityDensity)));
    // Ruta minera: la actividad sigue los turnos (07:00 / 19:00); de
    // madrugada queda una unidad de apoyo y nunca supera la flota asignada.
    const routeDensity = densityAt(hour, 'route');
    const routeTotal = this.routeCarCount ?? 0;
    const activeRouteLimit = routeTotal > 0
      ? Math.max(1, Math.min(routeTotal, Math.round(routeTotal * routeDensity)))
      : 0;

    // Clasificar activos ANTES de mover: los autos ocultos por densidad no
    // deben frenar a los activos como si fueran líderes detenidos en el tramo.
    const activeFlags = new Uint8Array(this.cars.length);
    let citySeen = 0;
    let routeSeen = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const ai = this.cars[i];
      const veh = ai.vehicle;
      if (veh.isPlayerDriven || veh.claimedByPlayer) {
        activeFlags[i] = 1;
      } else if (ai.route) {
        if (routeSeen++ < activeRouteLimit) activeFlags[i] = 1;
      } else if (citySeen++ < activeCityLimit) {
        activeFlags[i] = 1;
      }
    }

    // 1. Actualizar autos IA
    for (let i = 0; i < this.cars.length; i++) {
      const ai = this.cars[i];
      const veh = ai.vehicle;
      if (veh.isPlayerDriven) {
        veh.mesh.visible = true;
        continue;
      }
      if (veh.claimedByPlayer) {
        if (Math.abs(veh.speed) > 0.02) {
          veh.update(dt, { throttle: 0, steer: 0, handbrake: true }, colliderGrid);
        }
        veh.mesh.visible = Math.hypot(veh.x - focusX, veh.z - focusZ) <= 240;
        continue;
      }

      // Densidad horaria: autos inactivos (ciudad o Ruta 24) se ocultan y no
      // se mueven ni participan del seguimiento de líderes.
      if (!activeFlags[i]) {
        veh.mesh.visible = false;
        continue;
      }

      const ux = this.nodes[2 * ai.fromNode], uz = this.nodes[2 * ai.fromNode + 1];
      const vx = this.nodes[2 * ai.toNode], vz = this.nodes[2 * ai.toNode + 1];
      const dx = vx - ux, dz = vz - uz;
      const segLen = Math.max(1, Math.hypot(dx, dz));
      const remDist = (1 - ai.progress) * segLen;

      // Verificar semáforo y distancia de seguridad con otros vehículos en el mismo tramo (evita apilamientos)
      let mustStop = false;
      if (this.propsCtrl && this.signalNodes.has(ai.toNode) && remDist < 11.5 && remDist > 2.0) {
        const axis = Math.abs(dz) >= Math.abs(dx) ? 'ns' : 'ew';
        const state = this.propsCtrl.getSignalStateAt(vx, vz, timeSec, axis);
        if (state === 'red') {
          mustStop = true;
        }
      }
      if (!mustStop) {
        for (let j = 0; j < this.cars.length; j++) {
          if (i === j || !activeFlags[j]) continue;
          const other = this.cars[j];
          if (other.vehicle.isPlayerDriven || other.vehicle.claimedByPlayer) continue;
          if (other.fromNode === ai.fromNode && other.toNode === ai.toNode) {
            const gap = (other.progress - ai.progress) * segLen;
            if (gap > 0 && gap < 8.5) {
              mustStop = true;
              break;
            }
          }
        }
      }

      const quakeStop = (this.quakeIntensity || 0) > 0.18;
      const flowFactor = ai.route
        ? (isShiftWindow(hour) ? 1.15 : 0.9)
        : 1 - 0.3 * cityDensity;
      const targetSpd = (mustStop || quakeStop) ? 0 : ai.cruiseSpeed * flowFactor;
      ai.speed += (targetSpd - ai.speed) * Math.min(1, dt * ((mustStop || quakeStop) ? 7.5 : 3.5));
      const hazardBlink = quakeStop && Math.floor(timeSec * 4) % 2 === 0;
      veh.braking = (mustStop && ai.speed > 0.2) || hazardBlink;
      veh.brakeLightMat.color.setHex(veh.braking ? (hazardBlink ? 0xffa61a : 0xff2a22) : 0x6e1414);

      ai.progress += (ai.speed * dt) / segLen;

      if (ai.progress >= 1.0) {
        const prev = ai.fromNode;
        const curr = ai.toNode;
        const neighbors = this.adj.get(curr) || [];
        // Cada flota queda confinada a su dominio vial: la Ruta 24 solo usa
        // ejes roadIdx=-1 (nunca el ramal Hales -2 ni el empalme OSM -3) y los
        // autos urbanos solo ejes OSM roadIdx>=0 (nunca suben a la ruta).
        const inDomain = neighbors.filter((e) => (
          ai.route ? e.roadIdx === -1 : (e.roadIdx ?? 0) >= 0
        ));
        let candidates = inDomain.filter((e) => e.to !== prev);
        if (!candidates.length) candidates = inDomain;

        if (candidates.length) {
          const pick = candidates[(i + Math.floor(timeSec)) % candidates.length];
          ai.fromNode = curr;
          ai.toNode = pick.to;
          ai.progress = 0;
        } else if (ai.route) {
          const fwd = this.routeForwardEdges;
          if (fwd.length) {
            const re = fwd[(i + Math.floor(timeSec)) % fwd.length];
            ai.fromNode = re[0];
            ai.toNode = re[1];
            ai.progress = 0;
          }
        } else {
          const resp = this._pickSpawnEdge(focusX, focusZ, 95, 210, i + Math.floor(timeSec));
          if (resp) {
            ai.fromNode = resp.u;
            ai.toNode = resp.v;
            ai.progress = 0;
          }
        }
      }

      this._placeAiCar(ai);
      for (const w of veh.wheels) {
        w.spinPivot.rotation.x -= (ai.speed * dt) / w.radius;
      }

      // Reciclar autos urbanos muy lejanos y ocultar más allá de 145m para cuidar
      // draw calls en GT 640. Los de Ruta 24 NO se reciclan a la ciudad: siguen
      // su recorrido minero aunque el jugador esté lejos (solo se ocultan).
      const carDist = Math.hypot(veh.x - focusX, veh.z - focusZ);
      veh.mesh.visible = carDist <= 145;
      if (!ai.route && carDist > 265 && this.edges.length > 8) {
        const resp = this._pickSpawnEdge(focusX, focusZ, 105, 195, i * 13 + Math.floor(timeSec));
        if (resp) {
          ai.fromNode = resp.u;
          ai.toNode = resp.v;
          ai.progress = 0.1;
          this._placeAiCar(ai);
        }
      }
    }

    // 2. Actualizar peatones cercanos (cantidad activa según hora)
    const activePedLimit = Math.max(2, Math.round(this.peds.length * pedDensityAt(hour)));
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (i >= activePedLimit) {
        p.mesh.visible = false;
        continue;
      }
      const qPanicked = (this.quakeIntensity || 0) > 0.18;
      p.timer -= dt;
      if (p.timer <= 0) {
        p.dirAngle += ((i % 2 === 0 ? 1 : -1) * 0.65);
        p.timer = 3.5 + (i % 4);
      }

      const moveSpd = qPanicked ? 0 : p.speed;
      const nx = p.x + Math.cos(p.dirAngle) * moveSpd * dt;
      const nz = p.z + Math.sin(p.dirAngle) * moveSpd * dt;

      if (colliderGrid) {
        const res = colliderGrid.resolveCircle(nx, nz, 0.42);
        if (res.hit) {
          p.dirAngle += Math.PI * 0.65;
        }
        p.x = res.x;
        p.z = res.z;
      } else {
        p.x = nx;
        p.z = nz;
      }

      // Ocultar más allá de 95m y reubicar si se aleja > 165m para cuidar draw calls en GT 640
      const pedDist = Math.hypot(p.x - focusX, p.z - focusZ);
      p.mesh.visible = pedDist <= 95;
      if (pedDist > 165) {
        const a = (i * 2.1 + timeSec * 0.3) % (Math.PI * 2);
        let rx = focusX + Math.cos(a) * 85;
        let rz = focusZ + Math.sin(a) * 85;
        if (colliderGrid) {
          const safe = colliderGrid.resolveCircle(rx, rz, 0.6);
          rx = safe.x;
          rz = safe.z;
        }
        p.x = rx;
        p.z = rz;
      }

      if (!qPanicked) {
        p.phase += dt * 5.8;
        const swing = Math.sin(p.phase) * 0.42;
        p.leftLeg.rotation.x = swing;
        p.rightLeg.rotation.x = -swing;
        p.leftArm.rotation.x = -swing * 0.7;
        p.rightArm.rotation.x = swing * 0.7;
        p.mesh.position.set(p.x, this.groundAt ? this.groundAt(p.x, p.z) : 0, p.z);
      } else {
        // Durante sismo los NPCs se agachan brevemente en alerta
        p.leftLeg.rotation.x = 0.4;
        p.rightLeg.rotation.x = -0.3;
        p.leftArm.rotation.x = -1.2;
        p.rightArm.rotation.x = -1.2;
        p.mesh.position.set(p.x, (this.groundAt ? this.groundAt(p.x, p.z) : 0) - 0.22, p.z);
      }
      p.mesh.rotation.y = Math.atan2(-Math.cos(p.dirAngle), -Math.sin(p.dirAngle));
    }
  }
}
