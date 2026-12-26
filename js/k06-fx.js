/* ============================================================
   K-06 背面 · 一前一后的人物虚影 (k06-fx)
   ------------------------------------------------------------
   · 骨架与 K-04/K-05 一致：悬停揭示时背面 canvas 播放专属过程，
     文字层（z-index:1）浮在其上，不参与动画。
   · 配色沿用 K-06 自身金橙识别色（card-fx.js SPECS['6']），
     不自创 token。轮廓走赛博朋克数字人：修长比例、切角头盔与
     目镜、棱角肩甲、分段外骨骼与胸甲切线，配水平扫描细线。
     后影偏右后、更小更淡更柔；前影居中偏右、更大更实，带两道
     延时残影；柔焦路径 + 下部渐隐，仍是一前一后站定的虚影。
   · 揭示时后影先显、前影后显（0~1.05s），之后持续轻微呼吸漂移；
     reset 停帧省电，prefers-reduced-motion 下画静态一帧。
   · 全自包含，window.K06BackFx(card) -> { play, reset, resize }。
   ============================================================ */
(function (global) {
  'use strict';

  var REVEAL = 1050;
  // K-06 原有金橙 token
  var GOLD = [240, 178, 74];
  var LIGHT = [255, 205, 120];
  var DEEP = [198, 138, 50];
  var GLOW = [255, 200, 110];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function easeOut(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  function noop() { return { play: function(){}, reset: function(){}, resize: function(){} }; }

  function createFx(card) {
    var back = card && card.querySelector('.card__back--echo');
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

    // 赛博朋克数字人：切角头盔 + 目镜 + 棱角肩甲 + 分段外骨骼
    // detail 控制装甲切线强度（后影更虚，只保留主轮廓）
    function drawFigure(cx, cy, s, lean, col, alpha, blur, fadeBottom, detail) {
      if (alpha <= 0.002) return;
      var d = detail === undefined ? 1 : detail;
      var hx = cx + lean * 0.06 * s;
      function X(v) { return cx + v * s; }
      function Y(v) { return cy + v * s; }
      function HX(v) { return hx + v * s; }
      function poly(pts) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
      }

      ctx.save();
      ctx.shadowColor = rgba(col, Math.min(alpha * 0.9, 0.6));
      ctx.shadowBlur = blur;

      var grad = ctx.createLinearGradient(cx, Y(-1.60), cx, Y(1.38));
      grad.addColorStop(0, rgba(col, alpha * 0.52));
      grad.addColorStop(0.36, rgba(col, alpha * 0.88));
      grad.addColorStop(0.70, rgba(col, alpha * 0.44));
      grad.addColorStop(1, rgba(col, fadeBottom ? 0 : alpha * 0.12));
      ctx.fillStyle = grad;

      // 切角头盔（非圆形）+ 顶脊
      poly([
        [HX(-0.08), Y(-1.50)], [HX(0.08), Y(-1.50)],
        [HX(0.18), Y(-1.37)], [HX(0.16), Y(-1.16)],
        [HX(0.08), Y(-1.04)], [HX(-0.08), Y(-1.04)],
        [HX(-0.16), Y(-1.16)], [HX(-0.18), Y(-1.37)]
      ]);
      ctx.fill();
      if (d > 0.15) {
        ctx.beginPath();
        ctx.moveTo(HX(0.01), Y(-1.50)); ctx.lineTo(HX(0.01), Y(-1.62));
        ctx.strokeStyle = rgba(col, Math.min(alpha * 1.6, 0.42) * d);
        ctx.lineWidth = Math.max(0.8, s * 0.012);
        ctx.stroke();
      }

      // 颈 + 棱角肩甲 + 分段双臂 + 收腰 + 长腿（整条切角外轮廓）
      poly([
        [HX(-0.09), Y(-1.02)], [HX(0.09), Y(-1.02)],
        [X(0.30), Y(-0.98)], [X(0.56), Y(-0.92)], [X(0.68), Y(-0.74)],
        [X(0.60), Y(-0.66)], [X(0.66), Y(-0.30)], [X(0.60), Y(0.02)],
        [X(0.64), Y(0.06)], [X(0.54), Y(0.46)], [X(0.46), Y(0.44)],
        [X(0.48), Y(0.10)], [X(0.44), Y(-0.24)], [X(0.38), Y(-0.42)],
        [X(0.30), Y(-0.10)], [X(0.26), Y(0.18)], [X(0.28), Y(0.62)],
        [X(0.22), Y(0.74)], [X(0.24), Y(1.36)], [X(0.06), Y(1.36)],
        [X(0.02), Y(0.70)], [X(0.00), Y(0.42)], [X(-0.02), Y(0.70)],
        [X(-0.06), Y(1.36)], [X(-0.24), Y(1.36)], [X(-0.22), Y(0.74)],
        [X(-0.28), Y(0.62)], [X(-0.26), Y(0.18)], [X(-0.30), Y(-0.10)],
        [X(-0.38), Y(-0.42)], [X(-0.44), Y(-0.24)], [X(-0.48), Y(0.10)],
        [X(-0.46), Y(0.44)], [X(-0.54), Y(0.46)], [X(-0.64), Y(0.06)],
        [X(-0.60), Y(0.02)], [X(-0.66), Y(-0.30)], [X(-0.60), Y(-0.66)],
        [X(-0.68), Y(-0.74)], [X(-0.56), Y(-0.92)], [X(-0.30), Y(-0.98)]
      ]);
      ctx.fill();
      ctx.shadowBlur = 0;

      // 装甲切线：胸甲 V、腰封、肩甲切角、膝甲，低透明不硬
      if (d > 0.15) {
        ctx.strokeStyle = rgba(col, Math.min(alpha * 1.5, 0.42) * d);
        ctx.lineWidth = Math.max(0.8, s * 0.010);
        ctx.beginPath();
        ctx.moveTo(X(-0.30), Y(-0.72)); ctx.lineTo(X(0), Y(-0.46)); ctx.lineTo(X(0.30), Y(-0.72));
        ctx.moveTo(X(-0.26), Y(-0.28)); ctx.lineTo(X(0.26), Y(-0.28));
        ctx.moveTo(X(-0.28), Y(0.06));  ctx.lineTo(X(0.28), Y(0.06));
        ctx.moveTo(X(-0.62), Y(-0.78)); ctx.lineTo(X(-0.34), Y(-0.66));
        ctx.moveTo(X(0.62), Y(-0.78));  ctx.lineTo(X(0.34), Y(-0.66));
        ctx.moveTo(X(-0.26), Y(0.70));  ctx.lineTo(X(-0.06), Y(0.70));
        ctx.moveTo(X(0.06), Y(0.70));   ctx.lineTo(X(0.26), Y(0.70));
        ctx.stroke();

        // 目镜光带：数字人识别点
        var visor = Math.min(alpha * 2.4, 0.55) * d;
        ctx.fillStyle = rgba(col, visor);
        ctx.fillRect(HX(-0.14), Y(-1.31), 0.28 * s, Math.max(1.2, 0.042 * s));
        ctx.shadowColor = rgba(col, visor);
        ctx.shadowBlur = blur * 0.6;
        ctx.fillRect(HX(-0.14), Y(-1.31), 0.28 * s, Math.max(1.2, 0.042 * s));
      }
      ctx.restore();
    }

    function paint(ms) {
      if (!W || !H) return;
      var sec = ms / 1000;
      var openRear = easeOut(ms / (REVEAL * 0.62));
      var openFront = easeOut((ms - REVEAL * 0.22) / (REVEAL * 0.78));
      var breath = Math.sin(sec * 0.95) * 0.5 + 0.5;
      var sway = Math.sin(sec * 0.62) * 0.014;

      ctx.clearRect(0, 0, W, H);

      // 深底 + 中心暖雾，压住文字对比
      var bg = ctx.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, Math.max(W, H) * 0.75);
      bg.addColorStop(0, rgba(GLOW, 0.10 * openRear));
      bg.addColorStop(0.55, rgba(DEEP, 0.05 * openRear));
      bg.addColorStop(1, 'rgba(8,10,14,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      var unit = Math.min(W, H);

      // 后影：偏右后、更小、更淡、更柔，先显现
      var rearX = (0.72 + sway * 0.7) * W;
      var rearY = (0.56 + Math.cos(sec * 0.52) * 0.008) * H;
      var rearS = unit * 0.32;
      drawFigure(rearX, rearY, rearS, -0.5, DEEP, 0.17 * openRear, unit * 0.070, true, 0.25);
      if (openRear > 0.1) {
        drawFigure(rearX - unit * 0.018, rearY - unit * 0.010, rearS * 1.02, -0.4,
          GOLD, 0.07 * openRear, unit * 0.080, true, 0);
      }

      // 前影：居中偏右、更大更实，带两道延时残影；左侧留给背面文字
      var frontX = (0.47 + sway) * W;
      var frontY = (0.62 - Math.sin(sec * 0.72) * 0.007) * H;
      var frontS = unit * 0.40;
      var pulse = 0.90 + 0.10 * breath;
      drawFigure(frontX - unit * 0.026, frontY + unit * 0.006, frontS * 0.99, 0.6,
        GOLD, 0.065 * openFront, unit * 0.060, true, 0.15);
      drawFigure(frontX - unit * 0.012, frontY + unit * 0.003, frontS * 1.00, 0.6,
        LIGHT, 0.095 * openFront, unit * 0.048, true, 0.40);
      drawFigure(frontX, frontY, frontS, 0.6, LIGHT,
        0.22 * openFront * pulse, unit * 0.036, true, 1);

      // 数字人水平扫描细线：只在双影所在区域缓慢下移，低透明不抢文字
      for (var k = 0; k < 3; k++) {
        var sy = (0.16 + ((sec * 0.045 + k * 0.29) % 0.68)) * H;
        var edge = 0.06 + 0.04 * Math.sin(sec * 0.8 + k);
        ctx.strokeStyle = rgba(GLOW, 0.09 * openFront);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(W * 0.31, sy); ctx.lineTo(W * 0.86, sy);
        ctx.stroke();
        ctx.strokeStyle = rgba(LIGHT, 0.22 * openFront);
        ctx.beginPath();
        ctx.moveTo(W * (0.86 - edge), sy); ctx.lineTo(W * 0.86, sy);
        ctx.stroke();
      }

      // 底部柔暗带：让背面文字永远清楚，不靠硬边
      var foot = ctx.createLinearGradient(0, H * 0.62, 0, H);
      foot.addColorStop(0, 'rgba(10,12,16,0)');
      foot.addColorStop(1, 'rgba(10,12,16,0.44)');
      ctx.fillStyle = foot;
      ctx.fillRect(0, H * 0.62, W, H * 0.38);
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
        if (reduce) { paint(REVEAL); return; }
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

  global.K06BackFx = function (card) { return createFx(card); };
})(window);
