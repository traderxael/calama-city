# Calama City

Juego 3D sandbox en el centro de Calama, Chile. Recorre la Plaza 23 de Marzo, las calles del centro y conduce un coche.

Motor Unity: **Unity 6000.6.5f1** — **Built-in Render Pipeline** (sin URP).
Escena jugable Unity: `Assets/Scenes/CalamaCity.unity`.
Versión Web 3D (**Three.js + OpenStreetMap escala 1:1**): carpeta [`web/`](web/index.html) — en vivo en **[GitHub Pages](https://traderxael.github.io/calama-city/)**.
Plan de mejoras interactivo (auditoría Unity + Web): **[Plan de mejoras en GitHub Pages](https://traderxael.github.io/calama-city/plan-mejoras.html)**.

## Versión Web 3D en Three.js (`web/`)

Recreación jugable en navegador a escala real (`1 unidad = 1 metro`, origen en Plaza 23 de Marzo) construida a partir de datos reales de **OpenStreetMap** (`web/data/calama_map.json`):
- **3.005 tramos de calles reales** con nombres, sentidos `oneway`, **209 semáforos reales** y **651 pasos de cebra**.
- **9.448 edificaciones** (1.177 huellas reales OSM + 8.271 de relleno urbano respetando veredas, plazas, parques, vía férrea FCAB y Río Loa).
- **16 hitos nombrados en mapa OSM + 4 zonas expandidas (20 hitos totales):** Catedral San Juan Bautista, Plaza 23 de Marzo, Ilustre Municipalidad, Paseo Eleuterio Ramírez y Monumento al Minero, Edificio Corporativo Codelco Norte, Estadio Zorros del Desierto, Mall Plaza, Terminal de Buses, Parque El Loa, Hospital del Cobre, Colegio Chuquicamata, Clínica Mutual, Club/Sede Cobreloa, Dinosaurios del Parque, **Rajo Abierto Chuquicamata** (con camiones CAEX en movimiento y Patio 7), **Mina Ministro Hales** (domo de concentrado y correa cubierta), **Parque Eólico Valle de Los Vientos (90 MW)** (10 aerogeneradores animados) y **Obelisco Batalla de Topáter**.
- **Experiencia tipo GTA V en Calama:** ciclo solar continuo de 24 h (cielo gradiente + 1.100 estrellas de Atacama + polvo/viento vespertino), **reloj y calendario (`1× / 10× / 30×`) con terremoto mensual automático** (ondas P/S/réplica, sacudida de cámara, estruendo sísmico Web Audio, alerta SENAPRED, reacción de autos y NPCs), **Radio El Loa** con titulares reales de Calama (2026), **contratos con recompensas en CLP (`$`) y baliza 3D**, **NPCs con arquetipos locales y diálogos (`G`)**, camionetas mineras con **pértiga/baliza Sernageomin** y **buses mineros de turno**.
- **434 POIs reales** buscables con GPS A* (con MinHeap binario y adyacencia cacheada), mapa categorizado con contornos de las minas y renderizado vectorial con índice espacial.
- **Región minera a escala real:** **Chuquicamata** en su bbox OSM real (centro ~(2801, −20189) m, radios 1564×2616 m, 1000 m de profundidad, ~17,6 km de viaje por la **Ruta 24** desde Balmaceda) y **Ministro Hales** en su bbox OSM (~(1400, −9008) m), con terreno norte elevado +600 m, rajos aterrazados en una sola geometría, flota CAEX por niveles, excavadora, tortas de estéril y Mirador Patio 7 en voladizo sobre el borde sur. Ver `docs/real-calama-references.md` y `web/src/world/TerrainNorth.js`.
- **Tráfico “en vivo” por reloj chileno:** densidad vehicular/peatonal según hora (calma nocturna, cambio de turno minero 07:00/19:00, punta 17–20 h), buses y camionetas mineras circulando por la Ruta 24, y colas en semáforos. GitHub Pages es estático, así que no hay datos de tráfico de Google/Waze: es simulación horaria. El **clima sí es real** vía Open-Meteo (sin clave): temperatura y viento de Calama en el HUD, alimentando polvo y viento.
- **Héroes Blender → GLB:** Catedral San Juan Bautista, CAEX, excavadora y bus minero modelados en Blender 5.3 (`Tools/blender/build_heroes.py`), GLB <60 KB con fallback procedural. Rebuild con `blender -b --factory-startup --python Tools/blender/build_heroes.py`.
- **Conducción, tráfico IA con distancia de seguridad**, audio procedural (**Web Audio API**: motor, frenos, claxon `H`, pasos, brisa desértica), **guardado automático en `localStorage`** y progreso de exploración de hitos.
- **Controles táctiles mejorados** (`touchcancel`, saltar/freno, claxon, paneo táctil del mapa GPS).

```bash
# Ejecutar localmente sin compilación
python -m http.server 8080 --directory web
# Abrir http://localhost:8080

# Regenerar dataset cartográfico desde OSM y correr suites de pruebas Web + Datos
python Tools/generar_datos_web.py
python -m unittest discover -s tests -p "test_*.py" -v
node --test tests/web/*.test.mjs
```

El workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) ejecuta las pruebas Python y Node antes de publicar `./web` en **GitHub Pages** (en Settings → Pages elegir *Source: GitHub Actions*).

## Cómo abrir (Unity 6)

1. Unity Hub → Add project → esta carpeta, con Unity **6000.6.5f1**.
2. Abrir `Assets/Scenes/CalamaCity.unity` y darle Play.
3. Si la escena falta o quieres regenerarla: menú **Calama City → Reconstruir escena jugable**.

La escena solo contiene un GameObject con `ArranqueCalamaCity`. Al iniciar, ese componente construye en runtime la ciudad procedural, el jugador, el coche, la cámara y el HUD. La ciudad usa una semilla fija, así que siempre se ve igual.

## Controles

| Acción | Unity | Web |
|--------|-------|-----|
| Mover personaje / Conducir | `WASD` | `WASD` / Flechas |
| Correr | `Shift` + `WASD` | `Shift` + `WASD` |
| Saltar / Freno de mano | `ESPACIO` | `ESPACIO` |
| Entrar/salir del coche | `E` | `E` / `F` |
| Hablar con NPC local | — | `G` |
| Claxon | — | `H` |
| Simular terremoto mensual | — | `K` |
| Cambiar contrato | — | `R` |
| Mapa GPS | — | `M` |
| Cámara | — | `C` |
| Ciclo solar / Adelantar +4h | — | `T` |
| Pausa | `ESC` | `ESC` |

## Arquitectura técnica

- **Unity (`Assets/Scripts/`, asmdef `CalamaCity`)**:
  - `Core`: `ArranqueCalamaCity`, `GameManager`, `CiudadManager`, `Materiales`, `Utilidades`.
  - `Ciudad`: `GeneradorPlaza23DeMarzo`, `GeneradorCalles`, `GeneradorEdificios`.
  - `Player` / `Vehiculo` / `Camaras` / `UI`: `PersonajeController`, `GestorVehiculo`, `VehiculoController` (+ `partial VehiculoVelocidad`), `GeneradorCocheSimple`, `CamaraTerceraPersona`, `HUDVehiculo`, `Minimapa`.
- **Web (`web/src/`, ES modules sin bundler)**:
  - `world/`: `WorldBuilder`, `BuildingMesh`, `RoadNetworkMesh`, `StreetProps`, `Landmarks3D`, `ProceduralTextures`.
  - `entities/`: `PlayerController`, `VehicleController`, `TrafficAndPeds`, `ThirdPersonCamera`.
  - `physics/`: `SpatialGrid`.
  - `ui/`: `HUD`, `MapGPS`.
  - `core/` & `audio/`: `SaveSystem`, `MissionSystem`, `AudioSystem`.
  - `utils/`: `Geometry2D`.
- **Pipeline de datos**: `Tools/generar_datos_web.py` extrae y genera `web/data/calama_map.json`.

## Verificación y CI

```bash
# Tests Web + Datos (corren también en GitHub Actions antes de publicar Pages)
python -m pip install pillow  # dependencia de Tools/generar_datos_web.py
python -m unittest discover -s tests -p "test_*.py" -v
node --test tests/web/*.test.mjs

# Ajusta UNITY a tu instalación de Unity 6000.6.5f1
UNITY="C:/Program Files/Unity/Hub/Editor/6000.6.5f1/Editor/Unity.exe"

# Tests EditMode
"$UNITY" -batchmode -projectPath . -runTests -testPlatform EditMode \
  -testResults TestResults/editmode.xml

# Tests PlayMode (física del coche)
"$UNITY" -batchmode -projectPath . -runTests -testPlatform PlayMode \
  -testResults TestResults/playmode.xml

# Build de Windows
"$UNITY" -batchmode -projectPath . \
  -buildWindows64Player Builds/Windows/CalamaCity.exe -quit
```

## Guía de contribución

1. Haz fork o rama descriptiva (`feat/...`, `fix/...`, `docs/...`).
2. Para cambios en `web/` o `Tools/`, agrega o actualiza tests en `tests/web/*.test.mjs` o `tests/test_*.py` y verifica que pasen localmente.
3. Para cambios en `Assets/Scripts/`, mantén compatibilidad con **Unity 6000.6.5f1 (Built-in RP)** y el `asmdef` `CalamaCity`, añadiendo cobertura EditMode/PlayMode cuando aplique.
4. Actualiza `docs/ROADMAP.md`, `PLAN.md` y [`web/plan-mejoras.html`](web/plan-mejoras.html) si cambias el estado de una iniciativa o las métricas del dataset.

## Estado actual

- **Unity (Fase 6):** compilación limpia en Built-in RP, escena procedural, `WheelCollider`, HUD/minimapa y tests EditMode/PlayMode. Pendiente: peatones/tráfico con `NavMesh`, audio, guardado, misiones y optimización de batching/LOD.
- **Web 3D (`web/`):** mapa OSM real (`9.448` edificios, `3.005` tramos viales, `434` POIs), audio procedural, guardado `localStorage`, exploración de hitos, tráfico con distancia de seguridad, A* con MinHeap cacheado y CI previo al despliegue de Pages.

## Documentación

- [`web/plan-mejoras.html`](web/plan-mejoras.html) — auditoría senior y hoja de ruta priorizada interactiva
- [`DESIGN.md`](DESIGN.md) — diseño del juego
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — fases de desarrollo
- [`PLAN.md`](PLAN.md) — plan técnico post-Fase 5
- [`docs/RESEARCH-LOG.md`](docs/RESEARCH-LOG.md) — evidencia y decisiones técnicas

## Licencia

MIT
