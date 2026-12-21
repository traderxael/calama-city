/**
 * Clima real de Calama vía Open-Meteo (gratuito, sin clave, apto para
 * GitHub Pages estático). Si la red falla, se usa el último dato cacheado
 * o null (la atmósfera vuelve a su clima simulado por hora).
 */

export const CALAMA_COORDS = { lat: -22.4624, lon: -68.9272 };

export function buildOpenMeteoUrl(lat = CALAMA_COORDS.lat, lon = CALAMA_COORDS.lon) {
  return (
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,wind_speed_10m' +
    '&timezone=America%2FSantiago'
  );
}

export class WeatherLive {
  constructor(opts = {}) {
    this.fetchImpl =
      typeof opts.fetchImpl === 'function' ? opts.fetchImpl : (...args) => fetch(...args);
    this.url = opts.url || buildOpenMeteoUrl();
    this.timeoutMs = opts.timeoutMs ?? 4000;
    this.cacheMs = opts.cacheMs ?? 600000; // 10 min
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this._cache = null; // { ts, data }
    this._inflight = null;
  }

  getCached() {
    return this._cache ? this._cache.data : null;
  }

  /** Factor de viento para atmósfera/minería: 18 km/h => 1.0 */
  windFactor(data = this.getCached()) {
    if (!data || !Number.isFinite(data.windKmh)) return null;
    return Math.max(0.35, Math.min(2.2, data.windKmh / 18));
  }

  async refresh({ force = false } = {}) {
    if (!force && this._cache && this.now() - this._cache.ts < this.cacheMs) {
      return this._cache.data;
    }
    if (this._inflight) return this._inflight;
    this._inflight = (async () => {
      let timer = null;
      try {
        let signal;
        if (typeof AbortController !== 'undefined' && this.timeoutMs > 0) {
          const ctrl = new AbortController();
          signal = ctrl.signal;
          timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
        }
        const resp = await this.fetchImpl(this.url, signal ? { signal } : undefined);
        if (!resp || resp.ok === false) throw new Error(`HTTP ${resp?.status}`);
        const json = await resp.json();
        const cur = json?.current || {};
        const tempC = Number(cur.temperature_2m);
        const windKmh = Number(cur.wind_speed_10m);
        if (!Number.isFinite(tempC) || !Number.isFinite(windKmh)) {
          throw new Error('Payload Open-Meteo incompleto');
        }
        const parsedTime = cur.time ? Date.parse(cur.time) : NaN;
        const data = {
          tempC,
          windKmh,
          ts: Number.isFinite(parsedTime) ? parsedTime : this.now(),
          fetchedAt: this.now(),
        };
        this._cache = { ts: this.now(), data };
        return data;
      } catch {
        return this._cache ? this._cache.data : null;
      } finally {
        if (timer) clearTimeout(timer);
        this._inflight = null;
      }
    })();
    return this._inflight;
  }
}
