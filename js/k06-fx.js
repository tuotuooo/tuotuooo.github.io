/* ============================================================
   K-06 背面 · 初号机 / 驾驶员 卡顿闪烁交替 (k06-fx)
   ------------------------------------------------------------
   · 骨架与 K-04/K-05 一致：悬停揭示时背面 canvas 播放专属过程，
     文字层（z-index:1）浮在其上，不参与动画。
   · 真实初号机线稿（eva-head-a~e.png）与驾驶员线稿（eva-pilot-a.png）
     去背后统一为 K-06 金橙 token，不再手绘二创。
   · 揭示后前影在「初号机 ↔ 驾驶员」之间不规则闪烁交替，切换瞬间用
     离散低帧率 + 水平条带错位 + 暗帧丢帧做图片卡顿效果；后影保持
     初号机镜像柔焦虚影，并同步跳位。
   · reset 停帧省电，prefers-reduced-motion 下画静态一帧。
   · 全自包含，window.K06BackFx(card) -> { play, reset, resize }。
   ============================================================ */
(function (global) {
  'use strict';

  var REVEAL = 1050;
  var GOLD = [240, 178, 74];
  var LIGHT = [255, 205, 120];
  var DEEP = [198, 138, 50];
  var GLOW = [255, 200, 110];
  var V = '?v=20261226r';

  var ASSETS = [
    'assets/eva-head-a.png' + V,
    'assets/eva-head-b.png' + V,
    'assets/eva-head-c.png' + V,
    'assets/eva-head-d.png' + V,
    'assets/eva-head-e.png' + V,
    'assets/eva-pilot-a.png' + V
  ];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function easeOut(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function noop() { return { play: function(){}, reset: function(){}, resize: function(){} }; }

  var cache = null;
  function loadAssets(onReady) {
    if (cache) { if (onReady) onReady(); return; }
    cache = ASSETS.map(function (src) {
      var img = new Image();
      img.onload = onReady || null;
      img.src = src;
      return img;
    });
  }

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

    function ready(img) { return img && img.complete && img.naturalWidth > 0; }

    function metrics(img, fitW, fitH, zoom) {
      var r = Math.min(fitW / img.naturalWidth, fitH / img.naturalHeight) * (zoom || 1);
      return { dw: img.naturalWidth * r, dh: img.naturalHeight * r, r: r };
    }

    function drawAsset(img, cx, cy, fitW, fitH, alpha, blur, flipX, zoom) {
      if (!ready(img) || alpha <= 0.002) return;
      var m = metrics(img, fitW, fitH, zoom);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      if (blur > 0.3 && 'filter' in ctx) ctx.filter = 'blur(' + blur.toFixed(1) + 'px)';
      if (flipX) {
        ctx.translate(cx + m.dw / 2, cy - m.dh / 2);
        ctx.scale(-1, 1);
        ctx.drawImage(img, -m.dw / 2, -m.dh / 2, m.dw, m.dh);
      } else {
        ctx.drawImage(img, cx - m.dw / 2, cy - m.dh / 2, m.dw, m.dh);
      }
      ctx.restore();
    }

    // 切片卡顿渲染：把线稿分成若干水平带，每带错位/丢帧，形成图片卡顿
    function drawGlitch(img, cx, cy, fitW, fitH, alpha, zoom, seed, strength) {
      if (!ready(img) || alpha <= 0.002) return;
      var m = metrics(img, fitW, fitH, zoom);
      var dx = cx - m.dw / 2, dy = cy - m.dh / 2;
      var bands = 7 + Math.floor(hash(seed * 13.7) * 5);
      var sy = 0, sh = img.naturalHeight / bands;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      for (var j = 0; j < bands; j++) {
        var r = hash(seed * 31.3 + j * 7.1);
        if (r > 0.88) { sy += sh; continue; } // 丢帧条带
        var off = (hash(seed * 53.9 + j * 11.3) - 0.5) * strength * m.dw;
        ctx.globalAlpha = clamp(alpha * (r < 0.16 ? 0.45 : 1), 0, 1);
        ctx.drawImage(img, 0, sy, img.naturalWidth, sh,
          dx + off, dy + sy * m.r, m.dw, sh * m.r);
        sy += sh;
      }
      ctx.restore();
    }

    // 驾驶员半身比例与初号机不同：单独约束双肩完整入画，左缘不侵入文字区
    function poseFor(isPilot, cx, cy) {
      if (!isPilot) return { x: cx, y: cy, fw: W * 0.74, fh: H * 0.74, zoom: 1.10 };
      var img = cache && cache[5];
      var fw = W * 0.52, fh = H * 0.64, zoom = 1.08;
      if (!ready(img)) return { x: cx, y: cy, fw: fw, fh: fh, zoom: zoom };
      var m = metrics(img, fw, fh, zoom);
      var lo = W * 0.42 + m.dw * 0.5, hi = W * 0.98 - m.dw * 0.5;
      return {
        x: lo <= hi ? clamp(cx, lo, hi) : (lo + hi) * 0.5,
        y: cy + H * 0.02,
        fw: fw, fh: fh, zoom: zoom
      };
    }

    // 不规则闪烁时间表：稳定段 hold 与卡顿切换段 glitch 交替
    // 返回 { state: 0 初号机 / 1 驾驶员, glitch: 0..1, step: 离散帧号, seed: 本轮种子 }
    function timeline(sec) {
      var t = 1.35;
      var state = 0, i = 0;
      while (i < 200) {
        var hold = 1.20 + hash(i * 3.7 + 1) * 1.45;
        var glitch = 0.22 + hash(i * 5.3 + 9) * 0.20;
        if (sec < t + hold) {
          return { state: state, glitch: 0, step: -1, seed: i * 101 + 3 };
        }
        if (sec < t + hold + glitch) {
          var local = sec - (t + hold);
          return {
            state: state,
            glitch: local / glitch,
            step: Math.floor(local / 0.052), // 约 19fps 离散跳帧
            seed: i * 101 + 3
          };
        }
        t += hold + glitch;
        state = 1 - state;
        i++;
      }
      return { state: 0, glitch: 0, step: -1, seed: 1 };
    }

    function paint(ms) {
      if (!W || !H) return;
      var sec = ms / 1000;
      var openRear = easeOut(ms / (REVEAL * 0.62));
      var openFront = easeOut((ms - REVEAL * 0.22) / (REVEAL * 0.78));
      var breath = Math.sin(sec * 0.95) * 0.5 + 0.5;
      var sway = Math.sin(sec * 0.62) * 0.014;
      var unit = Math.min(W, H);

      ctx.clearRect(0, 0, W, H);

      // 深底 + 中心暖雾，压住文字对比
      var bg = ctx.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, Math.max(W, H) * 0.75);
      bg.addColorStop(0, rgba(GLOW, 0.10 * openRear));
      bg.addColorStop(0.55, rgba(DEEP, 0.05 * openRear));
      bg.addColorStop(1, 'rgba(8,10,14,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      if (!cache) loadAssets(function () {
        if (canvas.style.opacity !== '0') paint(performance.now() - t0);
      });

      var tl = reduce ? { state: 0, glitch: 0, step: -1, seed: 1 } : timeline(sec);
      var g = tl.glitch;
      var step = tl.step;
      var seed = tl.seed + Math.max(0, step) * 17.3;
      var jitterX = g > 0 ? (hash(seed * 2.1) - 0.5) * unit * 0.020 : 0;
      var jitterY = g > 0 ? (hash(seed * 4.7) - 0.5) * unit * 0.014 : 0;

      // 后影：偏右后、更小更淡更柔，镜像 + 柔焦，先显现（初号机 d / e 交替）
      var rearX = (0.90 + sway * 0.7 + jitterX * 0.6) * W;
      var rearY = (0.42 + Math.cos(sec * 0.52) * 0.008 + jitterY * 0.6) * H;
      var rearIdx = (Math.floor(sec / 6.2) % 2 === 0) ? 3 : 4;
      var rearA = 0.42 * openRear * (g > 0 && hash(seed * 7.3) < 0.25 ? 0.35 : 1);
      drawAsset(cache && cache[rearIdx], rearX - unit * 0.014, rearY - unit * 0.008,
        W * 0.54, H * 0.54, rearA, unit * 0.012, true, 1.02);
      drawAsset(cache && cache[rearIdx], rearX, rearY,
        W * 0.54, H * 0.54, rearA * 0.42, unit * 0.026, true, 1.02);

      // 前影：初号机(a) ↔ 驾驶员(pilot) 闪烁交替
      var frontX = (0.73 + sway) * W + jitterX;
      var frontY = (0.52 - Math.sin(sec * 0.72) * 0.007) * H + jitterY;
      var pulse = 0.90 + 0.10 * breath;
      var baseA = 0.90 * openFront * pulse;

      if (g <= 0) {
        var isPilot = tl.state === 1;
        var cur = cache && cache[isPilot ? 5 : 0];
        var ca = baseA * (isPilot ? 1 : 1.14);
        var p = poseFor(isPilot, frontX, frontY);
        drawAsset(cur, p.x - unit * 0.020, p.y + unit * 0.006,
          p.fw, p.fh, ca * 0.16, unit * 0.018, false, p.zoom);
        drawAsset(cur, p.x - unit * 0.010, p.y + unit * 0.003,
          p.fw, p.fh, ca * 0.28, unit * 0.010, false, p.zoom);
        if (!isPilot) {
          drawAsset(cur, p.x, p.y, p.fw, p.fh, ca * 0.30, unit * 0.006, false, p.zoom);
        }
        drawAsset(cur, p.x, p.y, p.fw, p.fh, ca, 0, false, p.zoom);
      } else {
        // 卡顿切换：低帧率离散跳帧 + 暗帧 + 切片错位 + 新旧图闪回
        var dark = hash(seed * 9.1) < 0.20;
        var showNew = g > 0.62 ? hash(seed * 3.3) < 0.82 : hash(seed * 3.3) < 0.42;
        var shown = tl.state === 0 ? (showNew ? 5 : 0) : (showNew ? 0 : 5);
        var img = cache && cache[shown];
        var strength = 0.06 + hash(seed * 6.7) * 0.12;
        var a = baseA * (shown === 0 ? 1.14 : 1) * (dark ? 0.14 : 0.95);
        var pp = poseFor(shown === 5, frontX, frontY);
        drawGlitch(img, pp.x, pp.y, pp.fw, pp.fh, a, pp.zoom, seed, strength);
        // 偶发一帧反向切片残影，加强卡顿撕裂感
        if (hash(seed * 11.9) > 0.62) {
          var ghostShown = tl.state === 0 ? 5 : 0;
          var ghost = cache && cache[ghostShown];
          var gp = poseFor(ghostShown === 5, frontX - unit * 0.012, frontY + unit * 0.004);
          drawGlitch(ghost, gp.x, gp.y, gp.fw, gp.fh,
            baseA * 0.24, gp.zoom, seed + 5.7, strength * 0.7);
        }
        // 卡顿亮扫描条
        var gy = (0.14 + hash(seed * 17.1) * 0.68) * H;
        ctx.fillStyle = rgba(GLOW, 0.22 * openFront);
        ctx.fillRect(W * 0.54, gy, W * 0.42, 1.2 + hash(seed * 19.3) * 2.4);
      }

      // 机体水平扫描细线：只在右半区缓慢下移，低透明不抢文字
      for (var k = 0; k < 3; k++) {
        var sy = (0.12 + ((sec * 0.045 + k * 0.29) % 0.72)) * H;
        var edge = 0.06 + 0.04 * Math.sin(sec * 0.8 + k);
        ctx.strokeStyle = rgba(GLOW, 0.09 * openFront);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(W * 0.52, sy); ctx.lineTo(W * 0.96, sy);
        ctx.stroke();
        ctx.strokeStyle = rgba(LIGHT, 0.22 * openFront);
        ctx.beginPath();
        ctx.moveTo(W * (0.96 - edge), sy); ctx.lineTo(W * 0.96, sy);
        ctx.stroke();
      }

      // 左侧 + 底部柔暗衬底：文字区与线稿各占其位，不靠硬边
      var shade = ctx.createLinearGradient(0, 0, W * 0.62, 0);
      shade.addColorStop(0, 'rgba(10,12,16,0.66)');
      shade.addColorStop(0.55, 'rgba(10,12,16,0.28)');
      shade.addColorStop(1, 'rgba(10,12,16,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, W * 0.62, H);

      var foot = ctx.createLinearGradient(0, H * 0.62, 0, H);
      foot.addColorStop(0, 'rgba(10,12,16,0)');
      foot.addColorStop(1, 'rgba(10,12,16,0.46)');
      ctx.fillStyle = foot;
      ctx.fillRect(0, H * 0.62, W, H * 0.38);

      // 右侧柔暗收边：线稿自然融进卡边，不出现生硬裁切
      var rim = ctx.createLinearGradient(W * 0.82, 0, W, 0);
      rim.addColorStop(0, 'rgba(10,12,16,0)');
      rim.addColorStop(1, 'rgba(10,12,16,0.56)');
      ctx.fillStyle = rim;
      ctx.fillRect(W * 0.82, 0, W * 0.18, H);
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
        loadAssets(function () {
          if (canvas.style.opacity !== '0') paint(performance.now() - t0);
        });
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
