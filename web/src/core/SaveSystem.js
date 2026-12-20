/**
 * Guardado y restauración de partida en JSON versionado (localStorage).
 * Persiste posición/orientación del jugador, vehículo activo o estacionado,
 * ciclo solar, calidad gráfica, ajustes de audio, destino GPS e hitos descubiertos.
 */

export const SAVE_KEY = 'calama_city_save_v1';
export const SAVE_VERSION = 1;

function getDefaultStorage() {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function loadGameState(storage = getDefaultStorage()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== SAVE_VERSION) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveGameState(state, storage = getDefaultStorage()) {
  if (!storage || !state || typeof state !== 'object') return false;
  try {
    const payload = {
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      player: state.player
        ? {
            x: Number(state.player.x) || 0,
            z: Number(state.player.z) || 0,
            yaw: Number(state.player.yaw) || 0,
            inVehicleVariant: state.player.inVehicleVariant || null,
          }
        : null,
      timeIdx: Number.isFinite(state.timeIdx) ? state.timeIdx : 0,
      quality: typeof state.quality === 'string' ? state.quality : 'medium',
      audio: state.audio
        ? {
            muted: Boolean(state.audio.muted),
            volume: Math.max(0, Math.min(1, Number(state.audio.volume) || 0.6)),
          }
        : { muted: false, volume: 0.6 },
      gpsDestination: state.gpsDestination
        ? {
            x: Number(state.gpsDestination.x) || 0,
            z: Number(state.gpsDestination.z) || 0,
            label: String(state.gpsDestination.label || 'Destino guardado'),
          }
        : null,
      discoveredLandmarks: Array.isArray(state.discoveredLandmarks)
        ? [...new Set(state.discoveredLandmarks.map(String))]
        : [],
    };
    storage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearGameState(storage = getDefaultStorage()) {
  if (!storage) return false;
  try {
    storage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
