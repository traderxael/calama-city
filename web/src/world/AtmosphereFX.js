/**
 * Atmósfera dinámica del Desierto de Atacama (estilo GTA V):
 * - Cielo gradiente continuo según la hora del juego (amanecer cobrizo, cielo zafiro, atardecer, noche)
 * - 1.100 estrellas brillantes de Atacama visibles al anochecer + Sol y Luna
 * - Partículas de viento/polvo cobrizo (se intensifican en la tarde de Calama y durante terremotos)
 * - Baliza vertical luminosa 3D (waypoint GTA) en el destino GPS o contrato activo
 */

function lerpColor(THREE, aHex, bHex, t) {
  const c = new THREE.Color(aHex);
  c.lerp(new THREE.Color(bHex), Math.max(0, Math.min(1, t)));
  return c;
}

/**
 * Distancia de corte (camera.far) contextual: nítida en la ciudad y crece de
 * forma continua al acercarse al norte minero para ver el rajo real sin saltos
 * bruscos de plano lejano al cruzar un umbral.
 */
export function contextualFarAt(baseFar, z) {
  const MINE_FAR = 32000;
  const t = Math.max(0, Math.min(1, (-4500 - z) / 4500));
  const s = t * t * (3 - 2 * t);
  return baseFar + (MINE_FAR - baseFar) * s;
}

export function createAtmosphereFX(THREE) {
  const group = new THREE.Group();
  group.name = 'AtmosferaAtacama';

  // 1. Sky dome procedural con ShaderMaterial ligero
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x2a6fb3) },
    horizonColor: { value: new THREE.Color(0xc8dcf0) },
    sunDir: { value: new THREE.Vector3(0.4, 0.7, -0.4).normalize() },
    sunColor: { value: new THREE.Color(0xfff1c4) },
  };
  const skyGeo = new THREE.SphereGeometry(6800, 24, 14);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(vWorldPos.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.55));
        float sunAmt = max(dot(vWorldPos, sunDir), 0.0);
        col += sunColor * (pow(sunAmt, 14.0) * 0.25 + pow(sunAmt, 180.0) * 0.75);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // 2. Campo estelar de Atacama (1.100 estrellas)
  const starCount = 1100;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = ((i * 2.399963) % (Math.PI * 2));
    const u = ((i * 73) % 997) / 997;
    const phi = Math.acos(0.08 + u * 0.92);
    const r = 6400;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPos[i * 3 + 1] = Math.cos(phi) * r;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xf6f8ff,
    size: 22,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  group.add(stars);

  // 3. Partículas de polvo / viento vespertino de Calama
  const dustCount = 360;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (((i * 197) % 1000) / 1000 - 0.5) * 140;
    dustPos[i * 3 + 1] = ((i * 89) % 1000) / 1000 * 24 + 0.6;
    dustPos[i * 3 + 2] = (((i * 313) % 1000) / 1000 - 0.5) * 140;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xd9a878,
    size: 0.75,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);

  // 4. Baliza vertical luminosa 3D (GTA Waypoint / Contrato)
  const beaconGroup = new THREE.Group();
  beaconGroup.visible = false;
  const beamGeo = new THREE.CylinderGeometry(1.1, 2.8, 170, 12, 1, true);
  beamGeo.translate(0, 85, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x36d6ff,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  const ringGeo = new THREE.TorusGeometry(6.5, 0.55, 8, 24);
  ringGeo.rotateX(Math.PI * 0.5);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf5c242,
    transparent: true,
    opacity: 0.85,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 3.0;
  beaconGroup.add(beam, ring);
  group.add(beaconGroup);

  const setWaypoint = (x, z, colorHex = 0x36d6ff, y = 0) => {
    if (x == null || z == null) {
      beaconGroup.visible = false;
      return;
    }
    beaconGroup.visible = true;
    beaconGroup.position.set(x, Number.isFinite(y) ? y : 0, z);
    beamMat.color.setHex(colorHex);
  };

  const update = (dt, elapsedSec, focusX, focusZ, clock, lights, world, quakeDustBoost = 0, weatherData = null) => {
    const hour = clock.hour;
    const elev = clock.sunElevation;
    const ang = ((hour - 6) / 24) * Math.PI * 2;
    const sx = Math.cos(ang);
    const sy = Math.max(-0.5, elev);
    const sz = -0.38;
    skyUniforms.sunDir.value.set(sx, sy, sz).normalize();

    let topC, horC, fogC, sunC, sunInt, hemiSky, hemiGround, hemiInt, lampHex, starOp, windowEmissive;

    if (elev > 0.24) {
      // Día radiante de Atacama
      topC = lerpColor(THREE, 0x3474b8, 0x1c5ea8, Math.min(1, elev));
      horC = lerpColor(THREE, 0xd8d8cc, 0xc3d9ee, Math.min(1, elev));
      fogC = horC.clone();
      sunC = new THREE.Color(0xfff1cf);
      sunInt = 1.48;
      hemiSky = 0xdbeeff;
      hemiGround = 0x9b7e5c;
      hemiInt = 0.88;
      lampHex = 0x5c5b57;
      starOp = 0;
      windowEmissive = 0;
    } else if (elev > -0.14) {
      // Amanecer / Atardecer cobrizo
      const k = (elev + 0.14) / 0.38;
      topC = lerpColor(THREE, 0x14203b, 0x62507c, k);
      horC = lerpColor(THREE, 0x563948, 0xe88b52, k);
      fogC = lerpColor(THREE, 0x2c2838, 0xd88e5d, k);
      sunC = new THREE.Color(0xff9c54);
      sunInt = 0.25 + k * 0.9;
      hemiSky = 0xf7b082;
      hemiGround = 0x544037;
      hemiInt = 0.45 + k * 0.22;
      lampHex = 0xffdd94;
      starOp = Math.max(0, (1 - k) * 0.72);
      windowEmissive = Math.max(0, (1 - k) * 0.35);
    } else {
      // Noche despejada de Atacama
      topC = new THREE.Color(0x060b16);
      horC = new THREE.Color(0x162238);
      fogC = new THREE.Color(0x131d2f);
      sunC = new THREE.Color(0x7ca2dc);
      sunInt = 0.32;
      hemiSky = 0x3b588c;
      hemiGround = 0x1a1e26;
      hemiInt = 0.44;
      lampHex = 0xffe4a1;
      starOp = 0.92;
      windowEmissive = 0.45;
    }

    skyUniforms.topColor.value.copy(topC);
    skyUniforms.horizonColor.value.copy(horC);
    skyUniforms.sunColor.value.copy(sunC);
    starMat.opacity = starOp;

    if (lights?.sunLight) {
      lights.sunLight.color.copy(sunC);
      lights.sunLight.intensity = sunInt;
      lights.sunLight.position.set(sx * 900, Math.max(120, sy * 900), sz * 900);
    }
    if (lights?.hemiLight) {
      lights.hemiLight.color.setHex(hemiSky);
      lights.hemiLight.groundColor.setHex(hemiGround);
      lights.hemiLight.intensity = hemiInt;
    }
    if (lights?.scene?.fog) {
      lights.scene.fog.color.copy(fogC);
      // De día el rajo real (~20 km al norte) debe verse como silueta con
      // calina desértica; de noche la vista útil vuelve a la ciudad.
      let fogNear, fogFar;
      if (elev < -0.1) {
        fogNear = 380;
        fogFar = 2600;
      } else if (elev < 0.24) {
        fogNear = 620;
        fogFar = 15000;
      } else {
        fogNear = 700;
        fogFar = 24000;
      }
      // La niebla debe cerrar antes del plano de corte de la cámara: si la
      // calina se extendía a 24 km con camera.far ~8 km, el terreno lejano se
      // recortaba en seco contra el cielo.
      const camFar = Number(lights?.camera?.far);
      if (Number.isFinite(camFar) && camFar > 100) {
        fogFar = Math.min(fogFar, camFar * 0.96);
        fogNear = Math.min(fogNear, Math.max(20, fogFar * 0.3));
      }
      lights.scene.fog.near = fogNear;
      lights.scene.fog.far = Math.max(fogNear + 1, fogFar);
    }
    if (lights?.scene) {
      lights.scene.background = fogC;
    }
    if (world?.propsCtrl?.lampHeadMat) {
      world.propsCtrl.lampHeadMat.color.setHex(lampHex);
    }
    // Iluminar sutilmente fachadas de edificios en la noche (efecto ciudad viva)
    if (world?.buildingMaterials && windowEmissive > 0.02) {
      for (const m of Object.values(world.buildingMaterials)) {
        if (m?.emissive) {
          m.emissive.setRGB(windowEmissive * 0.25, windowEmissive * 0.19, windowEmissive * 0.11);
        }
      }
    } else if (world?.buildingMaterials) {
      for (const m of Object.values(world.buildingMaterials)) {
        if (m?.emissive) m.emissive.setRGB(0, 0, 0);
      }
    }

    // Mover cielo y estrellas con la cámara
    skyDome.position.set(focusX, 0, focusZ);
    stars.position.set(focusX, 0, focusZ);

    // Partículas de polvo y viento: real de Open-Meteo si está disponible
    const liveWind = Number(weatherData?.windKmh);
    const baseWind = Number.isFinite(liveWind) ? Math.max(2, liveWind) : clock.isAfternoonWind ? 18 : 6.5;
    const windSpeed = baseWind + quakeDustBoost * 24;
    const windOpacityFactor = Math.max(0.35, Math.min(1.7, baseWind / 18));
    dustMat.opacity = Math.min(0.68, (clock.isAfternoonWind ? 0.34 : 0.15) * windOpacityFactor + quakeDustBoost * 0.26);
    const arr = dustGeo.attributes.position.array;
    for (let i = 0; i < dustCount; i++) {
      let px = arr[i * 3] - windSpeed * dt;
      let py = arr[i * 3 + 1] + Math.sin(elapsedSec * 1.8 + i) * 0.4 * dt;
      let pz = arr[i * 3 + 2] + windSpeed * 0.35 * dt;
      if (px < -70) px += 140;
      if (pz > 70) pz -= 140;
      if (py < 0.4) py = 2.0;
      if (py > 25) py = 1.5;
      arr[i * 3] = px;
      arr[i * 3 + 1] = py;
      arr[i * 3 + 2] = pz;
    }
    dustGeo.attributes.position.needsUpdate = true;
    dust.position.set(focusX, 0, focusZ);

    if (beaconGroup.visible) {
      ring.rotation.z = elapsedSec * 1.4;
      ring.position.y = 3.2 + Math.sin(elapsedSec * 3.0) * 1.2;
      beamMat.opacity = 0.22 + Math.sin(elapsedSec * 2.5) * 0.08;
    }
  };

  return { group, setWaypoint, update };
}
