/* ============================================================
   K-02 背面 · 流星雨 (k02-fx)
   ------------------------------------------------------------
   · 骨架与 K-01 背面一致：canvas 挂 .card__back--fx，悬停揭示时
     lazy 初始化并播放，移开淡出后停帧；reduced-motion 走 noop。
   · 背景内容：多条流星沿固定斜向（左上→右下）持续错峰划过，
     冷白头部 + 青绿渐隐尾迹；亮度克制、密度适中，文字层始终在上。
   · 全自包含，window.K02BackFx(card) -> { play, reset, resize }。
   ============================================================ */
(function (global) {
  'use strict';

  var CFG = {
    count: 12, countSm: 8,        // 流星条数（宽卡 / 窄卡）
    cycleMin: 1500, cycleMax: 2900, // 各自循环周期，错峰
    lenMin: 0.9, lenMax: 1.6,     // 行程（相对卡片对角线的倍率）
    tailMin: 46, tailMax: 130,    // 尾迹像素长度
    headMin: 5.5, headMax: 10,    // 头部光点直径
    width: 2.2,                   // 尾迹线宽
    fadeIn: 0.10, fadeOut: 0.18,  // 单颗流星头尾淡入淡出（占周期比例）
    revealEase: 0.08,             // 整体显隐趋近速度
    stopAfter: 900                // reset 后停帧延时（配合背面 .5s 淡出）
  };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  var headSprite = null;
  function sprite() {
    if (headSprite) return headSprite;
    var c = document.createElement('canvas'), s = 40;
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(236,241,255,1)');
    grd.addColorStop(0.18, 'rgba(236,241,255,.9)');
    grd.addColorStop(0.46, 'rgba(162,230,255,.28)');
    grd.addColorStop(1, 'rgba(122,244,224,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    headSprite = c;
    return c;
  }

  function noop() { return { play: function () {}, reset: function () {}, resize: function () {} }; }

  function createFx(card) {
    var back = card && card.querySelector('.card__back--fx');
    if (!back) return null;
    var reduce = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduce) return noop();

    var canvas = document.createElement('canvas');
    canvas.className = 'card__back-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    back.insertBefore(canvas, back.firstChild);
    var ctx = canvas.getContext('2d');
    if (!ctx) return noop();

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var W = 0, H = 0, list = [], dirX = 0, dirY = 0;
    var reveal = 0, revealTarget = 0;
    var running = false, raf = 0, stopTimer = 0, inited = false, t0 = 0;

    function build() {
      W = back.clientWidth; H = back.clientHeight;
      if (!W || !H) return;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 固定斜向：左上 → 右下；每条平行轨迹的起点错开，形成"雨"而非一点爆发
      var dl = Math.hypot(W * 1.28, H * 1.04);
      dirX = W * 1.28 / dl; dirY = H * 1.04 / dl;
      var span = Math.hypot(W, H);
      var n = W < 320 ? CFG.countSm : CFG.count;
      list = [];
      for (var i = 0; i < n; i++) {
        list.push({
          x0: rnd(-W * 0.45, W * 0.72),
          y0: rnd(-H * 0.50, H * 0.35),
          travel: span * rnd(CFG.lenMin, CFG.lenMax),
          cycle: rnd(CFG.cycleMin, CFG.cycleMax),
          phase: (i + Math.random() * 0.5) / n,
          tail: rnd(CFG.tailMin, CFG.tailMax),
          head: rnd(CFG.headMin, CFG.headMax),
          warm: i % 5 === 0
        });
      }
    }

    // 单颗流星：头部柔光 + 渐隐尾迹，头尾淡入淡出，全程在 canvas 内（自动裁剪）
    function drawMeteor(m, t, alpha) {
      var fade = Math.min(1, t / CFG.fadeIn, (1 - t) / CFG.fadeOut);
      if (fade <= 0) return;
      var x = m.x0 + dirX * m.travel * t;
      var y = m.y0 + dirY * m.travel * t;
      var gx = x - dirX * m.tail, gy = y - dirY * m.tail;
      ctx.globalAlpha = alpha * fade;
      ctx.globalCompositeOperation = 'lighter';
      var grd = ctx.createLinearGradient(x, y, gx, gy);
      grd.addColorStop(0, 'rgba(236,241,255,.95)');
      grd.addColorStop(0.18, m.warm ? 'rgba(255,214,140,.5)' : 'rgba(122,244,224,.5)');
      grd.addColorStop(1, m.warm ? 'rgba(255,214,140,0)' : 'rgba(86,232,214,0)');
      ctx.strokeStyle = grd;
      ctx.lineWidth = CFG.width;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(gx, gy); ctx.stroke();
      ctx.drawImage(sprite(), x - m.head / 2, y - m.head / 2, m.head, m.head);
    }

    function frame(ts) {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      reveal += (revealTarget - reveal) * CFG.revealEase;
      if (Math.abs(reveal - revealTarget) < 0.002) reveal = revealTarget;
      if (reveal > 0.01) {
        for (var i = 0; i < list.length; i++) {
          var m = list[i];
          var t = ((ts - t0) / m.cycle + m.phase) % 1;
          drawMeteor(m, t, reveal);
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(frame);
    }

    function start() { if (!running) { running = true; t0 = performance.now(); raf = requestAnimationFrame(frame); } }
    function stop() { running = false; cancelAnimationFrame(raf); raf = 0; }

    return {
      play: function () {                       // 揭示：渐显流星雨
        clearTimeout(stopTimer);
        if (!inited) { build(); inited = true; }
        revealTarget = 1; start();
      },
      reset: function () {                      // 移开：渐隐后停帧省电
        revealTarget = 0;
        clearTimeout(stopTimer);
        stopTimer = setTimeout(stop, CFG.stopAfter);
      },
      resize: function () {
        if (!inited) return;
        clearTimeout(stopTimer);
        build(); start();
      }
    };
  }

  global.K02BackFx = createFx;
})(window);
