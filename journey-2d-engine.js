/* ============================================================
   SELMERSHOW — PURE 2D PAINTERLY JOURNEY ENGINE & VISTA GALLERY
   4 HD Illustrated 2D Worlds + Living Atmospheric Shaders +
   Animated Break Vista Slideshow + Wild West Steam Locomotive
   ============================================================ */
(function () {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function lerpRGB(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];
  }

  // Smooth continuous 24h atmospheric lighting stops (never crushes art to muddy black)
  const LIGHT_STOPS = [
    { h: 0.0,  mult: [148, 162, 212], multA: 0.44, glow: [110, 155, 240], glowA: 0.14, sunBeamA: 0.00, starA: 0.92, nightGlow: 0.95 },
    { h: 5.0,  mult: [176, 174, 218], multA: 0.32, glow: [232, 148, 134], glowA: 0.20, sunBeamA: 0.10, starA: 0.50, nightGlow: 0.65 },
    { h: 7.2,  mult: [248, 224, 198], multA: 0.16, glow: [255, 192, 128], glowA: 0.24, sunBeamA: 0.28, starA: 0.06, nightGlow: 0.18 },
    { h: 12.2, mult: [255, 255, 255], multA: 0.00, glow: [255, 248, 232], glowA: 0.07, sunBeamA: 0.14, starA: 0.00, nightGlow: 0.00 },
    { h: 17.5, mult: [252, 208, 174], multA: 0.20, glow: [255, 166, 98],  glowA: 0.28, sunBeamA: 0.34, starA: 0.04, nightGlow: 0.24 },
    { h: 20.2, mult: [174, 168, 218], multA: 0.36, glow: [198, 132, 186], glowA: 0.18, sunBeamA: 0.06, starA: 0.58, nightGlow: 0.72 },
    { h: 24.0, mult: [148, 162, 212], multA: 0.44, glow: [110, 155, 240], glowA: 0.14, sunBeamA: 0.00, starA: 0.92, nightGlow: 0.95 }
  ];

  function evalAtmosphere(hour) {
    const h = ((hour % 24) + 24) % 24;
    let a = LIGHT_STOPS[0], b = LIGHT_STOPS[1];
    for (let i = 0; i < LIGHT_STOPS.length - 1; i++) {
      if (h >= LIGHT_STOPS[i].h && h <= LIGHT_STOPS[i + 1].h) {
        a = LIGHT_STOPS[i];
        b = LIGHT_STOPS[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, b.h - a.h);
    const t = smoothstep(0, 1, (h - a.h) / span);
    return {
      mult: lerpRGB(a.mult, b.mult, t),
      multA: lerp(a.multA, b.multA, t),
      glow: lerpRGB(a.glow, b.glow, t),
      glowA: lerp(a.glowA, b.glowA, t),
      sunBeamA: lerp(a.sunBeamA, b.sunBeamA, t),
      starA: lerp(a.starA, b.starA, t),
      nightGlow: lerp(a.nightGlow, b.nightGlow, t)
    };
  }

  // Catmull-Rom spline with uniform arc-length lookup
  function buildSpline(pts) {
    const dense = [];
    const segs = 28;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        const t2 = t * t, t3 = t2 * t;
        const x = 0.5 * (
          (2 * p1[0]) +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
        );
        const y = 0.5 * (
          (2 * p1[1]) +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
        );
        dense.push([x, y]);
      }
    }
    dense.push(pts[pts.length - 1]);

    const cumLen = [0];
    let total = 0;
    for (let i = 1; i < dense.length; i++) {
      const dx = dense[i][0] - dense[i - 1][0];
      const dy = dense[i][1] - dense[i - 1][1];
      total += Math.hypot(dx, dy);
      cumLen.push(total);
    }

    function sampleAt(u) {
      const uu = clamp(u, 0, 1);
      const target = uu * total;
      let lo = 0, hi = cumLen.length - 1;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (cumLen[mid] <= target) lo = mid;
        else hi = mid;
      }
      const segLen = Math.max(1e-6, cumLen[hi] - cumLen[lo]);
      const f = (target - cumLen[lo]) / segLen;
      const x = lerp(dense[lo][0], dense[hi][0], f);
      const y = lerp(dense[lo][1], dense[hi][1], f);

      // Smooth tangent angle using small neighborhood
      const ia = Math.max(0, lo - 2);
      const ib = Math.min(dense.length - 1, hi + 2);
      const angle = Math.atan2(dense[ib][1] - dense[ia][1], dense[ib][0] - dense[ia][0]);
      return { x, y, angle };
    }

    return { dense, cumLen, total, sampleAt };
  }

  // 4 Illustrated 2D Worlds + Exact Pixel-Mapped Routes + 3 Living Break Vistas Each
  const WORLDS = {
    alpine: {
      id: 'alpine',
      name: 'Alp Dağları',
      accent: '#f4c15d',
      accentRgb: '244, 193, 93',
      trailCore: '#fff7dd',
      trailGlow: '#f6bc52',
      defaultSound: 'alpineWind',
      metricKey: 'RAKIM',
      metricUnit: 'M',
      maxMetric: 2960,
      mapSrc: 'assets/journey/alpine_map.webp',
      sunOrigin: [0.84, 0.14],
      particleKind: 'alpine',
      markerKind: 'orb',
      // Traced directly on grid_alpine.jpg
      pathPts: [
        [0.165, 0.505],
        [0.212, 0.532],
        [0.180, 0.576],
        [0.236, 0.622],
        [0.274, 0.676],
        [0.244, 0.726],
        [0.232, 0.768],
        [0.292, 0.794],
        [0.355, 0.816],
        [0.432, 0.790],
        [0.486, 0.742],
        [0.536, 0.680],
        [0.562, 0.602],
        [0.534, 0.520],
        [0.515, 0.435],
        [0.556, 0.360],
        [0.612, 0.295],
        [0.676, 0.242],
        [0.736, 0.186],
        [0.776, 0.130],
        [0.808, 0.085]
      ],
      baseLandmarks: [
        { name: 'NEHİR AĞZI', metric: 0,    align: 'right', dx: 16, dy: -6 },
        { name: 'AŞAĞI GÖL',  metric: 340,  align: 'left',  dx: -16, dy: 14 },
        { name: 'BATI SIRTI', metric: 1850, align: 'left',  dx: -18, dy: -6 },
        { name: 'ZİRVE',      metric: 2960, align: 'left',  dx: -20, dy: 10 }
      ],
      extraStopNames: ['ÇAM GEÇİDİ', 'ŞELALE YAYLASI', 'BUZUL KAMP', 'KAYALIK EŞİK', 'KARLI DÜZLÜK', 'YÜKSEK SIRT'],
      vistas: [
        {
          src: 'assets/journey/alpine_vista1.webp',
          title: 'Göl Kıyısı · Altın Saat',
          subtitle: 'Turkuaz Alp Gölünde Dinlenme',
          motion: { sx0: 1.03, sx1: 1.12, px0: -0.015, px1: 0.022, py0: 0.008, py1: -0.014 },
          effect: 'alpineLake'
        },
        {
          src: 'assets/journey/alpine_vista2.webp',
          title: 'Şelale Vadisi · Güneş Hüzmeleri',
          subtitle: 'Çam Ormanında Serin Su Sesi',
          motion: { sx0: 1.10, sx1: 1.02, px0: 0.022, px1: -0.018, py0: -0.012, py1: 0.014 },
          effect: 'alpineWaterfall'
        },
        {
          src: 'assets/journey/alpine_vista3.webp',
          title: 'Zirve Sırtı · Bulut Denizi',
          subtitle: 'Bulutların Üstünde Gün Batımı',
          motion: { sx0: 1.02, sx1: 1.11, px0: -0.024, px1: 0.020, py0: 0.012, py1: -0.008 },
          effect: 'alpineSummit'
        }
      ]
    },

    kyoto: {
      id: 'kyoto',
      name: 'Kyoto',
      accent: '#f7a8c4',
      accentRgb: '247, 168, 196',
      trailCore: '#fff1f7',
      trailGlow: '#f68db8',
      defaultSound: 'kyotoBreeze',
      metricKey: 'RAKIM',
      metricUnit: 'M',
      maxMetric: 880,
      mapSrc: 'assets/journey/kyoto_map.webp',
      sunOrigin: [0.90, 0.22],
      particleKind: 'kyoto',
      markerKind: 'orb',
      // Traced directly on grid_kyoto.jpg — long balanced 3-leg trail!
      pathPts: [
        [0.155, 0.655],
        [0.172, 0.728],
        [0.162, 0.806],
        [0.214, 0.892],
        [0.312, 0.892],
        [0.365, 0.838],
        [0.435, 0.784],
        [0.515, 0.764],
        [0.585, 0.758],
        [0.625, 0.684],
        [0.668, 0.638],
        [0.725, 0.608],
        [0.628, 0.600],
        [0.580, 0.568],
        [0.642, 0.526],
        [0.692, 0.482],
        [0.726, 0.428],
        [0.766, 0.376],
        [0.822, 0.336]
      ],
      baseLandmarks: [
        { name: 'TORİİ KAPISI',      metric: 0,   align: 'right', dx: 18, dy: -18 },
        { name: 'KIZIL KÖPRÜ',       metric: 180, align: 'left',  dx: -16, dy: 24 },
        { name: 'ÇAY EVİ TAPINAĞI',  metric: 420, align: 'right', dx: 18, dy: 20 },
        { name: 'ALTIN PAGODA',      metric: 880, align: 'left',  dx: -26, dy: -28 }
      ],
      extraStopNames: ['BAMBU KORUSU', 'FENERLİ PATİKA', 'KOİ ŞELALESİ', 'ZEN BAHÇESİ', 'TAŞ MERDİVENLER', 'SİSLİ TERAS'],
      vistas: [
        {
          src: 'assets/journey/kyoto_vista3.webp',
          title: 'Kızıl Köprü & Sakura Deresi',
          subtitle: 'Uçuşan Yapraklar ve Şelale Serinliği',
          motion: { sx0: 1.04, sx1: 1.12, px0: -0.015, px1: 0.022, py0: 0.012, py1: -0.014 },
          effect: 'kyotoBridge'
        },
        {
          src: 'assets/journey/kyoto_vista1.webp',
          title: 'Çay Evi & Zen Bahçesi',
          subtitle: 'Alacakaranlıkta Fener Işığı ve Bambu Sesi',
          motion: { sx0: 1.03, sx1: 1.11, px0: -0.020, px1: 0.018, py0: 0.008, py1: -0.010 },
          effect: 'kyotoZen'
        },
        {
          src: 'assets/journey/kyoto_vista2.webp',
          title: 'Pagoda Terası · Gün Batımı',
          subtitle: 'Kiraz Çiçekleri Üzerinden Kyoto Vadisi',
          motion: { sx0: 1.11, sx1: 1.03, px0: 0.018, px1: -0.022, py0: -0.008, py1: 0.012 },
          effect: 'kyotoSunset'
        }
      ]
    },

    cyberpunk: {
      id: 'cyberpunk',
      name: 'Siberpunk',
      accent: '#38e8ff',
      accentRgb: '56, 232, 255',
      trailCore: '#e6fcff',
      trailGlow: '#2be4ff',
      defaultSound: 'cyberpunkRain',
      metricKey: 'KATMAN',
      metricUnit: 'M',
      maxMetric: 1120,
      mapSrc: 'assets/journey/cyberpunk_map.webp',
      sunOrigin: [0.88, 0.12],
      particleKind: 'cyberpunk',
      markerKind: 'orb',
      // Traced directly on grid_cyberpunk.jpg — harbor -> glass terminal -> sky bridge -> Citadel Spire
      pathPts: [
        [0.145, 0.796],
        [0.214, 0.762],
        [0.264, 0.726],
        [0.314, 0.702],
        [0.365, 0.720],
        [0.435, 0.755],
        [0.515, 0.790],
        [0.525, 0.724],
        [0.566, 0.660],
        [0.625, 0.614],
        [0.675, 0.564],
        [0.735, 0.518],
        [0.768, 0.438],
        [0.775, 0.336],
        [0.782, 0.220],
        [0.788, 0.115]
      ],
      baseLandmarks: [
        { name: 'NEON LİMAN',   metric: 0,    align: 'left',  dx: -12, dy: 24 },
        { name: 'CAM İSTASYON', metric: 180,  align: 'left',  dx: -16, dy: 24 },
        { name: 'GÖK KÖPRÜ',    metric: 540,  align: 'left',  dx: -20, dy: -14 },
        { name: 'KULE ZİRVESİ', metric: 1120, align: 'left',  dx: -22, dy: 14 }
      ],
      extraStopNames: ['HOLOGRAM PAZAR', 'RAYLI KAVŞAK', 'NEON KANAL', 'ARCO TERASI', 'BULUT GEÇİDİ', 'IŞIK HALKA'],
      vistas: [
        {
          src: 'assets/journey/cyberpunk_vista1.webp',
          title: 'Neon Liman & Cam Raylı Hat',
          subtitle: 'Yağmurlu Sokaklar ve Amber Işık Yansımaları',
          motion: { sx0: 1.04, sx1: 1.13, px0: -0.022, px1: 0.020, py0: 0.010, py1: -0.012 },
          effect: 'cyberHarbor'
        },
        {
          src: 'assets/journey/cyberpunk_vista2.webp',
          title: 'Gece Kenti · Yağmurlu Ufuk',
          subtitle: 'Neo-Noir Gökdelenler ve Sisli Körfez',
          motion: { sx0: 1.12, sx1: 1.03, px0: 0.020, px1: -0.022, py0: -0.010, py1: 0.012 },
          effect: 'cyberNoir'
        },
        {
          src: 'assets/journey/cyberpunk_vista3.webp',
          title: 'Zirve Kulesi · Altın Projektörler',
          subtitle: 'Bulutları Yaran Blade Runner Işık Hüzmeleri',
          motion: { sx0: 1.03, sx1: 1.12, px0: 0.015, px1: -0.020, py0: 0.016, py1: -0.016 },
          effect: 'cyberSpire'
        }
      ]
    },

    wildwest: {
      id: 'wildwest',
      name: 'Vahşi Batı',
      accent: '#f5a64b',
      accentRgb: '245, 166, 75',
      trailCore: '#ffefd0',
      trailGlow: '#f2953a',
      defaultSound: 'westernTrain',
      metricKey: 'MESAFE',
      metricUnit: 'KM',
      maxMetric: 85,
      mapSrc: 'assets/journey/wildwest_map.webp',
      sunOrigin: [0.18, 0.16],
      particleKind: 'wildwest',
      markerKind: 'orb',
      // Traced dead-center on the single continuous wooden-tie steel rails of wildwest_map.webp!
      pathPts: [
        [0.142, 0.886],
        [0.242, 0.842],
        [0.348, 0.788],
        [0.455, 0.734],
        [0.558, 0.678],
        [0.640, 0.625],
        [0.718, 0.574],
        [0.806, 0.525],
        [0.886, 0.474],
        [0.922, 0.415],
        [0.916, 0.358],
        [0.888, 0.318],
        [0.822, 0.292]
      ],
      baseLandmarks: [
        { name: 'KANYON İSTASYONU',  metric: 0,  align: 'right', dx: 18, dy: -28 },
        { name: 'KANYON KÖPRÜSÜ',    metric: 24, align: 'right', dx: 18, dy: 24 },
        { name: 'TOZLU KASABA',      metric: 52, align: 'left',  dx: -18, dy: -26 },
        { name: 'ALTIN TEPE',        metric: 85, align: 'left',  dx: -24, dy: -22 }
      ],
      extraStopNames: ['SU KULESİ', 'KAKTÜS GEÇİDİ', 'NEHİR MAKASI', 'SALOON DURAĞI', 'KIZIL VİRAJ', 'MESA KAMP'],
      vistas: [
        {
          src: 'assets/journey/wildwest_vista2.webp',
          title: 'Ahşap Demiryolu Köprüsü',
          subtitle: 'Turkuaz Kanyon Nehri Üzerinden Tren Hattı',
          motion: { sx0: 1.12, sx1: 1.03, px0: 0.020, px1: -0.020, py0: -0.010, py1: 0.012 },
          effect: 'westBridge'
        },
        {
          src: 'assets/journey/wildwest_vista3.webp',
          title: 'Tozlu Kasaba & Fener Işıkları',
          subtitle: 'Gün Batımında Kovboy Kasabası ve Kızıl Mesa',
          motion: { sx0: 1.03, sx1: 1.12, px0: -0.016, px1: 0.022, py0: 0.014, py1: -0.014 },
          effect: 'westTown'
        },
        {
          src: 'assets/journey/wildwest_vista1.webp',
          title: 'Altın Tepe · Kanyon Ufku',
          subtitle: 'Kızıl Kayalıklar Üzerinde Altın Gün Batımı',
          motion: { sx0: 1.04, sx1: 1.13, px0: -0.020, px1: 0.022, py0: 0.010, py1: -0.012 },
          effect: 'westCanyon'
        }
      ]
    }
  };

  // Prebuild splines once
  Object.values(WORLDS).forEach((w) => {
    w.spline = buildSpline(w.pathPts);
  });

  // Dynamically generate evenly distributed waypoints for ANY number of focus stages!
  function getWaypointsForWorld(worldId, focusCount) {
    const w = WORLDS[worldId] || WORLDS.alpine;
    const n = Math.max(1, Math.min(12, focusCount || 3));
    const list = [];

    if (n === 3) {
      // Exact 4 iconic landmarks
      const ts = [0, 0.3333, 0.6667, 1.0];
      for (let i = 0; i < 4; i++) {
        const lm = w.baseLandmarks[i];
        const pt = w.spline.sampleAt(ts[i]);
        list.push({
          t: ts[i],
          x: pt.x,
          y: pt.y,
          name: lm.name,
          metric: lm.metric,
          align: lm.align,
          dx: lm.dx,
          dy: lm.dy
        });
      }
      return list;
    }

    // Dynamic scaling for 1, 2, 4..12 focus legs
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const pt = w.spline.sampleAt(t);
      const metric = Math.round(w.maxMetric * t);
      let name, align = 'right', dx = 16, dy = -14;
      if (i === 0) {
        const lm = w.baseLandmarks[0];
        name = lm.name; align = lm.align; dx = lm.dx; dy = lm.dy;
      } else if (i === n) {
        const lm = w.baseLandmarks[3];
        name = lm.name; align = lm.align; dx = lm.dx; dy = lm.dy;
      } else if (n === 2 && i === 1) {
        const lm = w.baseLandmarks[1];
        name = lm.name; align = lm.align; dx = lm.dx; dy = lm.dy;
      } else {
        // Pick closest iconic landmark or rich extra stop name
        const pool = [w.baseLandmarks[1].name, w.baseLandmarks[2].name].concat(w.extraStopNames);
        name = pool[(i - 1) % pool.length];
        align = (i % 2 === 0) ? 'left' : 'right';
        dx = align === 'left' ? -16 : 16;
        dy = (i % 2 === 0) ? -18 : 20;
      }
      list.push({ t, x: pt.x, y: pt.y, name, metric, align, dx, dy });
    }
    return list;
  }

  class Journey2DEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.w = 1280;
      this.h = 720;
      this.dpr = 1;

      this.worldId = 'alpine';
      this.images = {};
      this.stars = this._createStars(150);
      this.particles = this._createParticles(110);
      this.steamPuffs = [];
      this.steamTimer = 0;
      this.flyers = this._createFlyers(14);

      // Break Vista gallery state (locked to reached stop + 3 cinematic camera angles of that stop!)
      this.vistaBlend = 0;       // 0 = main map, 1 = full break vista
      this.vistaIndex = 0;       // which stop's vista (0 = Stop 1, 1 = Stop 2, 2 = Stop 3)
      this.prevVistaIndex = 0;
      this.cameraShotIndex = 0;  // 0..2 distinct cinematic framing angles of the SAME stop
      this.prevCameraShotIndex = 0;
      this.vistaSlideElapsed = 0;
      this.vistaCrossfade = 1;   // 0..1 smooth crossfade between shots/vistas
      this.vistaSlideDuration = 20; // seconds per cinematic angle
      this.vistaCrossfadeDur = 2.6; // seconds smooth crossfade

      this._onVistaChange = null;
      this.resize();
      this._preloadWorld('alpine');
    }

    onVistaChange(cb) {
      this._onVistaChange = cb;
    }

    _loadImage(src) {
      if (this.images[src]) return this.images[src];
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      this.images[src] = img;
      return img;
    }

    _preloadWorld(worldId) {
      const w = WORLDS[worldId];
      if (!w) return;
      this._loadImage(w.mapSrc);
      w.vistas.forEach((v) => this._loadImage(v.src));
    }

    setWorld(worldId) {
      if (!WORLDS[worldId]) worldId = 'alpine';
      if (this.worldId !== worldId) {
        this.worldId = worldId;
        this.vistaIndex = 0;
        this.prevVistaIndex = 0;
        this.vistaSlideElapsed = 0;
        this.vistaCrossfade = 1;
        this.steamPuffs.length = 0;
        this._preloadWorld(worldId);
        this._notifyVista();
      } else {
        this._preloadWorld(worldId);
      }
    }

    getWorld(worldId) {
      return WORLDS[worldId || this.worldId] || WORLDS.alpine;
    }

    getWaypoints(focusCount) {
      return getWaypointsForWorld(this.worldId, focusCount);
    }

    setVistaIndex(idx) {
      const w = this.getWorld();
      const total = w.vistas.length;
      const next = ((idx % total) + total) % total;
      if (next === this.vistaIndex) return;
      this.prevVistaIndex = this.vistaIndex;
      this.prevCameraShotIndex = this.cameraShotIndex;
      this.vistaIndex = next;
      this.cameraShotIndex = 0;
      this.vistaSlideElapsed = 0;
      this.vistaCrossfade = 0;
      this._notifyVista();
    }

    nextCameraShot() {
      this.prevVistaIndex = this.vistaIndex;
      this.prevCameraShotIndex = this.cameraShotIndex;
      this.cameraShotIndex = (this.cameraShotIndex + 1) % 3;
      this.vistaSlideElapsed = 0;
      this.vistaCrossfade = 0;
    }

    stepVista(delta) {
      this.setVistaIndex(this.vistaIndex + delta);
    }

    getCurrentVistaInfo() {
      const w = this.getWorld();
      const v = w.vistas[this.vistaIndex] || w.vistas[0];
      return {
        index: this.vistaIndex,
        total: w.vistas.length,
        title: v.title,
        subtitle: v.subtitle
      };
    }

    _notifyVista() {
      if (typeof this._onVistaChange === 'function') {
        this._onVistaChange(this.getCurrentVistaInfo());
      }
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.w = Math.max(320, Math.round(rect.width || window.innerWidth));
      this.h = Math.max(240, Math.round(rect.height || window.innerHeight));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
    }

    _createStars(n) {
      const arr = [];
      for (let i = 0; i < n; i++) {
        arr.push({
          x: Math.random(),
          y: Math.pow(Math.random(), 1.45) * 0.44,
          r: 0.6 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          speed: 0.7 + Math.random() * 2.0
        });
      }
      return arr;
    }

    _createParticles(n) {
      const arr = [];
      for (let i = 0; i < n; i++) {
        arr.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.018,
          vy: 0.012 + Math.random() * 0.032,
          size: 1.5 + Math.random() * 3.8,
          alpha: 0.25 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 2.2
        });
      }
      return arr;
    }

    _createFlyers(n) {
      const arr = [];
      for (let i = 0; i < n; i++) {
        arr.push({
          x: Math.random(),
          y: 0.22 + Math.random() * 0.52,
          vx: (Math.random() > 0.5 ? 1 : -1) * (0.025 + Math.random() * 0.05),
          len: 14 + Math.random() * 26,
          warm: Math.random() > 0.45
        });
      }
      return arr;
    }

    // Cover-fit image rectangle with optional zoom/pan (for parallax & Ken Burns)
    _computeCoverRect(img, zoom, panX, panY) {
      const iw = img.naturalWidth || 1920;
      const ih = img.naturalHeight || 1080;
      const scale = Math.max(this.w / iw, this.h / ih) * zoom;
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (this.w - dw) * 0.5 + panX * this.w;
      const dy = (this.h - dh) * 0.5 + panY * this.h;
      return { dx, dy, dw, dh };
    }

    _drawCoverImage(ctx, img, zoom, panX, panY, alpha) {
      if (!img || !img.complete || !img.naturalWidth) return null;
      const r = this._computeCoverRect(img, zoom, panX, panY);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, r.dx, r.dy, r.dw, r.dh);
      ctx.restore();
      return r;
    }

    _drawVistaSlide(ctx, vista, shotIdx, elapsed, alpha) {
      const img = this._loadImage(vista.src);
      const frac = clamp(elapsed / this.vistaSlideDuration, 0, 1);
      // Smooth sine-eased cinematic Ken Burns — 3 distinct angles of the SAME reached stop!
      const ease = 0.5 - 0.5 * Math.cos(frac * Math.PI);
      const m = vista.motion;
      const shots = [
        // Shot 0: Wide panoramic establishing drift
        { sx0: m.sx0, sx1: m.sx1, px0: m.px0, px1: m.px1, py0: m.py0, py1: m.py1 },
        // Shot 1: Closer intimate scenic detail pan (right-to-left)
        { sx0: 1.15, sx1: 1.24, px0: 0.045, px1: -0.045, py0: 0.015, py1: -0.020 },
        // Shot 2: Slow pull-back reveal with gentle vertical crane
        { sx0: 1.22, sx1: 1.05, px0: -0.035, px1: 0.025, py0: -0.028, py1: 0.018 }
      ];
      const sh = shots[(shotIdx || 0) % shots.length];
      const zoom = lerp(sh.sx0, sh.sx1, ease);
      const px = lerp(sh.px0, sh.px1, ease);
      const py = lerp(sh.py0, sh.py1, ease);
      this._drawCoverImage(ctx, img, zoom, px, py, alpha);
    }

    _drawAtmosphere(ctx, world, hour, dayNightEnabled, elapsed) {
      const atmo = dayNightEnabled ? evalAtmosphere(hour) : {
        mult: [255, 255, 255], multA: 0, glow: [255, 224, 178], glowA: 0.08, sunBeamA: 0.14, starA: 0, nightGlow: 0.08
      };

      // 1. Gentle painterly color-grade tint (multiply keeps highlights crisp, never murky)
      if (atmo.multA > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `rgba(${atmo.mult[0]}, ${atmo.mult[1]}, ${atmo.mult[2]}, ${atmo.multA.toFixed(3)})`;
        ctx.fillRect(0, 0, this.w, this.h);
        ctx.restore();
      }

      // 2. Soft atmospheric horizon light glow (screen)
      const sx = world.sunOrigin[0] * this.w;
      const sy = world.sunOrigin[1] * this.h;
      if (atmo.glowA > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const rad = Math.max(this.w, this.h) * 0.72;
        const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
        grad.addColorStop(0, `rgba(${atmo.glow[0]}, ${atmo.glow[1]}, ${atmo.glow[2]}, ${(atmo.glowA * 0.92).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${atmo.glow[0]}, ${atmo.glow[1]}, ${atmo.glow[2]}, ${(atmo.glowA * 0.34).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.w, this.h);
        ctx.restore();
      }

      // 3. Diagonal volumetric sunbeams (or Blade Runner sweeping searchlights!)
      if (world.id === 'cyberpunk') {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < 3; i++) {
          const baseX = this.w * (0.62 + i * 0.12);
          const sway = Math.sin(elapsed * (0.28 + i * 0.11) + i * 2.1) * 0.18;
          const topX = baseX + Math.sin(sway) * this.w * 0.25;
          const beamW = this.w * (0.045 + i * 0.015);
          const grad = ctx.createLinearGradient(baseX, this.h * 0.65, topX, 0);
          const col = i === 1 ? '56, 232, 255' : '255, 198, 118';
          const alpha = (0.09 + atmo.nightGlow * 0.09) * (0.75 + 0.25 * Math.sin(elapsed * 0.7 + i));
          grad.addColorStop(0, `rgba(${col}, 0)`);
          grad.addColorStop(0.35, `rgba(${col}, ${alpha.toFixed(3)})`);
          grad.addColorStop(1, `rgba(${col}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(baseX - beamW * 0.35, this.h * 0.66);
          ctx.lineTo(baseX + beamW * 0.35, this.h * 0.66);
          ctx.lineTo(topX + beamW * 1.4, 0);
          ctx.lineTo(topX - beamW * 1.4, 0);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else if (atmo.sunBeamA > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < 3; i++) {
          const offset = (i - 1) * this.w * 0.14;
          const pulse = 0.78 + 0.22 * Math.sin(elapsed * 0.35 + i * 1.9);
          const bx = sx + offset;
          const grad = ctx.createLinearGradient(bx, 0, bx - this.w * 0.24, this.h * 0.85);
          const a = atmo.sunBeamA * 0.24 * pulse;
          grad.addColorStop(0, `rgba(255, 226, 174, ${a.toFixed(3)})`);
          grad.addColorStop(0.65, `rgba(255, 212, 152, ${(a * 0.25).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(255, 212, 152, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(bx - this.w * 0.04, 0);
          ctx.lineTo(bx + this.w * 0.06, 0);
          ctx.lineTo(bx - this.w * 0.14, this.h * 0.88);
          ctx.lineTo(bx - this.w * 0.30, this.h * 0.88);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 4. Twinkling night stars in upper sky
      if (atmo.starA > 0.04) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < this.stars.length; i++) {
          const s = this.stars[i];
          const tw = 0.45 + 0.55 * Math.sin(elapsed * s.speed + s.phase);
          const fadeY = 1 - smoothstep(0.18, 0.44, s.y);
          const a = atmo.starA * tw * fadeY * 0.85;
          if (a < 0.03) continue;
          ctx.fillStyle = `rgba(232, 242, 255, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x * this.w, s.y * this.h, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Drifting delicate atmospheric mist wisps (subtle living depth!)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const mistCol = world.id === 'wildwest' ? '255, 210, 155' : (world.id === 'cyberpunk' ? '120, 215, 240' : '228, 238, 252');
      for (let i = 0; i < 3; i++) {
        const mx = ((elapsed * (0.008 + i * 0.004) + i * 0.37) % 1.5 - 0.25) * this.w;
        const my = this.h * (0.32 + i * 0.17);
        const rw = this.w * (0.28 + i * 0.08);
        const rh = this.h * 0.075;
        const grad = ctx.createRadialGradient(mx, my, 0, mx, my, rw);
        const ma = world.id === 'wildwest' ? 0.055 : 0.065;
        grad.addColorStop(0, `rgba(${mistCol}, ${ma})`);
        grad.addColorStop(1, `rgba(${mistCol}, 0)`);
        ctx.fillStyle = grad;
        ctx.save();
        ctx.translate(mx, my);
        ctx.scale(1, rh / rw);
        ctx.beginPath();
        ctx.arc(0, 0, rw, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      return atmo;
    }

    _drawParticles(ctx, world, dt, elapsed, atmo) {
      const kind = world.particleKind;
      ctx.save();

      if (kind === 'cyberpunk') {
        // Slanted soft neon rain streaks
        ctx.lineCap = 'round';
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          p.y += (0.26 + p.vy * 4.5) * dt;
          p.x -= 0.055 * dt;
          if (p.y > 1.05) { p.y = -0.05; p.x = Math.random() * 1.15; }
          if (p.x < -0.05) p.x += 1.1;

          const x = p.x * this.w;
          const y = p.y * this.h;
          const len = 10 + p.size * 3.8;
          const cyan = i % 3 !== 0;
          ctx.strokeStyle = cyan
            ? `rgba(125, 232, 255, ${(p.alpha * 0.34).toFixed(3)})`
            : `rgba(255, 200, 130, ${(p.alpha * 0.26).toFixed(3)})`;
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - len * 0.22, y + len);
          ctx.stroke();
        }

        // Distant flying Blade Runner spinner light streaks
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < this.flyers.length; i++) {
          const f = this.flyers[i];
          f.x += f.vx * dt;
          if (f.x > 1.12) f.x = -0.12;
          if (f.x < -0.12) f.x = 1.12;
          const x = f.x * this.w;
          const y = f.y * this.h + Math.sin(elapsed * 0.8 + i) * 3;
          const dir = f.vx > 0 ? 1 : -1;
          const grad = ctx.createLinearGradient(x, y, x - dir * f.len, y);
          const col = f.warm ? '255, 194, 110' : '82, 234, 255';
          grad.addColorStop(0, `rgba(${col}, 0.72)`);
          grad.addColorStop(1, `rgba(${col}, 0)`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - dir * f.len, y);
          ctx.stroke();
        }
      } else if (kind === 'kyoto') {
        // Painted tumbling pink cherry blossom petals + warm fireflies at dusk
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          const isFirefly = i >= 85;
          if (isFirefly) {
            p.x += Math.sin(elapsed * 0.6 + p.phase) * 0.008 * dt;
            p.y += Math.cos(elapsed * 0.5 + p.phase) * 0.006 * dt;
            if (p.x < 0) p.x = 1; if (p.x > 1) p.x = 0;
            if (p.y < 0.3) p.y = 0.95; if (p.y > 1) p.y = 0.35;
            const pulse = 0.35 + 0.65 * Math.sin(elapsed * 2.1 + p.phase);
            const a = (0.28 + atmo.nightGlow * 0.65) * pulse;
            const x = p.x * this.w, y = p.y * this.h;
            const g = ctx.createRadialGradient(x, y, 0, x, y, p.size * 3.2);
            g.addColorStop(0, `rgba(255, 225, 152, ${a.toFixed(3)})`);
            g.addColorStop(1, 'rgba(255, 210, 120, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, p.size * 3.2, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          p.y += (0.022 + p.vy * 0.75) * dt;
          p.x += (0.016 + Math.sin(elapsed * 0.9 + p.phase) * 0.015) * dt;
          p.rot += p.vrot * dt;
          if (p.y > 1.05) { p.y = -0.04; p.x = Math.random(); }
          if (p.x > 1.05) p.x = -0.04;

          ctx.save();
          ctx.translate(p.x * this.w, p.y * this.h);
          ctx.rotate(p.rot);
          const flutter = 0.45 + 0.55 * Math.abs(Math.sin(elapsed * 2.2 + p.phase));
          ctx.scale(1, flutter);
          ctx.fillStyle = i % 2 === 0
            ? `rgba(255, 198, 220, ${(p.alpha * 0.82).toFixed(3)})`
            : `rgba(255, 224, 236, ${(p.alpha * 0.72).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.45, p.size * 0.78, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (kind === 'wildwest') {
        // Golden sunlit canyon dust motes & warm twilight embers
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          p.x += (0.014 + Math.sin(elapsed * 0.4 + p.phase) * 0.008) * dt;
          p.y -= (0.006 + p.vy * 0.25) * dt;
          if (p.x > 1.04) p.x = -0.04;
          if (p.y < -0.04) { p.y = 1.04; p.x = Math.random(); }

          const x = p.x * this.w;
          const y = p.y * this.h;
          const shimmer = 0.4 + 0.6 * Math.sin(elapsed * 1.8 + p.phase);
          const rad = p.size * 1.7;
          const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
          g.addColorStop(0, `rgba(255, 222, 152, ${(p.alpha * shimmer * 0.65).toFixed(3)})`);
          g.addColorStop(1, 'rgba(255, 188, 96, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Alpine: delicate soft snow / sunlit pollen motes
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          p.y += (0.015 + p.vy * 0.55) * dt;
          p.x += (0.006 + Math.sin(elapsed * 0.7 + p.phase) * 0.010) * dt;
          if (p.y > 1.04) { p.y = -0.04; p.x = Math.random(); }
          if (p.x > 1.04) p.x = -0.04;

          const x = p.x * this.w;
          const y = p.y * this.h;
          const r = p.size * 1.15;
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, `rgba(244, 249, 255, ${(p.alpha * 0.68).toFixed(3)})`);
          g.addColorStop(1, 'rgba(244, 249, 255, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    // Draw Wild West vintage 2D steam locomotive right on top of the rails!
    _drawLocomotive(ctx, x, y, angle, isMoving, dt, elapsed) {
      // Spawn soft animated steam puffs rising from chimney
      this.steamTimer += dt;
      const interval = isMoving ? 0.14 : 0.36;
      if (this.steamTimer >= interval) {
        this.steamTimer = 0;
        const chimneyDist = 11;
        const cx = x + Math.cos(angle) * chimneyDist;
        const cy = y + Math.sin(angle) * chimneyDist - 7;
        this.steamPuffs.push({
          x: cx,
          y: cy,
          vx: 8 + Math.random() * 10 - Math.cos(angle) * (isMoving ? 14 : 3),
          vy: -(16 + Math.random() * 14),
          r: 4.5 + Math.random() * 2.5,
          life: 0,
          maxLife: 1.6 + Math.random() * 0.9
        });
        if (this.steamPuffs.length > 36) this.steamPuffs.shift();
      }

      // Draw & update rising steam clouds
      ctx.save();
      for (let i = this.steamPuffs.length - 1; i >= 0; i--) {
        const s = this.steamPuffs[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          this.steamPuffs.splice(i, 1);
          continue;
        }
        const f = s.life / s.maxLife;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.r += 11 * dt;
        const a = (1 - f) * (1 - f) * 0.56;
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
        g.addColorStop(0, `rgba(255, 248, 236, ${a.toFixed(3)})`);
        g.addColorStop(0.6, `rgba(246, 232, 212, ${(a * 0.55).toFixed(3)})`);
        g.addColorStop(1, 'rgba(246, 232, 212, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Draw locomotive aligned with rail tangent
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const bob = isMoving ? Math.sin(elapsed * 18) * 0.65 : 0;
      ctx.translate(0, bob - 3);

      // Warm headlamp cone projecting forward along the tracks
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const cone = ctx.createRadialGradient(16, -2, 1, 44, -2, 46);
      cone.addColorStop(0, 'rgba(255, 242, 196, 0.85)');
      cone.addColorStop(0.4, 'rgba(255, 198, 108, 0.32)');
      cone.addColorStop(1, 'rgba(255, 180, 80, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(15, -4);
      ctx.lineTo(64, -18);
      ctx.lineTo(64, 14);
      ctx.lineTo(15, 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Soft ground shadow under locomotive
      ctx.fillStyle = 'rgba(20, 10, 4, 0.52)';
      ctx.beginPath();
      ctx.ellipse(0, 5.5, 18, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tender / coal car behind cab
      ctx.fillStyle = '#3b2419';
      ctx.strokeStyle = '#d49a52';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-20, -4.5, 8.5, 7);
      ctx.strokeRect(-20, -4.5, 8.5, 7);

      // Cab (wooden-red frontier engineer cab)
      ctx.fillStyle = '#8b2e22';
      ctx.fillRect(-10.5, -8.5, 9.5, 11);
      ctx.strokeStyle = '#f2be6b';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(-10.5, -8.5, 9.5, 11);
      // Warm lit cab window
      ctx.fillStyle = '#ffe59c';
      ctx.fillRect(-8.5, -6.5, 5.5, 4);
      // Cab overhang roof
      ctx.fillStyle = '#251a17';
      ctx.fillRect(-12, -10, 12.5, 2.1);

      // Boiler body (cast iron dark slate + brass bands)
      ctx.fillStyle = '#23262e';
      ctx.fillRect(-1, -6.5, 15.5, 8.5);
      ctx.fillStyle = '#e8b35a';
      ctx.fillRect(3.5, -6.7, 1.4, 8.9);
      ctx.fillRect(9.2, -6.7, 1.4, 8.9);
      // Brass steam dome
      ctx.fillStyle = '#e9b75f';
      ctx.beginPath();
      ctx.arc(4.2, -7.2, 2.5, Math.PI, 0);
      ctx.fill();

      // Classic flared Wild West diamond smokestack
      ctx.fillStyle = '#1b1d24';
      ctx.beginPath();
      ctx.moveTo(10.2, -6.5);
      ctx.lineTo(13.0, -6.5);
      ctx.lineTo(14.0, -12.2);
      ctx.lineTo(9.2, -12.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e5a94c';
      ctx.fillRect(9.0, -12.8, 5.2, 1.3);

      // Red iron cowcatcher nose
      ctx.fillStyle = '#a83424';
      ctx.beginPath();
      ctx.moveTo(14.5, -1.5);
      ctx.lineTo(19.5, 3.2);
      ctx.lineTo(14.5, 3.2);
      ctx.closePath();
      ctx.fill();

      // Glowing golden headlamp
      ctx.fillStyle = '#fff5d4';
      ctx.beginPath();
      ctx.arc(15.2, -4.2, 2.0, 0, Math.PI * 2);
      ctx.fill();

      // Driving wheels (crimson + brass rim)
      [-16, -7, 1, 7, 12.5].forEach((wx, idx) => {
        const wr = idx === 1 || idx === 2 ? 3.2 : 2.3;
        ctx.fillStyle = '#7e2219';
        ctx.strokeStyle = '#f2c16b';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(wx, 3.2, wr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      ctx.restore();
    }

    _drawMapTrailAndLabels(ctx, world, imgRect, state, dt, elapsed) {
      if (!imgRect) return;
      const toScreen = (nx, ny) => ({
        x: imgRect.dx + nx * imgRect.dw,
        y: imgRect.dy + ny * imgRect.dh
      });

      const progress = clamp(state.routeProgress || 0, 0, 1);
      const spline = world.spline;
      const waypoints = getWaypointsForWorld(world.id, state.focusCount || 3);

      // Fade trail & labels out smoothly as Break Vista fades in
      const mapUiAlpha = 1 - smoothstep(0.05, 0.55, this.vistaBlend);
      if (mapUiAlpha <= 0.01) return;

      ctx.save();
      ctx.globalAlpha = mapUiAlpha;

      // 1. Subtle unvisited faint guide trace (very delicate so artwork shines)
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const totalSamples = 140;
      for (let i = 0; i <= totalSamples; i++) {
        const pt = spline.sampleAt(i / totalSamples);
        const s = toScreen(pt.x, pt.y);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      }
      if (world.id === 'wildwest') {
        ctx.strokeStyle = 'rgba(255, 226, 176, 0.14)';
        ctx.lineWidth = 2.0;
        ctx.setLineDash([4, 6]);
      } else {
        ctx.strokeStyle = 'rgba(240, 246, 255, 0.13)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 7]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 2. Glowing traversed trail
      if (progress > 0.002) {
        const steps = Math.max(8, Math.round(progress * 150));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * progress;
          const pt = spline.sampleAt(u);
          const s = toScreen(pt.x, pt.y);
          if (i === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        }

        // Outer soft luminous aura
        ctx.globalCompositeOperation = 'screen';
        ctx.strokeStyle = world.trailGlow;
        ctx.shadowColor = world.trailGlow;
        ctx.shadowBlur = 18;
        ctx.lineWidth = world.id === 'wildwest' ? 5.5 : 4.2;
        ctx.globalAlpha = mapUiAlpha * 0.58;
        ctx.stroke();

        // Crisp luminous core
        ctx.shadowBlur = 8;
        ctx.strokeStyle = world.trailCore;
        ctx.lineWidth = world.id === 'wildwest' ? 2.4 : 2.1;
        ctx.globalAlpha = mapUiAlpha * 0.94;
        ctx.stroke();
        ctx.restore();
      }

      // 3. Waypoint dots & crisp YouTube-style monospace labels
      if (state.showLabels) {
        ctx.save();
        for (let i = 0; i < waypoints.length; i++) {
          const wp = waypoints[i];
          const s = toScreen(wp.x, wp.y);
          const reached = progress >= wp.t - 0.006;

          // Tiny crisp marker pin
          ctx.beginPath();
          ctx.arc(s.x, s.y, reached ? 3.8 : 2.8, 0, Math.PI * 2);
          ctx.fillStyle = reached ? world.trailCore : 'rgba(235, 244, 255, 0.58)';
          if (reached) {
            ctx.shadowColor = world.trailGlow;
            ctx.shadowBlur = 10;
          } else {
            ctx.shadowBlur = 0;
          }
          ctx.fill();
          ctx.shadowBlur = 0;

          // Subtle leader tick line + crisp label
          const lx = clamp(s.x + wp.dx, 70, this.w - 70);
          const ly = clamp(s.y + wp.dy, 40, this.h - 46);
          ctx.strokeStyle = reached ? `rgba(${world.accentRgb}, 0.55)` : 'rgba(230, 240, 255, 0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(lx - (wp.align === 'right' ? 4 : -4), ly - 2);
          ctx.stroke();

          ctx.textAlign = wp.align === 'right' ? 'left' : 'right';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = 8;
          ctx.fillStyle = reached ? world.accent : 'rgba(242, 247, 255, 0.88)';
          ctx.fillText(wp.name, lx, ly);

          ctx.font = '400 10px "JetBrains Mono", monospace';
          ctx.fillStyle = reached ? 'rgba(255, 244, 224, 0.88)' : 'rgba(208, 224, 244, 0.68)';
          ctx.fillText(`${wp.metric} ${world.metricUnit}`, lx, ly + 13);
          ctx.shadowBlur = 0;
        }
        ctx.restore();
      }

      // 4. Current Position Marker (Locomotive for Wild West, Glowing Orb for Alpine/Kyoto/Cyberpunk)
      const head = spline.sampleAt(progress);
      const hs = toScreen(head.x, head.y);

      if (world.markerKind === 'locomotive') {
        // Compute screen-space angle accurately with aspect scaling
        const ahead = spline.sampleAt(clamp(progress + 0.008, 0, 1));
        const behind = spline.sampleAt(clamp(progress - 0.008, 0, 1));
        const sa = toScreen(ahead.x, ahead.y);
        const sb = toScreen(behind.x, behind.y);
        const screenAngle = Math.atan2(sa.y - sb.y, sa.x - sb.x);
        this._drawLocomotive(ctx, hs.x, hs.y, screenAngle, state.isRunning && !state.isBreak, dt, elapsed);
      } else {
        const pulse = 1 + 0.16 * Math.sin(elapsed * 3.4);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const rad = 24 * pulse;
        const grad = ctx.createRadialGradient(hs.x, hs.y, 0, hs.x, hs.y, rad);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        grad.addColorStop(0.24, world.trailCore);
        grad.addColorStop(0.52, `rgba(${world.accentRgb}, 0.56)`);
        grad.addColorStop(1, `rgba(${world.accentRgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hs.x, hs.y, rad, 0, Math.PI * 2);
        ctx.fill();

        // Crisp bright center pinpoint
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(hs.x, hs.y, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    render(state, dt, elapsed) {
      const ctx = this.ctx;
      const world = this.getWorld();

      // Smoothly blend between Main Map (0) and Break Vista Gallery (1)
      const targetVista = state.vistaActive ? 1 : 0;
      const blendRate = targetVista > this.vistaBlend ? 0.48 : 0.62; // ~2.1s smooth transition
      if (this.vistaBlend < targetVista) {
        this.vistaBlend = Math.min(targetVista, this.vistaBlend + dt * blendRate);
      } else if (this.vistaBlend > targetVista) {
        this.vistaBlend = Math.max(targetVista, this.vistaBlend - dt * blendRate);
      }

      // Advance cinematic camera angle within the current stop's vista (never spoils other stops!)
      if (this.vistaBlend > 0.05) {
        this.vistaSlideElapsed += dt;
        if (this.vistaCrossfade < 1) {
          this.vistaCrossfade = Math.min(1, this.vistaCrossfade + dt / this.vistaCrossfadeDur);
        }
        if (this.vistaSlideElapsed >= this.vistaSlideDuration) {
          this.nextCameraShot();
        }
      }

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Base background
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, this.w, this.h);

      // Subtle breathing + parallax on main map
      const px = state.parallax ? (state.mouseX || 0) * -0.011 : 0;
      const py = state.parallax ? (state.mouseY || 0) * -0.008 : 0;
      const breathe = 1.025 + Math.sin(elapsed * 0.16) * 0.006;

      let imgRect = null;
      // 1. Main 2D Illustrated Map
      if (this.vistaBlend < 0.995) {
        const mapImg = this._loadImage(world.mapSrc);
        const mapZoom = breathe + this.vistaBlend * 0.06;
        imgRect = this._drawCoverImage(ctx, mapImg, mapZoom, px, py, 1);
      }

      // 2. Trail, Waypoints & Locomotive/Orb on top of main map
      if (imgRect && this.vistaBlend < 0.95) {
        this._drawMapTrailAndLabels(ctx, world, imgRect, state, dt, elapsed);
      }

      // 3. Living Break Vista Slideshow (locked 1-to-1 to reached stop, cycling 3 camera angles!)
      if (this.vistaBlend > 0.004) {
        const easedVista = smoothstep(0, 1, this.vistaBlend);
        const currVista = world.vistas[this.vistaIndex] || world.vistas[0];
        const prevVista = world.vistas[this.prevVistaIndex] || currVista;
        if (this.vistaCrossfade < 1 && (this.prevVistaIndex !== this.vistaIndex || this.prevCameraShotIndex !== this.cameraShotIndex)) {
          const cf = smoothstep(0, 1, this.vistaCrossfade);
          this._drawVistaSlide(ctx, prevVista, this.prevCameraShotIndex, this.vistaSlideDuration, easedVista * (1 - cf));
          this._drawVistaSlide(ctx, currVista, this.cameraShotIndex, this.vistaSlideElapsed, easedVista * cf);
        } else {
          this._drawVistaSlide(ctx, currVista, this.cameraShotIndex, this.vistaSlideElapsed, easedVista);
        }
      }

      // 4. Smooth Continuous Day/Night Atmospheric Lighting + Sunbeams + Stars + Mist
      const atmo = this._drawAtmosphere(ctx, world, state.hour, state.dayNightEnabled, elapsed);

      // 5. Living Theme Particles (snow, sakura petals, cyberpunk rain/spinners, wild west golden dust)
      if (state.showParticles) {
        this._drawParticles(ctx, world, dt, elapsed, atmo);
      }

      ctx.restore();
    }
  }

  window.Journey2DEngine = Journey2DEngine;
  window.JOURNEY_WORLDS = WORLDS;
})();
