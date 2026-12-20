/**
 * Noticias y cultura real verificada de Calama (fuentes consultadas dic. 2026)
 * más líneas de diálogo locales por arquetipo de NPC.
 */

export const CALAMA_NEWS_ITEMS = [
  {
    tag: 'MINERÍA',
    text: 'Codelco descarta cierre de División Chuquicamata y evalúa extender el rajo (fases 49 Norte/Este) hasta 2038 junto a la operación subterránea.',
    source: 'Maray / Atacama Noticias · dic 2026',
  },
  {
    tag: 'SISMO',
    text: 'Registro regional: tras el fuerte sismo 6,9 al SE de Calama (mayo 2026) hubo múltiples réplicas; SHOA descartó tsunami por ciudad interior.',
    source: 'Meganoticias / TVN · 2026',
  },
  {
    tag: 'DEPORTE',
    text: 'Cobreloa pelea la parte alta de la Primera B y defiende la localía en el Estadio Zorros del Desierto.',
    source: 'TVN / Atacama Noticias · 2026',
  },
  {
    tag: 'CLIMA',
    text: 'DMC pronostica máximas de 28–30 °C en Calama (hasta 37 °C en San Pedro) y probables tormentas eléctricas en la cordillera de Antofagasta.',
    source: 'Calama en Línea · dic 2026',
  },
  {
    tag: 'SALUD',
    text: 'Comdes advierte presión asistencial proyectada a 144 mil usuarios para 2027 mientras la comuna espera el Cesfam Surponiente.',
    source: 'Calama en Línea · dic 2026',
  },
  {
    tag: 'ENERGÍA',
    text: 'Parque Eólico Valle de Los Vientos (90 MW) aprovecha el viento vespertino de la pampa para abastecer al Norte Grande.',
    source: 'Datos comuna Calama',
  },
  {
    tag: 'HISTORIA',
    text: 'Catedral San Juan Bautista luce techo y cúpula revestidos en placas de cobre; el Obelisco de Topáter recuerda el combate de 1879.',
    source: 'Patrimonio de Calama',
  },
  {
    tag: 'TRÁNSITO',
    text: 'Cambio de turno minero (07:00–09:00 y 19:00–21:00): prioridad a buses de personal en Ruta CH-24 y camionetas con pértiga y baliza.',
    source: 'Plan Vial Chuquicamata / Sernageomin',
  },
];

export const NPC_DIALOGUES = {
  minero: [
    '¡Ojo con la pértiga y la baliza en la ruta a Ministro Hales!',
    'Salgo del turno de las 7 en Chuqui, dicen que el rajo sigue hasta el 2038.',
    'A esta hora baja el viento de la pampa, se llena todo de polvo cobrizo.',
    'Si tiembla este mes, calma nomás: acá en Calama estamos acostumbrados.',
  ],
  cobreloa: [
    '¡Grande el Zorro del Desierto! Hay que volver a Primera con todo.',
    '¿Pasaste por el Estadio? Queda derecho por acá desde la Plaza.',
    'El fin de semana voy a ver a Cobreloa aunque haga frío en la tarde.',
  ],
  vecino: [
    'Hoy la DMC dijo casi 30 grados al sol y helado en la noche.',
    'Desde la Plaza 23 de Marzo se ve brillar la cúpula de cobre de la Catedral.',
    'Si manejas al sur, date una vuelta por el Parque El Loa y el Río.',
    'En mayo nos movió el 6,9 y en diciembre siguen los temblores en el norte.',
  ],
  estudiante: [
    'Voy a tomar colectivo en Ramírez, ¡hay 26 líneas en Calama!',
    'La vista nocturna de las estrellas desde el desierto es increíble.',
    'Dicen que el parque eólico Valle de Los Vientos no para nunca.',
  ],
  quake: [
    '¡Afírmense! ¡Está temblando fuerte en Calama!',
    '¡Aléjense de los vidrios y mantengan la calma!',
    '¡Otro temblor del mes! Seguro suena la alerta de SENAPRED.',
  ],
};

export function pickNpcLine(archetype = 'vecino', isQuake = false, seed = 0) {
  const pool = isQuake ? NPC_DIALOGUES.quake : (NPC_DIALOGUES[archetype] || NPC_DIALOGUES.vecino);
  const idx = Math.abs(Math.floor(seed)) % pool.length;
  return pool[idx];
}
