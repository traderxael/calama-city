import { searchMap } from './MapGPS.js';

/**
 * Controlador de interfaz de usuario (HUD urbano, velocímetro, avisos contextuales,
 * panel de mapa GPS interactivo con buscador/viaje rápido y menú de pausa/créditos).
 */

const VARIANT_LABELS = {
  pickup_minera: 'Camioneta Minera 4x4',
  colectivo: 'Colectivo Urbano Calama',
  bus_minero: 'Bus Minero de Turno',
  sedan: 'Automóvil Urbano',
};

function compassLabel(yaw) {
  // yaw = 0 => Norte (-Z), yaw = -pi/2 => Este (+X), yaw = pi => Sur (+Z), yaw = +pi/2 => Oeste (-X)
  const deg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round(deg / 45) % 8];
}

export class HUDController {
  constructor(doc, mapData, gpsCtrl, callbacks = {}) {
    this.doc = doc;
    this.mapData = mapData;
    this.gps = gpsCtrl;
    this.callbacks = callbacks;

    this.streetEl = doc.getElementById('hud-street');
    this.compassEl = doc.getElementById('hud-compass');
    this.gpsBannerEl = doc.getElementById('hud-gps-banner');
    this.speedValEl = doc.getElementById('hud-speed-val');
    this.modeBadgeEl = doc.getElementById('hud-mode-badge');
    this.promptEl = doc.getElementById('hud-prompt');
    this.fpsEl = doc.getElementById('hud-perf');

    this.minimapCanvas = doc.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

    this.mapModalEl = doc.getElementById('map-modal');
    this.fullMapCanvas = doc.getElementById('fullmap-canvas');
    this.fullMapCtx = this.fullMapCanvas ? this.fullMapCanvas.getContext('2d') : null;
    this.searchInputEl = doc.getElementById('map-search-input');
    this.searchResultsEl = doc.getElementById('map-search-results');
    this.tilesToggleBtn = doc.getElementById('btn-toggle-tiles');
    this.clearRouteBtn = doc.getElementById('btn-clear-route');

    this.pauseModalEl = doc.getElementById('pause-modal');
    this.timeBtn = doc.getElementById('btn-time');
    this.camBtn = doc.getElementById('btn-camera');
    this.audioBtn = doc.getElementById('btn-audio');
    this.mapOpenBtn = doc.getElementById('btn-open-map');
    this.qualitySelect = doc.getElementById('select-quality');
    this.missionPillEl = doc.getElementById('hud-mission-pill');
    this.cashPillEl = doc.getElementById('hud-cash-pill');
    this.contractTextEl = doc.getElementById('hud-contract-text');
    this.routeContractBtn = doc.getElementById('btn-route-contract');
    this.nextContractBtn = doc.getElementById('btn-next-contract');
    this.quakeBtn = doc.getElementById('btn-quake');
    this.clockEl = doc.getElementById('hud-clock');
    this.periodEl = doc.getElementById('hud-period');
    this.dateEl = doc.getElementById('hud-date');
    this.quakeCdEl = doc.getElementById('hud-quake-cd');
    this.weatherEl = doc.getElementById('hud-weather');
    this.nextMonthBtn = doc.getElementById('btn-next-month');
    this.quakeAlertEl = doc.getElementById('quake-alert');
    this.quakeAlertTitleEl = doc.getElementById('quake-alert-title');
    this.quakeAlertSubEl = doc.getElementById('quake-alert-sub');
    this.npcDialogEl = doc.getElementById('npc-dialog');
    this.npcDialogRoleEl = doc.getElementById('npc-dialog-role');
    this.npcDialogTextEl = doc.getElementById('npc-dialog-text');
    this.newsTagEl = doc.getElementById('news-tag');
    this.newsTextEl = doc.getElementById('news-text');
    this.speedBtns = [
      doc.getElementById('btn-spd-1'),
      doc.getElementById('btn-spd-10'),
      doc.getElementById('btn-spd-30'),
    ].filter(Boolean);
    this.toastEl = doc.getElementById('hud-toast');
    this.pauseProgressEl = doc.getElementById('pause-progress');
    this.volumeInput = doc.getElementById('audio-volume');
    this.volumeValEl = doc.getElementById('audio-volume-val');
    this.saveBtn = doc.getElementById('btn-save-game');
    this.resetSaveBtn = doc.getElementById('btn-reset-save');
    this._npcTimer = null;

    this.mapOpen = false;
    this.paused = false;
    this._draggingMap = false;
    this._dragStart = { x: 0, y: 0, cx: 0, cz: 0 };
    this._lastMinimapState = null;
    this._toastTimer = null;

    this._bindEvents();
    this._populateSearchResults('');
  }

  _bindEvents() {
    const d = this.doc;

    this.mapOpenBtn?.addEventListener('click', () => this.toggleMap());
    this.minimapCanvas?.addEventListener('click', () => this.toggleMap());
    d.getElementById('btn-close-map')?.addEventListener('click', () => this.toggleMap(false));

    this.timeBtn?.addEventListener('click', () => {
      const label = this.callbacks.onCycleTime?.();
      if (label && this.timeBtn) this.timeBtn.textContent = `Luz: ${label}`;
    });

    this.camBtn?.addEventListener('click', () => {
      this.callbacks.onCycleCamera?.();
    });

    this.audioBtn?.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute?.();
      this.setAudioUI(muted, undefined);
    });

    this.volumeInput?.addEventListener('input', (e) => {
      const pct = Number(e.target.value) || 0;
      if (this.volumeValEl) this.volumeValEl.textContent = `${pct}%`;
      this.callbacks.onChangeVolume?.(pct / 100);
    });

    this.saveBtn?.addEventListener('click', () => {
      const ok = this.callbacks.onSaveGame?.();
      this.showToast(ok ? 'Partida guardada en este navegador' : 'No se pudo guardar');
    });

    this.resetSaveBtn?.addEventListener('click', () => {
      this.callbacks.onResetSave?.();
      this.showToast('Progreso reiniciado');
    });

    this.quakeBtn?.addEventListener('click', () => {
      this.callbacks.onTriggerQuake?.();
    });

    this.routeContractBtn?.addEventListener('click', () => {
      this.callbacks.onRouteContract?.();
    });

    this.nextContractBtn?.addEventListener('click', () => {
      this.callbacks.onNextContract?.();
    });

    this.nextMonthBtn?.addEventListener('click', () => {
      this.callbacks.onJumpMonth?.();
    });

    for (const btn of this.speedBtns) {
      btn.addEventListener('click', () => {
        const spd = Number(btn.getAttribute('data-spd')) || 1;
        this.callbacks.onSetClockSpeed?.(spd);
        this.speedBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    }

    this.qualitySelect?.addEventListener('change', (e) => {
      this.callbacks.onChangeQuality?.(e.target.value);
    });

    d.getElementById('btn-resume')?.addEventListener('click', () => this.togglePause(false));

    this.searchInputEl?.addEventListener('input', (e) => {
      this._populateSearchResults(e.target.value);
    });

    this.tilesToggleBtn?.addEventListener('click', () => {
      this.gps.useOnlineTiles = !this.gps.useOnlineTiles;
      this.tilesToggleBtn.setAttribute('aria-pressed', String(this.gps.useOnlineTiles));
      this.tilesToggleBtn.textContent = this.gps.useOnlineTiles ? 'Teselas OSM: Activas' : 'Teselas OSM: Offline';
      this.renderFullMap();
    });

    this.clearRouteBtn?.addEventListener('click', () => {
      this.gps.clearDestination();
      this.renderFullMap();
    });

    d.getElementById('btn-zoom-in')?.addEventListener('click', () => {
      this.gps.metersPerPixel = Math.max(0.6, this.gps.metersPerPixel * 0.72);
      this.renderFullMap();
    });

    d.getElementById('btn-zoom-out')?.addEventListener('click', () => {
      this.gps.metersPerPixel = Math.min(45.0, this.gps.metersPerPixel * 1.38); // 45 m/px: ver ruta completa a la mina
      this.renderFullMap();
    });

    if (this.fullMapCanvas) {
      this.fullMapCanvas.addEventListener('mousedown', (e) => {
        this._draggingMap = true;
        this._movedDuringDrag = false;
        this._dragStart = { x: e.clientX, y: e.clientY, cx: this.gps.centerX, cz: this.gps.centerZ };
      });

      window.addEventListener('mousemove', (e) => {
        if (!this._draggingMap) return;
        const dx = e.clientX - this._dragStart.x;
        const dy = e.clientY - this._dragStart.y;
        if (Math.hypot(dx, dy) > 4) this._movedDuringDrag = true;
        this.gps.centerX = this._dragStart.cx - dx * this.gps.metersPerPixel;
        this.gps.centerZ = this._dragStart.cz - dy * this.gps.metersPerPixel;
        this.renderFullMap();
      });

      window.addEventListener('mouseup', (e) => {
        if (!this._draggingMap) return;
        this._draggingMap = false;
        if (!this._movedDuringDrag) {
          // Clic simple en el mapa: marcar ruta GPS al punto clicado
          const rect = this.fullMapCanvas.getBoundingClientRect();
          const sx = ((e.clientX - rect.left) / rect.width) * this.fullMapCanvas.width;
          const sy = ((e.clientY - rect.top) / rect.height) * this.fullMapCanvas.height;
          const wx = this.gps.centerX + (sx - this.fullMapCanvas.width * 0.5) * this.gps.metersPerPixel;
          const wz = this.gps.centerZ + (sy - this.fullMapCanvas.height * 0.5) * this.gps.metersPerPixel;
          const pState = this.callbacks.getPlayerState?.() || { x: 0, z: 0 };
          this.gps.setDestination(wx, wz, 'Punto marcado en mapa', pState.x, pState.z);
          this.renderFullMap();
        }
      });

      this.fullMapCanvas.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        this._draggingMap = true;
        this._movedDuringDrag = false;
        this._dragStart = { x: t.clientX, y: t.clientY, cx: this.gps.centerX, cz: this.gps.centerZ };
      }, { passive: true });

      this.fullMapCanvas.addEventListener('touchmove', (e) => {
        if (!this._draggingMap || e.touches.length !== 1) return;
        e.preventDefault();
        const t = e.touches[0];
        const dx = t.clientX - this._dragStart.x;
        const dy = t.clientY - this._dragStart.y;
        if (Math.hypot(dx, dy) > 6) this._movedDuringDrag = true;
        this.gps.centerX = this._dragStart.cx - dx * this.gps.metersPerPixel;
        this.gps.centerZ = this._dragStart.cz - dy * this.gps.metersPerPixel;
        this.renderFullMap();
      }, { passive: false });

      this.fullMapCanvas.addEventListener('touchend', () => {
        this._draggingMap = false;
      }, { passive: true });

      this.fullMapCanvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.18 : 0.84;
        this.gps.metersPerPixel = Math.max(0.55, Math.min(45.0, this.gps.metersPerPixel * factor));
        this.renderFullMap();
      }, { passive: false });
    }
  }

  _populateSearchResults(query) {
    if (!this.searchResultsEl) return;
    const matches = searchMap(this.mapData, query, 12);
    this.searchResultsEl.innerHTML = '';

    for (const item of matches) {
      const row = this.doc.createElement('div');
      row.className = 'search-item';

      const info = this.doc.createElement('div');
      info.className = 'search-item-info';
      const title = this.doc.createElement('span');
      title.className = 'search-item-title';
      title.textContent = item.label;
      const sub = this.doc.createElement('span');
      sub.className = 'search-item-sub';
      sub.textContent = item.sub;
      info.append(title, sub);

      const actions = this.doc.createElement('div');
      actions.className = 'search-item-actions';

      const routeBtn = this.doc.createElement('button');
      routeBtn.type = 'button';
      routeBtn.className = 'btn-mini';
      routeBtn.textContent = 'Ruta GPS';
      routeBtn.addEventListener('click', () => {
        const pState = this.callbacks.getPlayerState?.() || { x: 0, z: 0 };
        this.gps.setDestination(item.x, item.z, item.label, pState.x, pState.z);
        this.gps.centerX = item.x;
        this.gps.centerZ = item.z;
        this.renderFullMap();
      });

      const goBtn = this.doc.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'btn-mini btn-accent';
      goBtn.textContent = 'Ir ahora';
      goBtn.addEventListener('click', () => {
        this.callbacks.onTeleport?.(item.x, item.z, item.label);
        this.toggleMap(false);
      });

      actions.append(routeBtn, goBtn);
      row.append(info, actions);
      this.searchResultsEl.appendChild(row);
    }
  }

  toggleMap(forceState = null) {
    this.mapOpen = forceState !== null ? forceState : !this.mapOpen;
    if (this.mapModalEl) {
      this.mapModalEl.hidden = !this.mapOpen;
    }
    if (this.mapOpen) {
      const pState = this.callbacks.getPlayerState?.() || { x: 0, z: 0 };
      this.gps.centerX = pState.x;
      this.gps.centerZ = pState.z;
      this._resizeFullMapCanvas();
      this.renderFullMap();
    }
  }

  togglePause(forceState = null) {
    this.paused = forceState !== null ? forceState : !this.paused;
    if (this.pauseModalEl) {
      this.pauseModalEl.hidden = !this.paused;
    }
    return this.paused;
  }

  setAudioUI(muted, volume) {
    if (typeof muted === 'boolean' && this.audioBtn) {
      this.audioBtn.textContent = muted ? 'Audio: OFF' : 'Audio: ON';
      this.audioBtn.setAttribute('aria-pressed', String(muted));
    }
    if (typeof volume === 'number') {
      const pct = Math.round(Math.max(0, Math.min(1, volume)) * 100);
      if (this.volumeInput) this.volumeInput.value = String(pct);
      if (this.volumeValEl) this.volumeValEl.textContent = `${pct}%`;
    }
  }

  setMissionProgress(discovered, total) {
    if (this.missionPillEl) {
      this.missionPillEl.textContent = `Hitos ${discovered}/${total}`;
    }
    if (this.pauseProgressEl) {
      this.pauseProgressEl.textContent = `Hitos descubiertos: ${discovered}/${total}`;
    }
  }

  setCashAndContractUI(cash, contract) {
    if (this.cashPillEl) {
      this.cashPillEl.textContent = `$ ${Math.round(cash).toLocaleString('es-CL')}`;
    }
    if (this.contractTextEl && contract) {
      this.contractTextEl.textContent = `Contrato ($${(contract.reward / 1000).toFixed(0)}k): ${contract.title}`;
    }
  }

  setClockUI(clock) {
    if (!clock) return;
    if (this.clockEl) this.clockEl.textContent = clock.formatTime();
    if (this.periodEl) this.periodEl.textContent = clock.getPeriodLabel();
    if (this.dateEl) this.dateEl.textContent = clock.formatDate();
    if (this.quakeCdEl) this.quakeCdEl.textContent = `Sismo en ${clock.daysUntilQuake}d`;
  }

  setWeatherUI(data) {
    if (!this.weatherEl) return;
    const temp = Number(data?.tempC);
    const wind = Number(data?.windKmh);
    if (!data || !Number.isFinite(temp) || !Number.isFinite(wind)) {
      this.weatherEl.hidden = true;
      return;
    }
    this.weatherEl.hidden = false;
    this.weatherEl.textContent = `Clima real en Calama: ${Math.round(temp)}°C · viento ${Math.round(wind)} km/h`;
  }

  setQuakeBanner(quakeState) {
    if (!this.quakeAlertEl) return;
    if (!quakeState || !quakeState.active || !quakeState.event) {
      this.quakeAlertEl.hidden = true;
      return;
    }
    this.quakeAlertEl.hidden = false;
    const ev = quakeState.event;
    if (this.quakeAlertTitleEl) {
      this.quakeAlertTitleEl.textContent = `ALERTA SÍSMICA · M ${ev.magnitude.toFixed(1)} (${quakeState.phase})`;
    }
    if (this.quakeAlertSubEl) {
      this.quakeAlertSubEl.textContent = `${ev.epicenter} · prof. ${ev.depthKm} km · ${ev.tsunami}`;
    }
  }

  showNpcDialog(roleLabel, line, durationMs = 4500) {
    if (!this.npcDialogEl) return;
    if (this.npcDialogRoleEl) this.npcDialogRoleEl.textContent = roleLabel;
    if (this.npcDialogTextEl) this.npcDialogTextEl.textContent = `“${line}”`;
    this.npcDialogEl.hidden = false;
    if (this._npcTimer) clearTimeout(this._npcTimer);
    this._npcTimer = setTimeout(() => {
      if (this.npcDialogEl) this.npcDialogEl.hidden = true;
    }, durationMs);
  }

  setNewsHeadline(tag, text) {
    if (this.newsTagEl) this.newsTagEl.textContent = tag;
    if (this.newsTextEl) this.newsTextEl.textContent = text;
  }

  showToast(message, durationMs = 2800) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.hidden = true;
    }, durationMs);
  }

  _resizeFullMapCanvas() {
    if (!this.fullMapCanvas) return;
    const rect = this.fullMapCanvas.getBoundingClientRect();
    if (rect.width > 10 && rect.height > 10) {
      this.fullMapCanvas.width = Math.round(rect.width);
      this.fullMapCanvas.height = Math.round(rect.height);
    }
  }

  renderFullMap() {
    if (!this.mapOpen || !this.fullMapCtx || !this.fullMapCanvas) return;
    const pState = this.callbacks.getPlayerState?.() || { x: 0, z: 0, yaw: 0 };
    this.gps.renderToCanvas(this.fullMapCtx, this.fullMapCanvas.width, this.fullMapCanvas.height, {
      centerX: this.gps.centerX,
      centerZ: this.gps.centerZ,
      metersPerPixel: this.gps.metersPerPixel,
      playerX: pState.x,
      playerZ: pState.z,
      playerYaw: pState.yaw,
      showBuildings: true,
      showLabels: true,
      allowTiles: true,
      vehicles: this.callbacks.getVehicles?.(),
      contractTarget: this.callbacks.getContractTarget?.(),
    });
  }

  update(state) {
    if (this.streetEl) {
      this.streetEl.textContent = state.streetName || 'Centro de Calama';
    }
    if (this.compassEl) {
      this.compassEl.textContent = compassLabel(state.yaw || 0);
    }

    if (this.gpsBannerEl) {
      if (this.gps.destination) {
        const dist = Math.round(Math.hypot(this.gps.destination.x - state.x, this.gps.destination.z - state.z));
        if (dist < 18) {
          this.gps.clearDestination();
          this.gpsBannerEl.hidden = true;
        } else {
          this.gpsBannerEl.hidden = false;
          this.gpsBannerEl.textContent = `GPS → ${this.gps.destination.label} (${dist} m)`;
        }
      } else {
        this.gpsBannerEl.hidden = true;
      }
    }

    if (this.speedValEl) {
      const kmh = Math.round(state.speedKmh || 0);
      this.speedValEl.textContent = String(kmh);
    }

    if (this.modeBadgeEl) {
      this.modeBadgeEl.textContent = state.vehicle
        ? (VARIANT_LABELS[state.vehicle.variant] || 'Vehículo')
        : 'Explorando a pie';
    }

    if (this.promptEl) {
      if (!state.vehicle && state.nearbyVehicle) {
        const vName = VARIANT_LABELS[state.nearbyVehicle.variant] || 'vehículo';
        this.promptEl.hidden = false;
        this.promptEl.textContent = `Presiona E para conducir ${vName}`;
      } else if (!state.vehicle && state.nearbyNpc) {
        this.promptEl.hidden = false;
        this.promptEl.textContent = `Presiona G para hablar con ${state.nearbyNpc.roleLabel}`;
      } else {
        this.promptEl.hidden = true;
      }
    }

    if (this.fpsEl && state.perfText) {
      this.fpsEl.textContent = state.perfText;
    }

    // Actualizar minimapa solo si cambió estado relevante (evita redibujar 60 veces/s en reposo)
    if (this.minimapCtx && this.minimapCanvas) {
      const mpp = state.vehicle ? 2.4 : 1.55;
      const destKey = this.gps.destination ? `${this.gps.destination.x.toFixed(0)},${this.gps.destination.z.toFixed(0)}` : '';
      const prev = this._lastMinimapState;
      const dirty = !prev
        || Math.abs(prev.x - state.x) > 0.2
        || Math.abs(prev.z - state.z) > 0.2
        || Math.abs(prev.yaw - (state.yaw || 0)) > 0.015
        || prev.mpp !== mpp
        || prev.destKey !== destKey;
      if (dirty) {
        this._lastMinimapState = { x: state.x, z: state.z, yaw: state.yaw || 0, mpp, destKey };
        this.gps.renderToCanvas(this.minimapCtx, this.minimapCanvas.width, this.minimapCanvas.height, {
          centerX: state.x,
          centerZ: state.z,
          metersPerPixel: mpp,
          playerX: state.x,
          playerZ: state.z,
          playerYaw: state.yaw,
          showBuildings: true,
          showLabels: false,
          allowTiles: false,
          vehicles: state.vehicles,
          contractTarget: state.contractTarget,
        });
      }
    }

    if (this.mapOpen) {
      this.renderFullMap();
    }
  }
}
