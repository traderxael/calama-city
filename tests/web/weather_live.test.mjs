import test from 'node:test';
import assert from 'node:assert/strict';

import { WeatherLive, buildOpenMeteoUrl, CALAMA_COORDS } from '../../web/src/core/WeatherLive.js';
import { HUDController } from '../../web/src/ui/HUD.js';

test('Open-Meteo URL targets Calama with Santiago timezone and no API key', () => {
  const url = buildOpenMeteoUrl(CALAMA_COORDS.lat, CALAMA_COORDS.lon);
  assert.match(url, /api\.open-meteo\.com/);
  assert.match(url, /latitude=-22\.4624/);
  assert.match(url, /longitude=-68\.9272/);
  assert.match(url, /temperature_2m/);
  assert.match(url, /wind_speed_10m/);
  assert.match(url, /America%2FSantiago/);
  assert.doesNotMatch(url, /key|apikey|token/i);
});

test('WeatherLive parses current weather, caches it, and force-refreshes', async () => {
  let calls = 0;
  const urls = [];
  const fetchImpl = async (url) => {
    calls++;
    urls.push(url);
    return {
      ok: true,
      json: async () => ({ current: { temperature_2m: 24.6, wind_speed_10m: 31.2, time: '2026-12-20T15:00' } }),
    };
  };
  const w = new WeatherLive({ fetchImpl });
  const d1 = await w.refresh();
  assert.equal(d1.tempC, 24.6);
  assert.equal(d1.windKmh, 31.2);
  const d2 = await w.refresh();
  assert.equal(d2, d1, 'second call should hit cache');
  assert.equal(calls, 1);
  await w.refresh({ force: true });
  assert.equal(calls, 2);
  assert.ok(urls.every((u) => !/key|apikey|token/i.test(u)));
});

test('WeatherLive falls back to null then stale cache on network failure', async () => {
  let mode = 'fail';
  const fetchImpl = async () => {
    if (mode === 'fail') throw new Error('offline');
    return { ok: true, json: async () => ({ current: { temperature_2m: 18, wind_speed_10m: 9 } }) };
  };
  const w = new WeatherLive({ fetchImpl });
  assert.equal(await w.refresh(), null);
  assert.equal(w.getCached(), null);
  mode = 'ok';
  const ok = await w.refresh({ force: true });
  assert.equal(ok.tempC, 18);
  mode = 'fail';
  const stale = await w.refresh({ force: true });
  assert.equal(stale.tempC, 18, 'forced refresh failure should keep stale cache');
});

test('WeatherLive rejects malformed payloads instead of producing NaN weather', async () => {
  const w = new WeatherLive({
    fetchImpl: async () => ({ ok: true, json: async () => ({ current: { temperature_2m: 'hot' } }) }),
  });
  assert.equal(await w.refresh(), null);
});

test('HUD setWeatherUI renders real temp/wind and hides when no data', () => {
  const el = { textContent: '', hidden: true };
  HUDController.prototype.setWeatherUI.call({ weatherEl: el }, { tempC: 24.6, windKmh: 31.2 });
  assert.match(el.textContent, /25/); // 24.6 redondea a 25
  assert.match(el.textContent, /31/);
  assert.equal(el.hidden, false);
  HUDController.prototype.setWeatherUI.call({ weatherEl: el }, null);
  assert.equal(el.hidden, true);
});
