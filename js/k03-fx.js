/* ============================================================
   K-03 背面 · 隐形玻璃 · 点击裂纹显现 (k03-fx)
   ------------------------------------------------------------
   严格按用户提供的「隐形玻璃 · 裂纹显现」案例机制移植：
   · 揭示后覆一层几乎隐形的玻璃膜（淡渐变 + 斜向反光 + 窄高光 +
     几团极淡冷色光斑作折射素材），平时看不到裂纹。
   · 点击卡片任意位置 → 以点击点为冲击中心：
       1) SVG <path> 逐条描边生长（stroke-dasharray/dashoffset +
          transition + 错峰 delay），放射主线 + 分支 + 同心环；
       2) 折射层 .glass-refract 的 clip-path 从点击点扩到 200%，
          玻璃在点击处突然"显形"（backdrop-filter 折射放大）；
       3) 约 1.2s 后折射收回、裂纹整体 opacity 淡出，随后清空。
   · 可反复点击，每次冲击点/裂纹形态重新随机；不点不裂。
   · 层级：canvas(膜) < refract(折射) < svg(裂纹) 同为 z-index:0，
     按 DOM 顺序叠；文字层 z-index:1 始终在上，清晰可读。
   · 骨架与 K-01/K-02 一致；reduced-motion 走 noop。
   · window.K03BackFx(card) -> { play, reset, resize }。
   ============================================================ */
(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var CFG = {
    revealEase: 0.08,     // 玻璃膜显隐趋近速度
    stopAfter: 900,       // reset 后停帧延时（配合 .5s 淡出）
    holdMs: 1200,         // 点击后折射/裂纹保持（案例 1200ms）
    fadeMs: 600,          // 裂纹整体淡出（案例 600ms）
    clearMs: 700,         // 淡出后清空 svg（案例 700ms）
    frostEase: 0.11       // 擦清圆扩散趋近速度（每帧）
  };

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function noop() { return { play: function () {}, reset: function () {}, resize: function () {} }; }

  function createFx(card) {
    var back = card && card.querySelector('.card__back--fx');
    if (!back) return null;
    var reduce = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduce) return noop();

    // 可挖空遮罩层（HTML div）：承载半透明深蓝灰底 + backdrop-filter:blur(6px)，
    // 把下方正面糊成虚化暖光（对齐 K-02 的 blur 6px）；裂纹路径用 SVG <mask> 挖洞——
    // 洞内遮罩被挖空 → 无模糊 → 正面 100% 清晰；洞外有遮罩 → 正面虚化。
    // 用"周围虚、裂缝实"的对比反衬裂缝清晰。置于最底，文字层 z-index:1 在其上不受影响。
    var maskId = 'k03-veil-mask-' + Math.random().toString(36).slice(2, 8);
    var defsSvg = document.createElementNS(NS, 'svg');
    defsSvg.setAttribute('class', 'glass-veil-defs');
    defsSvg.setAttribute('aria-hidden', 'true');
    defsSvg.innerHTML =
      '<defs><mask id="' + maskId + '" maskUnits="userSpaceOnUse">' +
      '<rect class="v-base" fill="#fff"/>' +
      '<g class="v-cuts" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round"></g>' +
      '</mask></defs>';
    back.insertBefore(defsSvg, back.firstChild);
    var veil = document.createElement('div');
    veil.className = 'glass-veil';
    veil.setAttribute('aria-hidden', 'true');
    veil.style.webkitMaskImage = 'url(#' + maskId + ')';
    veil.style.maskImage = 'url(#' + maskId + ')';
    back.insertBefore(veil, defsSvg.nextSibling);
    var vBase = defsSvg.querySelector('.v-base');
    var vCuts = defsSvg.querySelector('.v-cuts');

    // 玻璃膜 canvas
    var canvas = document.createElement('canvas');
    canvas.className = 'card__back-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    back.insertBefore(canvas, veil.nextSibling);
    var ctx = canvas.getContext('2d');
    if (!ctx) return noop();

    // 折射显形层（案例的 crack-blur）
    var refract = document.createElement('div');
    refract.className = 'glass-refract';
    refract.setAttribute('aria-hidden', 'true');
    back.insertBefore(refract, canvas.nextSibling);

    // 裂纹 SVG 层（案例的 crack-svg）：置于 refract 之后、文字之前
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'card__back-cracks');
    svg.setAttribute('aria-hidden', 'true');
    back.insertBefore(svg, refract.nextSibling);

    // 起雾层：揭示后整卡蒙一层雾（半透明深紫遮罩 + backdrop blur 糊掉文字）；
    // 点击后用 mask 从点击点挖圆洞扩散擦清，露出清晰底 + 裂纹。z-index 压在文字之上。
    var frost = document.createElement('div');
    frost.className = 'glass-frost';
    frost.setAttribute('aria-hidden', 'true');
    back.insertBefore(frost, svg.nextSibling);

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var W = 0, H = 0;
    var reveal = 0, revealTarget = 0;
    var clearR = 0, clearTarget = 0;   // 擦清圆当前/目标半径（px）
    var running = false, raf = 0, stopTimer = 0, inited = false;
    var holdTimer = 0, clearTimer = 0;

    function build() {
      W = back.clientWidth; H = back.clientHeight;
      if (!W || !H) return;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      svg.innerHTML = '';
      defsSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      vBase.setAttribute('x', '0'); vBase.setAttribute('y', '0');
      vBase.setAttribute('width', W); vBase.setAttribute('height', H);
      vCuts.innerHTML = '';
      back.classList.remove('is-cracked');
      // 重新起雾：擦清圆归零、雾心回中
      clearR = 0; clearTarget = 0;
      frost.style.setProperty('--fr', '0px');
      frost.style.setProperty('--fcx', '50%');
      frost.style.setProperty('--fcy', '50%');
    }

    // 隐形玻璃膜：单一纯紫底（用户要 1 个色，不放任何渐变/彩色光斑）+ 中性冷白斜向反光 + 窄高光。
    // 颜色全部交给 CSS .card__back--glass 的纯紫底；canvas 只画无色玻璃质感。
    function drawMembrane(alpha) {
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      // 宽斜向反光带
      var h = ctx.createLinearGradient(-H * 0.3, 0, W + H * 0.3, H);
      h.addColorStop(0, 'rgba(205,242,252,0)');
      h.addColorStop(0.42, 'rgba(205,242,252,.022)');
      h.addColorStop(0.5, 'rgba(228,250,255,.05)');
      h.addColorStop(0.58, 'rgba(205,242,252,.022)');
      h.addColorStop(1, 'rgba(205,242,252,0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = h;
      ctx.fillRect(0, 0, W, H);
      // 窄高光：一道锐利反光
      ctx.globalAlpha = alpha * 0.5;
      ctx.strokeStyle = 'rgba(222,248,255,.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(W * 0.12, 0);
      ctx.lineTo(W * 0.38, H);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    // 带抖动的裂纹分支（复刻案例 buildBranch）
    function buildBranch(x, y, angle, length, segs) {
      var pts = [{ x: x, y: y }], px = x, py = y, a = angle, step = length / segs;
      for (var i = 0; i < segs; i++) {
        a += (Math.random() - 0.5) * 0.62;
        px += Math.cos(a) * step;
        py += Math.sin(a) * step;
        pts.push({ x: px, y: py });
      }
      var d = 'M ' + pts.map(function (p) { return p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' L ');
      return { d: d, pts: pts };
    }

    // 环状裂纹（复刻案例 buildRing）
    function buildRing(cx, cy, radius, start, sweep, segs) {
      segs = segs || 10;
      var pts = [];
      for (var i = 0; i <= segs; i++) {
        var a = start + sweep * (i / segs);
        var r = radius * (0.86 + Math.random() * 0.28);
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
      return { d: 'M ' + pts.map(function (p) { return p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' L ') };
    }

    // 加一条 path 并播放描边生长动画（复刻案例 addPath）。
    // 同时在遮罩 vCuts 里加两条 path：浅灰宽边=洞缘立体暗环，纯黑窄芯=全透洞心。
    function addPath(d, delay, duration, width) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('stroke-width', width);
      p.style.opacity = '0';
      svg.appendChild(p);
      // 洞缘暗环：浅灰宽描边 → mask 半挖空 → 该处保留部分深蓝灰遮罩，
      // 从洞心(全透亮)过渡到暗环(半透)再到底色(全深蓝灰)，形成裂缝凹陷的立体厚度感；
      // CSS blur(6px) 对齐 K-02 的模糊度，柔化洞边缘（不糊正面，正面保持 100% 清晰）。
      var ring = document.createElementNS(NS, 'path');
      ring.setAttribute('d', d);
      ring.setAttribute('stroke', '#9a9a9a');
      ring.setAttribute('stroke-width', (width * 3 + 10).toFixed(1));
      ring.style.filter = 'blur(6px)';
      vCuts.appendChild(ring);
      // 洞心：纯黑窄描边 → mask 全挖空 → 露出下方清晰正面；轻 blur(3px) 柔边但不失清晰
      var core = document.createElementNS(NS, 'path');
      core.setAttribute('d', d);
      core.setAttribute('stroke', '#000');
      core.setAttribute('stroke-width', (width * 3).toFixed(1));
      core.style.filter = 'blur(3px)';
      vCuts.appendChild(core);
      var len = 0, rlen = 0, clen = 0;
      try { len = p.getTotalLength(); } catch (e) { len = 1; }
      try { rlen = ring.getTotalLength(); } catch (e) { rlen = 1; }
      try { clen = core.getTotalLength(); } catch (e) { clen = 1; }
      p.style.strokeDasharray = len;
      p.style.strokeDashoffset = len;
      ring.style.strokeDasharray = rlen;
      ring.style.strokeDashoffset = rlen;
      core.style.strokeDasharray = clen;
      core.style.strokeDashoffset = clen;
      // 双 rAF 确保初始状态先渲染，再触发过渡
      global.requestAnimationFrame(function () {
        global.requestAnimationFrame(function () {
          var tr = 'stroke-dashoffset ' + duration + 'ms cubic-bezier(.2,.75,.3,1) ' + delay + 'ms';
          p.style.transition = tr + ', opacity 80ms linear ' + delay + 'ms';
          ring.style.transition = tr;
          core.style.transition = tr;
          p.style.strokeDashoffset = '0';
          p.style.opacity = '1';
          ring.style.strokeDashoffset = '0';
          core.style.strokeDashoffset = '0';
        });
      });
      return p;
    }

    // 以点击点为中心生成裂纹（复刻案例 drawCracks）
    function drawCracks(cx, cy) {
      svg.innerHTML = '';
      vCuts.innerHTML = '';                              // 清掉上一次的挖空路径
      var count = 6 + Math.floor(Math.random() * 4);   // 6~9 条主裂纹
      var base = Math.random() * Math.PI * 2;
      var reach = Math.hypot(W, H) * 0.6;
      for (var i = 0; i < count; i++) {
        var ang = base + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
        var len = reach * (0.5 + Math.random() * 0.5);
        var main = buildBranch(cx, cy, ang, len, 5);
        addPath(main.d, 0, 180 + Math.random() * 120, 2.6);
        // 主裂纹上的分支
        var subs = 1 + Math.floor(Math.random() * 3);
        for (var j = 0; j < subs; j++) {
          var idx = 1 + Math.floor(Math.random() * (main.pts.length - 2));
          var bp = main.pts[idx];
          var sa = ang + (Math.random() - 0.5) * 1.8;
          var sub = buildBranch(bp.x, bp.y, sa, 25 + Math.random() * 70, 3);
          addPath(sub.d, 60 + Math.random() * 90, 140 + Math.random() * 120, 1.7);
        }
      }
      // 中心环状裂痕
      var rings = 1 + Math.floor(Math.random() * 2);
      for (var r = 0; r < rings; r++) {
        var radius = 26 + Math.random() * 46;
        var ring = buildRing(cx, cy, radius, Math.random() * Math.PI * 2, 1.2 + Math.random() * 1.7, 10);
        addPath(ring.d, 40, 170, 1.9);
      }
    }

    // 点击触发（复刻案例 trigger）
    function trigger(cx, cy) {
      clearTimeout(holdTimer);
      clearTimeout(clearTimer);
      refract.style.setProperty('--rx', cx + 'px');
      refract.style.setProperty('--ry', cy + 'px');
      // 擦清：雾心移到点击点，擦清圆目标半径扩到覆盖整卡对角
      frost.style.setProperty('--fcx', cx + 'px');
      frost.style.setProperty('--fcy', cy + 'px');
      clearTarget = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
      drawCracks(cx, cy);
      // 先移除再加回，强制重启动扩散动画
      back.classList.remove('is-cracked');
      void back.offsetWidth;
      back.classList.add('is-cracked');
      holdTimer = setTimeout(function () {
        back.classList.remove('is-cracked');              // 折射收回
        var paths = svg.querySelectorAll('path');
        var cuts = vCuts.querySelectorAll('path');
        for (var i = 0; i < paths.length; i++) {
          paths[i].style.transition = 'opacity ' + CFG.fadeMs + 'ms ease';
          paths[i].style.opacity = '0';                   // 裂纹整体淡出
        }
        for (var k = 0; k < cuts.length; k++) {
          cuts[k].style.transition = 'opacity ' + CFG.fadeMs + 'ms ease';
          cuts[k].style.opacity = '0';                    // 挖空随裂纹淡出而闭合
        }
        clearTimer = setTimeout(function () {
          if (!back.classList.contains('is-cracked')) { svg.innerHTML = ''; vCuts.innerHTML = ''; }
        }, CFG.clearMs);
      }, CFG.holdMs);
    }

    function clearCracks() {
      clearTimeout(holdTimer);
      clearTimeout(clearTimer);
      back.classList.remove('is-cracked');
      svg.innerHTML = '';
      vCuts.innerHTML = '';
      // 重新起雾
      clearR = 0; clearTarget = 0;
      frost.style.setProperty('--fr', '0px');
      frost.style.setProperty('--fcx', '50%');
      frost.style.setProperty('--fcy', '50%');
    }

    function frame() {
      if (!running) return;
      reveal += (revealTarget - reveal) * CFG.revealEase;
      if (Math.abs(reveal - revealTarget) < 0.002) reveal = revealTarget;
      if (reveal > 0.01) drawMembrane(reveal);
      else ctx.clearRect(0, 0, W, H);
      // 擦清圆扩散：点击后从雾心向外擦清整卡
      if (Math.abs(clearTarget - clearR) > 0.4) {
        clearR += (clearTarget - clearR) * CFG.frostEase;
        frost.style.setProperty('--fr', clearR.toFixed(1) + 'px');
      }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (!running) { running = true; raf = requestAnimationFrame(frame); }
    }
    function stop() { running = false; cancelAnimationFrame(raf); raf = 0; }

    // 揭示后背面 .card__back 是 pointer-events:none，点击落到卡片本体上，
    // 故监听绑在 card；用 back 的矩形把点击坐标换算到 canvas/SVG 坐标。
    function onClick(e) {
      if (revealTarget < 0.5 || !W || !H) return;        // 仅揭示后响应
      var rect = back.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = (e.clientX - rect.left) * (W / rect.width);
      var y = (e.clientY - rect.top) * (H / rect.height);
      trigger(x, y);
    }
    card.addEventListener('pointerdown', onClick);

    return {
      play: function () {
        if (!inited) { build(); inited = true; }
        revealTarget = 1;
        start();
      },
      reset: function () {
        revealTarget = 0;
        clearCracks();
        clearTimeout(stopTimer);
        stopTimer = setTimeout(stop, CFG.stopAfter);
      },
      resize: function () {
        if (!inited) return;
        clearTimeout(stopTimer);
        build();
        start();
      }
    };
  }

  global.K03BackFx = createFx;
})(window);
