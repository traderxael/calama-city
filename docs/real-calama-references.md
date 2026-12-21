# Referencias reales para Calama City (web)

Fuentes revisadas el 2026-12-20 para modelar la versión web de GitHub Pages
"como la realidad". No se copiaron fotos al repo; solo se usaron como
referencia visual. Las fotos de Wikimedia Commons tienen licencias CC
atribuibles por autor, por eso se enlazan y no se embeben.

## Chuquicamata

- Wikipedia ES "Chuquicamata": rajo elíptico de ~950 ha, 5 km de largo,
  3 km de ancho y ~1 km de profundidad, a ~15 km al norte de Calama y
  ~2870 msnm. (La infobox invierte largo/ancho respecto al cuerpo del
  artículo; manda el bbox OSM de abajo.)
- OSM (landuse=quarry "Mina Chuquicamata"): bbox lon -68,91518..-68,88477,
  lat -22,30347..-22,25615 => 3,13 km E-O x 5,23 km N-S, centro
  (-22,27981; -68,89998). Transformado a mundo: (2801, -20189),
  radios 1564 x 2616 m. Así quedó en `web/src/world/TerrainNorth.js`.
- Foto panorámica de referencia (Wikimedia Commons):
  "Mina de Chuquicamata, Calama, Chile, 2016-02-01, DD 110-112 PAN.JPG"
  https://commons.wikimedia.org/wiki/File:Mina_de_Chuquicamata,_Calama,_Chile,_2016-02-01,_DD_110-112_PAN.JPG
- Foto CAEX Komatsu de referencia (Wikimedia Commons):
  "Mina de Chuquicamata, Calama, Chile, 2016-02-01, DD 114.JPG"
  https://commons.wikimedia.org/wiki/File:Mina_de_Chuquicamata,_Calama,_Chile,_2016-02-01,_DD_114.JPG

## Ministro Hales

- Wikipedia ES "Ministro Hales": mina a cielo abierto de cobre y plata
  operada por Codelco; el complejo integra Chuquicamata y el acceso es por
  el bypass de la Ruta 24.
- OSM (landuse=quarry "Mina Ministro Hales"): bbox lon -68,92056..-68,90663,
  lat -22,39139..-22,37045 => centro (-22,38092; -68,91359), mundo
  ~(1400, -9008), radios ~716 x 1158 m. La profundidad pública no aparece
  en las fuentes revisadas: el juego usa 280 m visuales.

## Calama (ciudad)

- Wikipedia EN "Calama, Chile": desierto de Atacama, ~2260 msnm, Río Loa,
  precipitación media ~5 mm/año, vientos suaves del este en la mañana y
  fuertes del oeste en la tarde, cerros andinos al este y Sierra Moreno /
  cerros Chuquicamata al norte-oeste.
- Origen cartográfico del juego: Plaza 23 de Marzo (-22,4624; -68,9272),
  el mismo origen del dataset OSM (`web/data/calama_map.json`).

## Tráfico "en vivo" (alcance honesto)

GitHub Pages es estático: no puede ocultar claves de APIs de tráfico.
El plan aprobado simula el tráfico con reloj chileno (puntas y cambios de
turno mineros) y usa clima real gratuito de Open-Meteo (sin clave).
