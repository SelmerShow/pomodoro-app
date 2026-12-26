/* ============================================================
   SELMERSHOW — YOLCULUK (JOURNEY) MODU KONTROLÖRÜ (PURE 2D HD)
   4 HD 2D İllüstrasyon Tema · Dinamik Toplam Saat & Etap ·
   Canlı Mola Manzara Galerisi · Pürüzsüz Gece/Gündüz Atmosferi
   ============================================================ */
(function () {
  'use strict';

  const STORAGE_KEY = 'selmer_journey_settings_v3';

  const DEFAULT_SETTINGS = {
    concept: 'alpine',
    totalHours: 3,
    focusMin: 50,
    breakMin: 10,
    autoAdvance: true,
    countdown3s: true,
    breakVistaEnabled: true,
    chimeEnabled: true,
    autoSound: false,
    dayNightEnabled: true,
    dayNightMode: 'journey', // 'journey' | 'ambient' | 'location' | 'manual'
    manualHour: 7.5,
    lat: null,
    lon: null,
    showParticles: true,
    showLabels: true,
    parallax: true,
    autoHideControls: true
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function lerpCircularHour(curr, target, factor) {
    let diff = ((target - curr + 36) % 24) - 12;
    return ((curr + diff * factor) % 24 + 24) % 24;
  }

  function formatMMSS(totalSec) {
    const abs = Math.max(0, Math.round(totalSec));
    const m = Math.floor(abs / 60);
    const s = abs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatHourLabel(h) {
    const hh = ((h % 24) + 24) % 24;
    const hrs = Math.floor(hh);
    const mins = Math.floor((hh - hrs) * 60);
    let period = 'GECE';
    if (hh >= 5 && hh < 8) period = 'ŞAFAK';
    else if (hh >= 8 && hh < 12) period = 'SABAH';
    else if (hh >= 12 && hh < 16.5) period = 'GÜNDÜZ';
    else if (hh >= 16.5 && hh < 19.5) period = 'GÜN BATIMI';
    else if (hh >= 19.5 && hh < 21.5) period = 'ALACAKARANLIK';
    return `${period} · ${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  function formatTotalDuration(totalMin) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0 && m > 0) return `${h}s ${String(m).padStart(2, '0')}dk`;
    if (h > 0) return `${h} Saat`;
    return `${m} dk`;
  }

  function computeSolarHour(lat, lon) {
    const now = new Date();
    const localHour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !isFinite(lat)) return localHour;
    const startOfYear = new Date(now.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((now - startOfYear) / 86400000);
    const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81)) * Math.PI / 180;
    const latRad = clamp(lat, -66, 66) * Math.PI / 180;
    const cosH = clamp(-Math.tan(latRad) * Math.tan(decl), -0.98, 0.98);
    const halfDay = (Math.acos(cosH) * 180 / Math.PI) / 15;
    const sunrise = 12 - halfDay;
    const sunset = 12 + halfDay;
    if (localHour >= sunrise && localHour <= sunset) {
      return 6 + ((localHour - sunrise) / Math.max(1, sunset - sunrise)) * 12;
    }
    if (localHour > sunset) {
      return 18 + ((localHour - sunset) / Math.max(1, 24 - sunset)) * 6;
    }
    return (localHour / Math.max(1, sunrise)) * 6;
  }

  // ============================================================
  // CONTROLLER STATE
  // ============================================================
  const S = Object.assign({}, DEFAULT_SETTINGS);
  let engine = null;
  let active = false;
  let rafId = null;
  let lastFrameMs = 0;
  let totalElapsed = 0;
  let ambientHour = 7.5;
  let smoothedHour = 7.5;

  let stages = []; // [{ type: 'focus'|'break', legIndex, durationSec }]
  let focusCount = 3;
  let stageIndex = 0;
  let stageElapsedSec = 0;
  let isRunning = false;
  let isCountdown = false;
  let countdownRem = 0;
  let isOvertime = false;
  let overtimeSec = 0;
  let isCompleted = false;
  let vistaOverride = null; // null = auto (on during break), true = force on, false = force off

  let initialized = false;
  let mouseX = 0, mouseY = 0, targetMouseX = 0, targetMouseY = 0;
  let autoHideTimer = null;
  let recordedFocusLegs = new Set();

  const el = {};

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.assign(S, parsed);
      }
    } catch (e) {}
    if (!window.JOURNEY_WORLDS || !window.JOURNEY_WORLDS[S.concept]) {
      S.concept = 'alpine';
    }
    S.focusMin = clamp(parseInt(S.focusMin, 10) || 50, 1, 180);
    S.breakMin = clamp(parseInt(S.breakMin, 10) || 10, 1, 60);
    S.totalHours = clamp(parseFloat(S.totalHours) || 3, 0.5, 12);
  }

  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); } catch (e) {}
  }

  function buildStages(preserveProgress) {
    const cycleMin = Math.max(2, S.focusMin + S.breakMin);
    const targetMin = Math.max(cycleMin, Math.round(S.totalHours * 60));
    focusCount = clamp(Math.round(targetMin / cycleMin), 1, 12);

    const nextStages = [];
    for (let i = 0; i < focusCount; i++) {
      nextStages.push({ type: 'focus', legIndex: i, durationSec: S.focusMin * 60 });
      nextStages.push({ type: 'break', legIndex: i, durationSec: S.breakMin * 60 });
    }
    stages = nextStages;

    if (!preserveProgress) {
      stageIndex = 0;
      stageElapsedSec = 0;
      isOvertime = false;
      overtimeSec = 0;
      isCompleted = false;
      recordedFocusLegs.clear();
    } else {
      stageIndex = clamp(stageIndex, 0, stages.length - 1);
      stageElapsedSec = Math.min(stageElapsedSec, stages[stageIndex].durationSec);
    }

    renderSegmentsDOM();
    updateDurationSummaryUI();
  }

  function renderSegmentsDOM() {
    if (!el.segments) return;
    el.segments.innerHTML = '';
    stages.forEach((st) => {
      const seg = document.createElement('div');
      seg.className = `j-seg ${st.type === 'focus' ? 'seg-focus' : 'seg-break'}`;
      const fill = document.createElement('div');
      fill.className = 'j-seg-fill';
      seg.appendChild(fill);
      el.segments.appendChild(seg);
    });
  }

  function updateDurationSummaryUI() {
    if (!el.durationSummary) return;
    const actualTotalMin = focusCount * (S.focusMin + S.breakMin);
    el.durationSummary.textContent =
      `${focusCount} Odak (${S.focusMin}dk) + ${focusCount} Mola (${S.breakMin}dk) · Toplam ${formatTotalDuration(actualTotalMin)}`;
  }

  function computeRouteProgress() {
    if (isCompleted) return 1;
    const st = stages[stageIndex];
    if (!st) return 0;
    const wps = engine ? engine.getWaypoints(focusCount) : null;
    if (wps && wps.length >= 2) {
      const idx0 = clamp(st.legIndex, 0, wps.length - 2);
      const idx1 = clamp(st.legIndex + 1, 1, wps.length - 1);
      const t0 = wps[idx0].t;
      const t1 = wps[idx1].t;
      if (st.type === 'focus') {
        const frac = clamp(stageElapsedSec / Math.max(1, st.durationSec), 0, 1);
        return clamp(t0 + (t1 - t0) * frac, 0, 1);
      }
      // Break stage rests dead-center on the exact reached landmark pin
      return clamp(t1, 0, 1);
    }
    const legSpan = 1 / focusCount;
    if (st.type === 'focus') {
      const frac = clamp(stageElapsedSec / Math.max(1, st.durationSec), 0, 1);
      return clamp((st.legIndex + frac) * legSpan, 0, 1);
    }
    return clamp((st.legIndex + 1) * legSpan, 0, 1);
  }

  function computeTargetHour(routeProgress) {
    if (!S.dayNightEnabled) return 12.2;
    switch (S.dayNightMode) {
      case 'manual':
        return S.manualHour;
      case 'location':
        return computeSolarHour(S.lat, S.lon);
      case 'ambient':
        return ambientHour;
      case 'journey':
      default:
        // Smooth dawn (6.4) -> midday -> golden sunset -> luminous night (22.4) across entire journey
        return 6.4 + clamp(routeProgress, 0, 1) * 16.0;
    }
  }

  function isVistaActiveNow() {
    if (vistaOverride !== null) return vistaOverride;
    const st = stages[stageIndex];
    return Boolean(S.breakVistaEnabled && st && st.type === 'break');
  }

  // Record finished Focus stage into SelmerShow Pomodoro statistics & Firebase history
  function syncCompletedFocusLeg(legIndex, minutes) {
    if (recordedFocusLegs.has(legIndex)) return;
    recordedFocusLegs.add(legIndex);
    try {
      if (typeof window.recordWorkMinutes === 'function') {
        window.recordWorkMinutes(minutes);
      }
      if (Array.isArray(window.pomodoroTimeline)) {
        const now = new Date();
        const endH = String(now.getHours()).padStart(2, '0');
        const endM = String(now.getMinutes()).padStart(2, '0');
        const startDt = new Date(now.getTime() - minutes * 60000);
        const stH = String(startDt.getHours()).padStart(2, '0');
        const stM = String(startDt.getMinutes()).padStart(2, '0');
        const worldName = engine ? engine.getWorld().name : 'Yolculuk';
        window.pomodoroTimeline.push({
          type: 'focus',
          label: `Yolculuk · ${worldName} (${legIndex + 1}/${focusCount})`,
          duration: minutes,
          status: 'completed',
          startTime: `${stH}:${stM}`,
          endTime: `${endH}:${endM}`
        });
        if (typeof window.renderPomodoroTimeline === 'function') window.renderPomodoroTimeline();
        if (typeof window.saveSettingsToStorage === 'function') window.saveSettingsToStorage();
      }
    } catch (e) {}
  }

  function advanceStage(fromAuto) {
    const curr = stages[stageIndex];
    if (curr && curr.type === 'focus') {
      syncCompletedFocusLeg(curr.legIndex, S.focusMin);
      if (S.chimeEnabled && typeof window.playJourneyChime === 'function') {
        window.playJourneyChime(curr.legIndex === focusCount - 1 ? 'summit' : 'waypoint');
      }
    } else if (curr && curr.type === 'break') {
      if (S.chimeEnabled && typeof window.playJourneyChime === 'function') {
        window.playJourneyChime('waypoint');
      }
    }

    isOvertime = false;
    overtimeSec = 0;
    stageElapsedSec = 0;
    vistaOverride = null;

    if (stageIndex + 1 < stages.length) {
      stageIndex++;
      // Lock 1-to-1 to the exact reached stop's Break Vista!
      const nextSt = stages[stageIndex];
      if (nextSt && nextSt.type === 'break' && engine) {
        const worldVistas = engine.getWorld().vistas.length;
        const vistaIdx = Math.min(worldVistas - 1, Math.floor((nextSt.legIndex / Math.max(1, focusCount)) * worldVistas));
        engine.setVistaIndex(vistaIdx);
      }
      if (!fromAuto) {
        updateHUD();
      }
    } else {
      isCompleted = true;
      isRunning = false;
      if (S.chimeEnabled && typeof window.playJourneyChime === 'function') {
        window.playJourneyChime('summit');
      }
    }
    updateHUD();
  }

  function updateHUD() {
    if (!engine) return;
    const world = engine.getWorld();
    const waypoints = engine.getWaypoints(focusCount);
    const st = stages[stageIndex] || stages[0];
    const progress = computeRouteProgress();
    const vistaOn = isVistaActiveNow();

    // Accent CSS variables
    el.stage.style.setProperty('--j-accent', world.accent);
    el.stage.style.setProperty('--j-accent-rgb', world.accentRgb);
    el.stage.classList.toggle('vista-active', vistaOn);
    if (el.vistaBtn) el.vistaBtn.classList.toggle('active', vistaOn);

    // Status label & Timer
    let statusText = 'HAZIR';
    let timerText = formatMMSS(st.durationSec);
    if (isCompleted) {
      statusText = 'YOLCULUK TAMAMLANDI';
      timerText = '00:00';
    } else if (isCountdown) {
      statusText = 'HAZIRLANIYOR';
      timerText = formatMMSS(st.durationSec);
    } else if (isOvertime) {
      statusText = st.type === 'focus' ? 'FAZLA ODAK' : 'MOLA BİTİMİ';
      timerText = `+${formatMMSS(overtimeSec)}`;
    } else if (!isRunning && stageElapsedSec === 0 && stageIndex === 0) {
      statusText = 'HAZIR';
      timerText = formatMMSS(st.durationSec);
    } else if (st.type === 'break') {
      statusText = vistaOn ? 'MOLA · MANZARA' : 'MOLA';
      timerText = formatMMSS(Math.max(0, st.durationSec - stageElapsedSec));
    } else {
      statusText = isRunning ? `ODAK · ${st.legIndex + 1}/${focusCount}` : 'DURAKLATILDI';
      timerText = formatMMSS(Math.max(0, st.durationSec - stageElapsedSec));
    }

    el.statusLabel.textContent = statusText;
    el.timerDisplay.textContent = timerText;
    el.timerDisplay.classList.toggle('is-overtime', isOvertime);
    el.overtimeHint.style.display = isOvertime ? 'inline-flex' : 'none';
    el.overtimeHint.textContent = st.type === 'focus' ? 'MOLAYA GEÇ ➔' : 'SONRAKİ ETABA GEÇ ➔';

    // Segmented progress bar
    const segFills = el.segments ? el.segments.querySelectorAll('.j-seg-fill') : [];
    for (let i = 0; i < segFills.length; i++) {
      let pct = 0;
      if (isCompleted || i < stageIndex) pct = 100;
      else if (i === stageIndex) {
        pct = isOvertime ? 100 : clamp((stageElapsedSec / Math.max(1, stages[i].durationSec)) * 100, 0, 100);
      }
      segFills[i].style.width = `${pct.toFixed(1)}%`;
    }

    // Metric & Waypoint meta (interpolated accurately between exact waypoint metrics)
    let curMetric = Math.round(world.maxMetric * progress);
    if (waypoints && waypoints.length >= 2) {
      if (isCompleted) {
        curMetric = waypoints[waypoints.length - 1].metric;
      } else {
        const idx0 = clamp(st.legIndex, 0, waypoints.length - 2);
        const idx1 = clamp(st.legIndex + 1, 1, waypoints.length - 1);
        const m0 = waypoints[idx0].metric;
        const m1 = waypoints[idx1].metric;
        const frac = st.type === 'break' ? 1 : clamp(stageElapsedSec / Math.max(1, st.durationSec), 0, 1);
        curMetric = Math.round(m0 + (m1 - m0) * frac);
      }
    }
    el.metricKey.textContent = world.metricKey;
    el.metricVal.textContent = `${curMetric} ${world.metricUnit}`;

    if (isCountdown) {
      el.nextKey.textContent = 'BAŞLANGIÇ';
      el.nextVal.textContent = `${Math.ceil(countdownRem)} SN İÇİNDE`;
    } else if (isCompleted) {
      el.nextKey.textContent = 'VARIŞ';
      el.nextVal.textContent = waypoints[waypoints.length - 1].name;
    } else if (st.type === 'break') {
      const reachedWp = waypoints[Math.min(st.legIndex + 1, waypoints.length - 1)];
      el.nextKey.textContent = 'DİNLENME';
      el.nextVal.textContent = reachedWp ? reachedWp.name : 'MANZARA';
    } else {
      const targetWp = waypoints[Math.min(st.legIndex + 1, waypoints.length - 1)];
      el.nextKey.textContent = 'HEDEF';
      el.nextVal.textContent = targetWp ? targetWp.name : '';
    }

    // Primary button
    if (isCompleted) {
      el.startPauseBtn.textContent = '↻ YENİDEN BAŞLA';
    } else if (isRunning || isCountdown) {
      el.startPauseBtn.textContent = '⏸ DURAKLAT';
    } else if (stageElapsedSec > 0 || stageIndex > 0) {
      el.startPauseBtn.textContent = '▶ DEVAM ET';
    } else {
      el.startPauseBtn.textContent = '▶ BAŞLAT';
    }

    // Time-of-day badge
    el.timeBadge.textContent = S.dayNightEnabled ? formatHourLabel(smoothedHour) : 'SABİT IŞIK';

    // Break Vista caption pill
    updateVistaBadgeUI(vistaOn);
  }

  function updateVistaBadgeUI(vistaOn) {
    if (!el.vistaBadge || !engine) return;
    el.vistaBadge.classList.toggle('visible', Boolean(vistaOn));
    if (!vistaOn) return;
    const info = engine.getCurrentVistaInfo();
    if (el.vistaTitle) {
      el.vistaTitle.textContent = `${info.title} · AÇI ${info.shotIndex + 1}/${info.shotTotal}`;
    }
    if (el.vistaDots) {
      const dots = el.vistaDots.querySelectorAll('.j-vista-dot');
      dots.forEach((d, idx) => d.classList.toggle('active', idx === info.shotIndex));
    }
  }

  function tick(nowMs) {
    if (!active && !exitTimer) return;
    rafId = requestAnimationFrame(tick);

    const rawDt = lastFrameMs ? (nowMs - lastFrameMs) / 1000 : 0.016;
    lastFrameMs = nowMs;
    const dt = clamp(rawDt, 0.001, 0.12);
    totalElapsed += dt;

    // Smooth parallax mouse follow
    mouseX += (targetMouseX - mouseX) * Math.min(1, dt * 4.5);
    mouseY += (targetMouseY - mouseY) * Math.min(1, dt * 4.5);

    // Ambient continuous 12-min day/night cycle
    if (S.dayNightEnabled && S.dayNightMode === 'ambient') {
      ambientHour = (ambientHour + dt * (24 / 720)) % 24;
    }

    // Timer progression
    if (isCountdown) {
      countdownRem -= dt;
      if (countdownRem <= 0) {
        isCountdown = false;
        countdownRem = 0;
        isRunning = true;
      }
      updateHUD();
    } else if (isRunning && !isCompleted) {
      const st = stages[stageIndex];
      if (!isOvertime) {
        stageElapsedSec += dt;
        if (stageElapsedSec >= st.durationSec) {
          stageElapsedSec = st.durationSec;
          if (S.autoAdvance) {
            advanceStage(true);
          } else {
            isOvertime = true;
            if (st.type === 'focus') {
              syncCompletedFocusLeg(st.legIndex, S.focusMin);
            }
            if (S.chimeEnabled && typeof window.playJourneyChime === 'function') {
              window.playJourneyChime('waypoint');
            }
          }
        }
      } else {
        overtimeSec += dt;
      }
      updateHUD();
    } else {
      // Still gently update clock badge during ambient/location cycle
      if (el.timeBadge) {
        el.timeBadge.textContent = S.dayNightEnabled ? formatHourLabel(smoothedHour) : 'SABİT IŞIK';
      }
    }

    // Smooth continuous circular hour interpolation (zero abrupt jumps!)
    const routeProgress = computeRouteProgress();
    const targetHour = computeTargetHour(routeProgress);
    smoothedHour = lerpCircularHour(smoothedHour, targetHour, Math.min(1, dt * 1.4));

    const st = stages[stageIndex];
    engine.render({
      routeProgress,
      focusCount,
      hour: smoothedHour,
      dayNightEnabled: S.dayNightEnabled,
      showParticles: S.showParticles,
      showLabels: S.showLabels,
      parallax: S.parallax,
      mouseX,
      mouseY,
      isRunning,
      isBreak: Boolean(st && st.type === 'break'),
      vistaActive: isVistaActiveNow()
    }, dt, totalElapsed);
  }

  // ============================================================
  // USER ACTIONS
  // ============================================================
  function toggleStartPause() {
    if (isCompleted) {
      resetJourney();
    }
    if (isCountdown) {
      isCountdown = false;
      countdownRem = 0;
      updateHUD();
      return;
    }
    if (isRunning) {
      isRunning = false;
      updateHUD();
      return;
    }
    if (S.countdown3s && stageIndex === 0 && stageElapsedSec === 0) {
      isCountdown = true;
      countdownRem = 3;
      updateHUD();
      return;
    }
    isRunning = true;
    updateHUD();
  }

  function resetJourney() {
    isRunning = false;
    isCountdown = false;
    countdownRem = 0;
    isOvertime = false;
    overtimeSec = 0;
    isCompleted = false;
    vistaOverride = null;
    stageIndex = 0;
    stageElapsedSec = 0;
    recordedFocusLegs.clear();
    updateHUD();
  }

  function selectConcept(conceptId) {
    if (!window.JOURNEY_WORLDS || !window.JOURNEY_WORLDS[conceptId]) return;
    S.concept = conceptId;
    saveSettings();
    engine.setWorld(conceptId);

    document.querySelectorAll('.j-concept-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.concept === conceptId);
    });

    if (S.autoSound && typeof window.selectPreset === 'function') {
      window.selectPreset(engine.getWorld().defaultSound);
      syncSoundButtons();
    }
    updateHUD();
  }

  function syncSoundButtons() {
    const activePreset = window.currentPresetName || 'off';
    if (el.soundPopover) {
      el.soundPopover.querySelectorAll('.preset-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.preset === activePreset);
      });
    }
    if (el.volSlider && document.getElementById('volumeSlider')) {
      el.volSlider.value = document.getElementById('volumeSlider').value;
    }
  }

  function syncSettingsUI() {
    if (el.focusMinInput) el.focusMinInput.value = S.focusMin;
    if (el.breakMinInput) el.breakMinInput.value = S.breakMin;
    if (el.totalHoursInput) el.totalHoursInput.value = S.totalHours;

    document.querySelectorAll('.j-dur-chip').forEach((c) => {
      const f = parseInt(c.dataset.focus, 10);
      const b = parseInt(c.dataset.break, 10);
      c.classList.toggle('active', f === S.focusMin && b === S.breakMin);
    });
    document.querySelectorAll('.j-hours-chip').forEach((c) => {
      const h = parseFloat(c.dataset.hours);
      c.classList.toggle('active', Math.abs(h - S.totalHours) < 0.01);
    });

    if (el.autoAdvanceToggle) el.autoAdvanceToggle.checked = S.autoAdvance;
    if (el.countdownToggle) el.countdownToggle.checked = S.countdown3s;
    if (el.breakVistaToggle) el.breakVistaToggle.checked = S.breakVistaEnabled;
    if (el.chimeToggle) el.chimeToggle.checked = S.chimeEnabled;
    if (el.autoSoundToggle) el.autoSoundToggle.checked = S.autoSound;
    if (el.dayNightToggle) el.dayNightToggle.checked = S.dayNightEnabled;
    if (el.dayNightModeSelect) el.dayNightModeSelect.value = S.dayNightMode;
    if (el.manualHourSlider) el.manualHourSlider.value = S.manualHour;
    if (el.manualHourValue) {
      const hh = Math.floor(S.manualHour);
      const mm = Math.floor((S.manualHour - hh) * 60);
      el.manualHourValue.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    if (el.particlesToggle) el.particlesToggle.checked = S.showParticles;
    if (el.labelsToggle) el.labelsToggle.checked = S.showLabels;
    if (el.parallaxToggle) el.parallaxToggle.checked = S.parallax;
    if (el.autoHideToggle) el.autoHideToggle.checked = S.autoHideControls;

    if (el.dayNightDetails) el.dayNightDetails.style.display = S.dayNightEnabled ? 'flex' : 'none';
    if (el.manualHourWrap) el.manualHourWrap.style.display = S.dayNightMode === 'manual' ? 'flex' : 'none';
    if (el.locationWrap) el.locationWrap.style.display = S.dayNightMode === 'location' ? 'flex' : 'none';
    if (el.locationStatus) {
      el.locationStatus.textContent = (typeof S.lat === 'number')
        ? `Konum aktif (${S.lat.toFixed(1)}°, ${S.lon.toFixed(1)}°)`
        : 'Yerel PC saati kullanılıyor';
    }
    updateDurationSummaryUI();
  }

  function resetAutoHide() {
    if (!el.stage) return;
    el.stage.classList.remove('controls-hidden');
    if (autoHideTimer) clearTimeout(autoHideTimer);
    if (!S.autoHideControls || !active) return;
    if (el.drawer && el.drawer.classList.contains('open')) return;
    if (el.soundPopover && el.soundPopover.classList.contains('open')) return;
    autoHideTimer = setTimeout(() => {
      if (active && S.autoHideControls &&
        !(el.drawer && el.drawer.classList.contains('open')) &&
        !(el.soundPopover && el.soundPopover.classList.contains('open'))) {
        el.stage.classList.add('controls-hidden');
      }
    }, 3200);
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }

  let exitTimer = null;

  function enter() {
    if (!engine) init();
    if (exitTimer) { clearTimeout(exitTimer); exitTimer = null; }
    active = true;
    document.body.classList.add('mode-journey');
    engine.resize();
    engine.setWorld(S.concept);
    smoothedHour = computeTargetHour(computeRouteProgress());
    syncSoundButtons();
    syncSettingsUI();
    updateHUD();
    resetAutoHide();
    lastFrameMs = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
    if (el.stage) {
      // Trigger smooth CSS fade + zoom settle after first paint
      requestAnimationFrame(() => {
        if (active && el.stage) el.stage.classList.add('is-visible');
      });
    }
  }

  function exit() {
    active = false;
    document.body.classList.remove('mode-journey');
    if (el.stage) el.stage.classList.remove('is-visible');
    if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
    if (el.drawer) el.drawer.classList.remove('open');
    if (el.soundPopover) el.soundPopover.classList.remove('open');
    // Keep canvas alive during the 560ms crossfade out, then pause loop cleanly
    if (exitTimer) clearTimeout(exitTimer);
    exitTimer = setTimeout(() => {
      if (!active && rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      exitTimer = null;
    }, 600);
  }

  function init() {
    if (initialized) return;
    initialized = true;
    loadSettings();

    el.stage = document.getElementById('journeyStage');
    el.canvas = document.getElementById('journeyCanvas2D');
    if (!el.stage || !el.canvas) return;

    el.statusLabel = document.getElementById('jStatusLabel');
    el.timerDisplay = document.getElementById('jTimerDisplay');
    el.segments = document.getElementById('jSegments');
    el.metricKey = document.getElementById('jMetricKey');
    el.metricVal = document.getElementById('jMetricVal');
    el.nextKey = document.getElementById('jNextKey');
    el.nextVal = document.getElementById('jNextVal');
    el.overtimeHint = document.getElementById('jOvertimeHint');
    el.timeBadge = document.getElementById('jTimeBadge');
    el.vistaBadge = document.getElementById('jVistaBadge');
    el.vistaTitle = document.getElementById('jVistaTitle');
    el.vistaDots = document.getElementById('jVistaDots');
    el.vistaPrevBtn = document.getElementById('jVistaPrevBtn');
    el.vistaNextBtn = document.getElementById('jVistaNextBtn');

    el.startPauseBtn = document.getElementById('jStartPauseBtn');
    el.resetBtn = document.getElementById('jResetBtn');
    el.skipBtn = document.getElementById('jSkipBtn');
    el.vistaBtn = document.getElementById('jVistaBtn');
    el.soundBtn = document.getElementById('jSoundBtn');
    el.settingsBtn = document.getElementById('jSettingsBtn');
    el.fullscreenBtn = document.getElementById('jFullscreenBtn');
    el.exitBtn = document.getElementById('jExitBtn');

    el.soundPopover = document.getElementById('journeySoundPopover');
    el.soundPopClose = document.getElementById('jSoundPopClose');
    el.volSlider = document.getElementById('jVolumeSlider');

    el.drawer = document.getElementById('journeyDrawer');
    el.drawerClose = document.getElementById('jDrawerClose');
    el.totalHoursInput = document.getElementById('jTotalHoursInput');
    el.focusMinInput = document.getElementById('jFocusMinInput');
    el.breakMinInput = document.getElementById('jBreakMinInput');
    el.durationSummary = document.getElementById('jDurationSummary');
    el.autoAdvanceToggle = document.getElementById('jAutoAdvanceToggle');
    el.countdownToggle = document.getElementById('jCountdownToggle');
    el.breakVistaToggle = document.getElementById('jBreakVistaToggle');
    el.chimeToggle = document.getElementById('jChimeToggle');
    el.autoSoundToggle = document.getElementById('jAutoSoundToggle');
    el.dayNightToggle = document.getElementById('jDayNightToggle');
    el.dayNightDetails = document.getElementById('jDayNightDetails');
    el.dayNightModeSelect = document.getElementById('jDayNightModeSelect');
    el.locationWrap = document.getElementById('jLocationWrap');
    el.locationStatus = document.getElementById('jLocationStatus');
    el.requestLocationBtn = document.getElementById('jRequestLocationBtn');
    el.manualHourWrap = document.getElementById('jManualHourWrap');
    el.manualHourSlider = document.getElementById('jManualHourSlider');
    el.manualHourValue = document.getElementById('jManualHourValue');
    el.particlesToggle = document.getElementById('jParticlesToggle');
    el.labelsToggle = document.getElementById('jLabelsToggle');
    el.parallaxToggle = document.getElementById('jParallaxToggle');
    el.autoHideToggle = document.getElementById('jAutoHideToggle');

    engine = new window.Journey2DEngine(el.canvas);
    engine.onVistaChange(() => updateVistaBadgeUI(isVistaActiveNow()));
    buildStages(false);

    // Bind dock & top buttons
    el.startPauseBtn.addEventListener('click', toggleStartPause);
    el.resetBtn.addEventListener('click', resetJourney);
    el.skipBtn.addEventListener('click', () => advanceStage(false));
    el.overtimeHint.addEventListener('click', () => advanceStage(false));
    el.fullscreenBtn.addEventListener('click', toggleFullscreen);
    el.exitBtn.addEventListener('click', () => {
      if (typeof window.setMode === 'function') window.setMode('pomodoro');
      else exit();
    });

    el.vistaBtn.addEventListener('click', () => {
      const willOpen = !isVistaActiveNow();
      if (willOpen && engine) {
        // Lock vista strictly to the current stage's stop (never a stale stop!)
        const st = stages[stageIndex] || stages[0];
        const worldVistas = engine.getWorld().vistas.length;
        const stopIdx = isCompleted
          ? worldVistas - 1
          : Math.min(worldVistas - 1, Math.floor((st.legIndex / Math.max(1, focusCount)) * worldVistas));
        engine.setVistaIndex(stopIdx);
      }
      vistaOverride = willOpen;
      updateHUD();
    });

    // Left / Right / Dots switch CAMERA ANGLES (1/3..3/3) of the SAME reached stop!
    if (el.vistaPrevBtn) el.vistaPrevBtn.addEventListener('click', () => engine.stepCameraShot(-1));
    if (el.vistaNextBtn) el.vistaNextBtn.addEventListener('click', () => engine.stepCameraShot(1));
    if (el.vistaDots) {
      el.vistaDots.querySelectorAll('.j-vista-dot').forEach((dot, idx) => {
        dot.addEventListener('click', () => engine.setCameraShot(idx));
      });
    }

    // Concept buttons
    document.querySelectorAll('.j-concept-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.concept === S.concept);
      btn.addEventListener('click', () => selectConcept(btn.dataset.concept));
    });

    // Sound popover
    el.soundBtn.addEventListener('click', () => {
      el.soundPopover.classList.toggle('open');
      if (el.drawer) el.drawer.classList.remove('open');
      syncSoundButtons();
      resetAutoHide();
    });
    el.soundPopClose.addEventListener('click', () => el.soundPopover.classList.remove('open'));
    el.soundPopover.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof window.selectPreset === 'function') window.selectPreset(btn.dataset.preset);
        syncSoundButtons();
      });
    });
    el.volSlider.addEventListener('input', () => {
      const mainVol = document.getElementById('volumeSlider');
      if (mainVol) {
        mainVol.value = el.volSlider.value;
        mainVol.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    // Settings drawer
    el.settingsBtn.addEventListener('click', () => {
      el.drawer.classList.toggle('open');
      el.soundPopover.classList.remove('open');
      syncSettingsUI();
      resetAutoHide();
    });
    el.drawerClose.addEventListener('click', () => {
      el.drawer.classList.remove('open');
      resetAutoHide();
    });

    // Total hours chips + input
    const applyDurationChange = () => {
      S.totalHours = clamp(parseFloat(el.totalHoursInput.value) || 3, 0.5, 12);
      S.focusMin = clamp(parseInt(el.focusMinInput.value, 10) || 50, 1, 180);
      S.breakMin = clamp(parseInt(el.breakMinInput.value, 10) || 10, 1, 60);
      saveSettings();
      buildStages(isRunning || stageElapsedSec > 0);
      syncSettingsUI();
      updateHUD();
    };

    document.querySelectorAll('.j-hours-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        el.totalHoursInput.value = chip.dataset.hours;
        applyDurationChange();
      });
    });
    document.querySelectorAll('.j-dur-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        el.focusMinInput.value = chip.dataset.focus;
        el.breakMinInput.value = chip.dataset.break;
        applyDurationChange();
      });
    });
    el.totalHoursInput.addEventListener('change', applyDurationChange);
    el.focusMinInput.addEventListener('change', applyDurationChange);
    el.breakMinInput.addEventListener('change', applyDurationChange);

    // Toggles
    const bindToggle = (input, key, cb) => {
      if (!input) return;
      input.addEventListener('change', () => {
        S[key] = input.checked;
        saveSettings();
        if (cb) cb();
        updateHUD();
      });
    };
    bindToggle(el.autoAdvanceToggle, 'autoAdvance');
    bindToggle(el.countdownToggle, 'countdown3s');
    bindToggle(el.breakVistaToggle, 'breakVistaEnabled');
    bindToggle(el.chimeToggle, 'chimeEnabled');
    bindToggle(el.autoSoundToggle, 'autoSound');
    bindToggle(el.dayNightToggle, 'dayNightEnabled', syncSettingsUI);
    bindToggle(el.particlesToggle, 'showParticles');
    bindToggle(el.labelsToggle, 'showLabels');
    bindToggle(el.parallaxToggle, 'parallax');
    bindToggle(el.autoHideToggle, 'autoHideControls', resetAutoHide);

    // Day/night mode & manual slider & location
    el.dayNightModeSelect.addEventListener('change', () => {
      S.dayNightMode = el.dayNightModeSelect.value;
      saveSettings();
      syncSettingsUI();
      updateHUD();
    });
    document.querySelectorAll('.j-time-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        S.manualHour = parseFloat(btn.dataset.hour) || 7.5;
        saveSettings();
        syncSettingsUI();
        updateHUD();
      });
    });
    el.manualHourSlider.addEventListener('input', () => {
      S.manualHour = parseFloat(el.manualHourSlider.value) || 7.5;
      saveSettings();
      syncSettingsUI();
      updateHUD();
    });
    el.requestLocationBtn.addEventListener('click', () => {
      if (!navigator.geolocation) {
        el.locationStatus.textContent = 'Tarayıcı konum desteklemiyor';
        return;
      }
      el.locationStatus.textContent = 'Konum alınıyor...';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          S.lat = pos.coords.latitude;
          S.lon = pos.coords.longitude;
          saveSettings();
          syncSettingsUI();
          updateHUD();
        },
        () => {
          el.locationStatus.textContent = 'Konum izni reddedildi (PC saati aktif)';
        }
      );
    });

    // Launch button inside main Settings/Theme drawer
    const launchBtn = document.getElementById('openJourneyFromSettingsBtn');
    if (launchBtn) {
      launchBtn.addEventListener('click', () => {
        const settingsBackdrop = document.getElementById('settingsBackdrop');
        if (settingsBackdrop) settingsBackdrop.classList.remove('open');
        const settingsDrawer = document.getElementById('settingsDrawer');
        if (settingsDrawer) settingsDrawer.classList.remove('open');
        if (typeof window.setMode === 'function') window.setMode('journey');
        else enter();
      });
    }

    // Parallax & auto-hide listeners
    window.addEventListener('resize', () => { if (engine) engine.resize(); });
    el.stage.addEventListener('mousemove', (e) => {
      targetMouseX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      targetMouseY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      resetAutoHide();
    });
    el.stage.addEventListener('mousedown', resetAutoHide);
    el.stage.addEventListener('touchstart', resetAutoHide, { passive: true });

    // Keyboard shortcuts when Journey mode is active
    window.addEventListener('keydown', (e) => {
      if (!active) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        toggleStartPause();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        vistaOverride = !isVistaActiveNow();
        updateHUD();
      } else if (e.key === 'ArrowRight' && isVistaActiveNow()) {
        e.preventDefault();
        engine.stepVista(1);
      } else if (e.key === 'ArrowLeft' && isVistaActiveNow()) {
        e.preventDefault();
        engine.stepVista(-1);
      } else if (e.key === 'Escape') {
        if (el.drawer.classList.contains('open')) el.drawer.classList.remove('open');
        else if (el.soundPopover.classList.contains('open')) el.soundPopover.classList.remove('open');
      }
    });
  }

  window.JourneyMode = {
    init,
    enter,
    exit,
    isActive: () => active,
    selectConcept
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
