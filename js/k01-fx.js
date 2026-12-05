/* ============================================================
   K-01 背面 · EPSILON 式粒子数据网格 (k01-fx)
   ------------------------------------------------------------
   · 背面（悬停揭示的那一面）呈现为 K-05 EPSILON 那种数据网格：
     紫蓝配色 + 规则网格节点 + 动态连线 overlayMesh。
   · 减小互动影响：鼠标斥力半径/力度、抖动都明显调低，粒子更稳。
   · lazy 初始化：背面默认隐藏，首次揭示时才 build + start，
     揭示动画（粒子汇聚成网格）与背面淡入同步。
   · 全自包含，window.K01BackFx(card) -> { play, reset, resize }。
   ============================================================ */
(function (global) {
  'use strict';

  // 与 K-05 一致的紫蓝配色
  var TONES = [[122,168,255],[162,142,255],[204,192,255],[88,120,220],[225,205,255],[255,255,255]];
  var GLOW = [150,170,255];
  // 互动影响调低：mouseR 96→52、mouseF 3.8→1.1、jitter 0.010→0.004
  var CFG = {
    spring: 0.05, damp: 0.86, jitter: 0.004,
    mouseR: 52, mouseF: 1.1, mouseIdle: 700,
    spin: 0.00014, morphEase: 0.05, stagger: 0.18,
    minDist: 8, sizeMin: 3.4, sizeMax: 4.8,
    maxPts: 260, maxPtsSm: 190
  };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  var spriteCache = {};
  function sprite(rgb) {
    var key = rgb[0] + ',' + rgb[1] + ',' + rgb[2];
    if (spriteCache[key]) return spriteCache[key];
    var c = document.createElement('canvas'), s = 40;
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s/2, s/2, 0, s/2, s/2, s/2);
    grd.addColorStop(0, 'rgba(' + key + ',1)');
    grd.addColorStop(0.18, 'rgba(' + key + ',.9)');
    grd.addColorStop(0.46, 'rgba(' + key + ',.28)');
    grd.addColorStop(1, 'rgba(' + key + ',0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    spriteCache[key] = c;
    return c;
  }

  function noop() { return { play: function(){}, reset: function(){}, resize: function(){} }; }

  // 最小间距穿线取样（粒子互不重叠）
  function picker(md) {
    var out = [], md2 = md * md;
    return {
      add: function (x, y, glow) {
        for (var i = 0; i < out.length; i++) {
          var dx = out[i].x - x, dy = out[i].y - y;
          if (dx * dx + dy * dy < md2) return false;
        }
        out.push({ x: x, y: y, glow: !!glow });
        return true;
      },
      list: out
    };
  }
  function toPolar(out, n, cx, cy) {
    var res = [];
    for (var q = 0; q < n; q++) {
      var p = out[q % out.length];
      res.push({
        ang: Math.atan2(p.y - cy, p.x - cx),
        rad: Math.hypot(p.x - cx, p.y - cy),
        glow: p.glow
      });
    }
    return res;
  }

  // EPSILON 数据网格形态：规则节点 + 卫星点
  function formMesh(n, cx, cy, R) {
    var p = picker(CFG.minDist), cols = 7, rows = 5;
    var spanX = R * 1.8, spanY = R * 1.4;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var x = cx - spanX/2 + spanX * c / (cols - 1) + rnd(-3, 3);
        var y = cy - spanY/2 + spanY * r / (rows - 1) + rnd(-3, 3);
        p.add(x, y, Math.random() < 0.18);
        for (var s = 0; s < 3; s++) {
          var sa = Math.random() * Math.PI * 2, sr = rnd(6, 10);
          p.add(x + sr * Math.cos(sa), y + sr * Math.sin(sa), false);
        }
      }
    }
    var tries = 0;
    while (p.list.length < n && tries < n * 60) {
      tries++;
      var rr = R * 0.86 * Math.sqrt(Math.random()), aa = Math.random() * Math.PI * 2;
      p.add(cx + rr * Math.cos(aa), cy + rr * Math.sin(aa), false);
    }
    return toPolar(p.list, n, cx, cy);
  }

  // 动态连线：近邻节点间连线，随 morph 渐显
  function overlayMesh(ctx, e) {
    var a = e.alpha; if (a < 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgb(' + GLOW.join(',') + ')';
    ctx.lineWidth = 1;
    var L = e.list, lim = Math.min(L.length, 96), th = e.W * 0.15, th2 = th * th;
    for (var i = 0; i < lim; i++) {
      for (var j = i + 1; j < lim; j++) {
        var dx = L[i].x - L[j].x, dy = L[i].y - L[j].y, d2 = dx * dx + dy * dy;
        if (d2 < th2 && d2 > 4) {
          ctx.globalAlpha = a * 0.3 * (1 - Math.sqrt(d2) / th);
          ctx.beginPath();
          ctx.moveTo(L[i].x, L[i].y); ctx.lineTo(L[j].x, L[j].y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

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

    var sprites = TONES.map(sprite);
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var W = 0, H = 0, cx = 0, cy = 0, list = [];
    var morph = 0, morphTarget = 0, formStart = 0;
    var running = false, raf = 0, stopTimer = 0, inited = false;
    var mouse = { x: -1e4, y: -1e4, at: -1e4, on: false };

    function onMove(e) {
      var r = card.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
      mouse.at = performance.now(); mouse.on = true;
    }
    function onLeave() { mouse.on = false; }
    card.addEventListener('pointermove', onMove, { passive: true });
    card.addEventListener('pointerleave', onLeave, { passive: true });

    function build(instant) {
      W = back.clientWidth; H = back.clientHeight;
      if (!W || !H) return;
      cx = W/2; cy = H/2;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var R = Math.min(W, H) * 0.4;
      var form = formMesh(W < 320 ? CFG.maxPtsSm : CFG.maxPts, cx, cy, R);
      list = form.map(function (t, i) {
        var fx = cx + Math.cos(t.ang) * t.rad, fy = cy + Math.sin(t.ang) * t.rad;
        var tone = t.glow ? 4 : (i % 4);
        var ix = instant ? fx : rnd(0, W), iy = instant ? fy : rnd(0, H);
        return {
          ang: t.ang, rad: t.rad, tone: tone, rgb: TONES[tone],
          initX: ix, initY: iy, x: ix, y: iy, px: ix, py: iy, vx: 0, vy: 0,
          delay: CFG.stagger * (i / form.length),
          size: rnd(CFG.sizeMin, CFG.sizeMax)
        };
      });
      formStart = performance.now();
    }

    // 粒子中心与画布边界的安全内边距，避免旋转/过冲/斥力把亮点推到边缘被裁断
    var EDGE_PAD = 12;
    function formPos(p, ts) {
      var a = p.ang + CFG.spin * (ts - formStart);
      return {
        x: clamp(cx + Math.cos(a) * p.rad, EDGE_PAD, W - EDGE_PAD),
        y: clamp(cy + Math.sin(a) * p.rad, EDGE_PAD, H - EDGE_PAD)
      };
    }

    function frame(ts) {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      morph += (morphTarget - morph) * CFG.morphEase;
      if (Math.abs(morph - morphTarget) < 0.001) morph = morphTarget;
      var eased = easeInOut(morph);

      // 紫蓝辉光背景
      if (morph > 0.02) {
        var pulse = 0.88 + 0.12 * Math.sin(ts / 480);
        var gR = Math.min(W, H) * 0.62;
        var gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, gR);
        gr.addColorStop(0, 'rgba(' + GLOW.join(',') + ',' + (0.15 * morph * pulse) + ')');
        gr.addColorStop(0.5, 'rgba(' + GLOW.join(',') + ',' + (0.06 * morph * pulse) + ')');
        gr.addColorStop(1, 'rgba(' + GLOW.join(',') + ',0)');
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      }

      // 弱化的鼠标斥力（减小互动影响）
      var f = 0;
      if (mouse.on) f = CFG.mouseF * clamp(1 - (ts - mouse.at) / CFG.mouseIdle, 0, 1);
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        p.px = p.x; p.py = p.y;
        var c = formPos(p, ts);
        var m = clamp((eased - p.delay) / (1 - p.delay), 0, 1);
        var tx = p.initX + (c.x - p.initX) * m;
        var ty = p.initY + (c.y - p.initY) * m;
        if (f > 0.02) {
          var dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < CFG.mouseR * CFG.mouseR && d2 > 0.01) {
            var d = Math.sqrt(d2), push = (1 - d / CFG.mouseR) * f;
            p.vx += dx / d * push; p.vy += dy / d * push;
          }
        }
        p.vx += (tx - p.x) * CFG.spring;
        p.vy += (ty - p.y) * CFG.spring;
        p.vx += Math.sin(ts / 900 + p.initX * 0.05) * CFG.jitter;
        p.vy += Math.cos(ts / 820 + p.initY * 0.05) * CFG.jitter;
        p.vx *= CFG.damp; p.vy *= CFG.damp;
        p.x += p.vx; p.y += p.vy;
        p.x = clamp(p.x, EDGE_PAD, W - EDGE_PAD);
        p.y = clamp(p.y, EDGE_PAD, H - EDGE_PAD);
      }

      // 动态连线（粒子之下）
      overlayMesh(ctx, { W: W, H: H, alpha: eased, list: list });

      // 粒子层：轻微拖尾 + 柔光点
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (var k = 0; k < list.length; k++) {
        var q = list[k];
        var ddx = q.x - q.px, ddy = q.y - q.py, sp2 = ddx * ddx + ddy * ddy;
        if (sp2 > 0.7) {
          ctx.globalAlpha = 0.7 * clamp(Math.sqrt(sp2) / 10, 0.1, 0.4);
          ctx.strokeStyle = 'rgb(' + q.rgb[0] + ',' + q.rgb[1] + ',' + q.rgb[2] + ')';
          ctx.lineWidth = q.size * 0.3;
          ctx.beginPath(); ctx.moveTo(q.px, q.py); ctx.lineTo(q.x, q.y); ctx.stroke();
        }
        ctx.globalAlpha = 0.85;
        ctx.drawImage(sprites[q.tone], q.x - q.size/2, q.y - q.size/2, q.size, q.size);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(frame);
    }

    function start() { if (!running) { running = true; raf = requestAnimationFrame(frame); } }
    function stop() { running = false; cancelAnimationFrame(raf); raf = 0; }

    return {
      play: function () {
        clearTimeout(stopTimer);
        if (!inited) { build(false); inited = true; }
        morphTarget = 1; start();
      },
      reset: function () {
        morphTarget = 0;
        clearTimeout(stopTimer);
        // 背面淡出后停帧省电；再次揭示会重新 start
        stopTimer = setTimeout(stop, 1200);
      },
      resize: function () {
        if (!inited) return;
        clearTimeout(stopTimer);
        build(true); morph = morphTarget; start();
      }
    };
  }

  global.K01BackFx = function (card) { return createFx(card); };
})(window);
