/* ============================================================
   K-04 背面 · 透视隧道环 · 两段先后 (k04-fx)
   ------------------------------------------------------------
   · 骨架与 K-01/K-02/K-03 一致：悬停揭示时背面 canvas 播放专属
     过程，文字层（z-index:1）浮在其上，不参与动画。
   · 第一段（0~1.4s）：橙红透视隧道由外向内逐层收束，末端中心
     略回亮。
   · 第二段（1.4~4.2s）：以轮廓线分出的 9 个环带为单位，由外向
     内一层一层阶跃转为纯灰（R=G=B），轮廓线颜色始终橙红不变。
   · 中心：低幅度持续明暗起伏贯穿全程；叠加灰 / 红交替、间隔
     不规则、先停帧 delay 后硬切色的卡顿，结束后跳档。
   · 全自包含，window.K04BackFx(card) -> { play, reset, resize }。
   ============================================================ */
(function (global) {
  'use strict';

  var T1 = 1400, T2 = 2800, DUR = T1 + T2, SPLIT = T1 / DUR, N = 9;
  var OUT = [255, 118, 86], GRAY = [128, 128, 128];
  var LIT = [214, 214, 214], DEEP = [46, 46, 46];
  var RED = [255, 72, 58], STGRAY = [190, 190, 190];

  // 不规则延迟卡顿：间隔不等；先停帧 delay 不换色，再硬切灰/红并滞留 hold，结束跳档
  var PATTERN = [
    { gap: 1180, delay: 85, hold: 155, tone: 1 },
    { gap:  620, delay: 60, hold:  95, tone: 0 },
    { gap:  940, delay: 95, hold: 195, tone: 1 },
    { gap:  510, delay: 55, hold: 125, tone: 0 },
    { gap: 1060, delay: 75, hold: 145, tone: 1 },
    { gap:  730, delay: 65, hold:  90, tone: 0 }
  ];
  var CYCLE = PATTERN.reduce(function (s, p) { return s + p.gap + p.delay + p.hold; }, 0);

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function mix3(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function gauss(x, mu, sd) { var d = (x - mu) / sd; return Math.exp(-0.5 * d * d); }

  function centerLum(t, phase) {
    var breath = Math.sin(phase * 2.35) * 0.075;
    var stage1 = gauss(t, SPLIT, 0.07) * 0.24;
    var stage2 = gauss(t, 1.0, 0.09) * 0.075;
    return breath + stage1 + stage2;
  }

  function stutter(ms) {
    var cyc = Math.floor(ms / CYCLE), m = ms - cyc * CYCLE, acc = 0;
    for (var i = 0; i < PATTERN.length; i++) {
      var p = PATTERN[i], gEnd = acc + p.gap, dEnd = gEnd + p.delay, hEnd = dEnd + p.hold;
      if (m >= acc && m < hEnd) {
        if (m < gEnd) return { stuck: false, frozen: ms / 1000, tone: -1 };
        var onset = (cyc * CYCLE + acc + gEnd) / 1000;
        return { stuck: true, frozen: onset, tone: (m < dEnd ? -1 : p.tone) };
      }
      acc = hEnd;
    }
    return { stuck: false, frozen: ms / 1000, tone: -1 };
  }

  function noop() { return { play: function(){}, reset: function(){}, resize: function(){} }; }

  function createFx(card) {
    var back = card && card.querySelector('.card__back--delta');
    if (!back) return null;
    if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return noop();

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

    function paint(ms) {
      if (!W || !H) return;
      var cx = W / 2, cy = H / 2, t = clamp(ms / DUR, 0, 1);
      var k1 = easeInOut(clamp(t / SPLIT, 0, 1));
      var k2 = easeInOut(clamp((t - SPLIT) / (1 - SPLIT), 0, 1));
      var st = stutter(ms);
      var tone = st.tone;
      var lum = centerLum(clamp(st.frozen * 1000 / DUR, 0, 1), st.frozen);
      ctx.clearRect(0, 0, W, H);

      var bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.72);
      bg.addColorStop(0, rgba(mix3(OUT, GRAY, k2), 0.10 + 0.08 * k2));
      bg.addColorStop(0.48, rgba(GRAY, 0.05 + 0.14 * k2));
      bg.addColorStop(1, rgba(OUT, 0.38 - 0.10 * k2));
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      var sizes = [];
      for (var i = 0; i < N; i++) sizes.push(Math.pow(0.82, i) * 1.06);

      // 1) 层 = 被两条相邻轮廓线夹出的环带，每带独立阶跃转纯灰（R=G=B）
      for (var i = 0; i < N; i++) {
        var p = i / (N - 1), lit = clamp((k1 - p * 0.78) / 0.22, 0, 1);
        if (lit <= 0) continue;
        var gray = clamp((k2 - p * 0.82) / 0.07, 0, 1);
        var face = mix3(OUT, GRAY, gray);
        var outer = sizes[i], inner = (i + 1 < N) ? sizes[i + 1] : 0;
        ctx.beginPath();
        ctx.rect(cx - W * outer / 2, cy - H * outer / 2, W * outer, H * outer);
        if (inner > 0) ctx.rect(cx - W * inner / 2, cy - H * inner / 2, W * inner, H * inner);
        ctx.fillStyle = rgba(face, 0.18 * lit);
        ctx.fill('evenodd');
      }

      // 2) 线：9 条轮廓与取景角标，颜色始终橙红不变
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < N; i++) {
        var p = i / (N - 1), lit = clamp((k1 - p * 0.78) / 0.22, 0, 1);
        if (lit <= 0) continue;
        var s = sizes[i], rw = W * s, rh = H * s, x = cx - rw / 2, y = cy - rh / 2;
        ctx.strokeStyle = rgba(OUT, 0.28 + 0.52 * lit);
        ctx.lineWidth = 1 + 1.4 * lit;
        ctx.strokeRect(x, y, rw, rh);

        var c = Math.min(rw, rh) * 0.12, x1 = cx + rw / 2, y1 = cy + rh / 2;
        ctx.beginPath();
        ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
        ctx.moveTo(x1 - c, y); ctx.lineTo(x1, y); ctx.lineTo(x1, y + c);
        ctx.moveTo(x, y1 - c); ctx.lineTo(x, y1); ctx.lineTo(x + c, y1);
        ctx.moveTo(x1 - c, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - c);
        ctx.strokeStyle = rgba(OUT, 0.7 * lit);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();

      // 3) 中心持续微弱明暗（纯灰阶）
      var r = Math.min(W, H) * 0.23;
      var cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      if (lum >= 0) {
        cg.addColorStop(0, rgba(LIT, 0.05 + 0.28 * lum));
        cg.addColorStop(0.55, rgba(LIT, 0.02 + 0.10 * lum));
        cg.addColorStop(1, rgba(LIT, 0));
      } else {
        cg.addColorStop(0, rgba(DEEP, 0.14 + 0.45 * (-lum)));
        cg.addColorStop(0.55, rgba(DEEP, 0.06 + 0.18 * (-lum)));
        cg.addColorStop(1, rgba(DEEP, 0));
      }
      ctx.fillStyle = cg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = rgba(lum >= 0 ? LIT : GRAY, 0.20 + 0.42 * Math.abs(lum));
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, 4.2 + 1.6 * lum, 0, Math.PI * 2); ctx.stroke();

      // 4) 中心灰/红不规则延迟卡顿：硬切小环 + 十字刻线
      if (tone === 0 || tone === 1) {
        var col = tone === 1 ? RED : STGRAY;
        var sr = Math.min(W, H) * 0.15;
        var sg = ctx.createRadialGradient(cx, cy, 0, cx, cy, sr);
        sg.addColorStop(0, rgba(col, tone === 1 ? 0.36 : 0.26));
        sg.addColorStop(0.6, rgba(col, tone === 1 ? 0.11 : 0.08));
        sg.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = rgba(col, tone === 1 ? 0.92 : 0.82);
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(cx, cy, 6.5, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 11, cy); ctx.lineTo(cx - 7, cy);
        ctx.moveTo(cx + 7, cy); ctx.lineTo(cx + 11, cy);
        ctx.moveTo(cx, cy - 11); ctx.lineTo(cx, cy - 7);
        ctx.moveTo(cx, cy + 7); ctx.lineTo(cx, cy + 11);
        ctx.stroke();
      }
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
        start();
      },
      reset: function () {
        clearTimeout(stopTimer);
        stop();
        // 背面淡出后清空画布并停帧省电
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

  global.K04BackFx = function (card) { return createFx(card); };
})(window);
