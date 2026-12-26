/* ============================================================
   K-05 背面 · 乱颜料糊面 / 持续蠕动 (k05-fx)
   ------------------------------------------------------------
   · 骨架与 K-04 一致：悬停揭示时背面 canvas 播放专属过程，
     文字层（z-index:1）浮在其上，不参与动画。
   · 配色沿用 K-05 自身蓝紫识别色（card-fx.js SPECS['5']），
     不自创 token。9 团不规则色块 + 3 道宽笔触互相叠压，
     糊满整张卡；轮廓控制点由低频相位持续驱动，像湿颜料
     缓慢蠕动，不闪烁、不位移、不做亮核。
   · 揭示时 0.9s 铺开，之后持续流动；reset 停帧省电。
   · 全自包含，window.K05BackFx(card) -> { play, reset, resize }。
   ============================================================ */
(function (global) {
  'use strict';

  var SPREAD = 900;
  var PALETTE = [
    [122, 168, 255],
    [162, 142, 255],
    [204, 192, 255],
    [88, 120, 220],
    [225, 205, 255],
    [150, 170, 255]
  ];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function easeOut(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  // 固定种子伪随机，保证每次揭示是同一张「乱涂」画面
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s += 0x6D2B79F5;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var rand = rng(20261226);
  var N_PTS = 18;
  var BLOBS = [];
  for (var i = 0; i < 9; i++) {
    var pts = [];
    for (var j = 0; j < N_PTS; j++) {
      pts.push({
        amp: 0.70 + rand() * 0.52,
        ph: rand() * Math.PI * 2,
        fr: 0.42 + rand() * 0.55
      });
    }
    BLOBS.push({
      x: 0.08 + rand() * 0.84,
      y: 0.06 + rand() * 0.88,
      rx: 0.22 + rand() * 0.24,
      ry: 0.20 + rand() * 0.24,
      col: PALETTE[i % PALETTE.length],
      alpha: 0.30 + rand() * 0.18,
      driftX: 0.018 + rand() * 0.026,
      driftY: 0.016 + rand() * 0.024,
      dxPh: rand() * Math.PI * 2,
      dyPh: rand() * Math.PI * 2,
      spd: 0.34 + rand() * 0.30,
      pts: pts
    });
  }

  // 3 道斜扫宽笔触，强化「乱涂」而非规整色块
  var STROKES = [
    { col: PALETTE[0], a: 0.20, w: 0.075, p: [[-0.10, 0.22], [0.42, 0.08], [0.72, 0.54], [1.12, 0.38]], ph: 0.4, spd: 0.38 },
    { col: PALETTE[1], a: 0.18, w: 0.060, p: [[-0.08, 0.82], [0.30, 0.62], [0.66, 0.88], [1.10, 0.66]], ph: 2.1, spd: 0.31 },
    { col: PALETTE[2], a: 0.14, w: 0.042, p: [[0.14, -0.08], [0.28, 0.38], [0.58, 0.46], [0.84, 1.08]], ph: 4.0, spd: 0.44 }
  ];

  function noop() { return { play: function(){}, reset: function(){}, resize: function(){} }; }

  function createFx(card) {
    var back = card && card.querySelector('.card__back--paint');
    if (!back) return null;
    var reduce = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var canvas = document.createElement('canvas');
    canvas.className = 'card__back-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    back.insertBefore(canvas, back.firstChild);
    var ctx = canvas.getContext('2d');
    if (!ctx) return noop();

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var W = 0, H = 0, t0 = 0, raf = 0, running = false, stopTimer = 0;

    function size() {
      W = back.clientWidth; H = back.clientHeight;
      if (!W || !H) return;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function blobPath(b, sec, scale) {
      var cx = (b.x + Math.sin(sec * b.spd + b.dxPh) * b.driftX) * W;
      var cy = (b.y + Math.cos(sec * b.spd * 0.87 + b.dyPh) * b.driftY) * H;
      var rx = b.rx * W * scale, ry = b.ry * H * scale;
      var pts = [];
      for (var j = 0; j < N_PTS; j++) {
        var p = b.pts[j];
        var ang = j / N_PTS * Math.PI * 2;
        var wob = p.amp + 0.16 * Math.sin(sec * p.fr + p.ph);
        pts.push([cx + Math.cos(ang) * rx * wob, cy + Math.sin(ang) * ry * wob]);
      }
      ctx.beginPath();
      var mx = (pts[N_PTS - 1][0] + pts[0][0]) / 2;
      var my = (pts[N_PTS - 1][1] + pts[0][1]) / 2;
      ctx.moveTo(mx, my);
      for (var k = 0; k < N_PTS; k++) {
        var cur = pts[k], nxt = pts[(k + 1) % N_PTS];
        ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + nxt[0]) / 2, (cur[1] + nxt[1]) / 2);
      }
      ctx.closePath();
    }

    function paint(ms) {
      if (!W || !H) return;
      var sec = ms / 1000;
      var open = easeOut(ms / SPREAD);
      var scale = 0.76 + 0.24 * open;
      ctx.clearRect(0, 0, W, H);

      // 底色压暗，让颜料退成背景层而非贴纸
      ctx.fillStyle = 'rgba(10,12,26,' + (0.24 + 0.18 * open) + ')';
      ctx.fillRect(0, 0, W, H);

      // 9 团颜料互相叠压，持续蠕动；柔焦边缘 + 降透明度，退作背景
      var soft = Math.min(W, H) * 0.038;
      for (var i = 0; i < BLOBS.length; i++) {
        var b = BLOBS[i];
        blobPath(b, sec, scale);
        ctx.shadowColor = rgba(b.col, b.alpha * 0.45 * open);
        ctx.shadowBlur = soft;
        ctx.fillStyle = rgba(b.col, b.alpha * 0.66 * open);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = rgba(b.col, b.alpha * 0.24 * open);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // 宽笔触随相位微微摆动，不做硬边
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var s = 0; s < STROKES.length; s++) {
        var st = STROKES[s], sy = Math.sin(sec * st.spd + st.ph) * H * 0.028;
        ctx.beginPath();
        ctx.moveTo(st.p[0][0] * W, st.p[0][1] * H + sy);
        ctx.bezierCurveTo(
          st.p[1][0] * W, st.p[1][1] * H - sy,
          st.p[2][0] * W, st.p[2][1] * H + sy,
          st.p[3][0] * W, st.p[3][1] * H - sy
        );
        ctx.strokeStyle = rgba(st.col, st.a * 0.72 * open);
        ctx.lineWidth = st.w * Math.min(W, H);
        ctx.stroke();
      }

      // 细小飞溅点，强化「乱涂」，同样跟随蠕动
      for (var d = 0; d < 18; d++) {
        var db = BLOBS[d % BLOBS.length];
        var dx = (db.x + 0.14 * Math.sin(sec * 0.42 + d * 1.7)) * W;
        var dy = (db.y + 0.12 * Math.cos(sec * 0.37 + d * 2.3)) * H;
        var r = (1.2 + (d % 4) * 0.8) * open;
        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fillStyle = rgba(db.col, 0.24 * open);
        ctx.fill();
      }

      // 柔暗衬底：文字区（左侧 + 底部）稳定落在背景上，不直接压亮颜料块
      var shade = ctx.createLinearGradient(0, 0, W * 0.78, H);
      shade.addColorStop(0, 'rgba(9,11,24,0.40)');
      shade.addColorStop(0.48, 'rgba(9,11,24,0.16)');
      shade.addColorStop(1, 'rgba(9,11,24,0.32)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, W, H);

      var foot = ctx.createLinearGradient(0, H * 0.58, 0, H);
      foot.addColorStop(0, 'rgba(9,11,24,0)');
      foot.addColorStop(1, 'rgba(9,11,24,0.42)');
      ctx.fillStyle = foot;
      ctx.fillRect(0, H * 0.58, W, H * 0.42);
    }

    function frame(ts) {
      if (!running) return;
      paint(ts - t0);
      raf = requestAnimationFrame(frame);
    }

    function start() { if (!running) { running = true; raf = requestAnimationFrame(frame); } }
    function stop() { running = false; cancelAnimationFrame(raf); raf = 0; }

    return {
      play: function () {
        clearTimeout(stopTimer);
        size();
        t0 = performance.now();
        canvas.style.opacity = '1';
        if (reduce) { paint(SPREAD); return; }
        start();
      },
      reset: function () {
        clearTimeout(stopTimer);
        stop();
        stopTimer = setTimeout(function () {
          ctx.clearRect(0, 0, W, H);
          canvas.style.opacity = '0';
        }, 520);
      },
      resize: function () {
        size();
        if (canvas.style.opacity !== '0') paint(performance.now() - t0);
      }
    };
  }

  global.K05BackFx = function (card) { return createFx(card); };
})(window);
