/* AETHER FRONTIER — 交互脚本
   ------------------------------------------------------------
   本次重构：翻页 / 当前屏状态统一交给 js/pager.js（单一数据源）。
   本文件只负责"把状态渲染成 UI"以及各模块的局部交互：
     - onActivate 是唯一的"当前屏变化"出口，导航高亮 / 吸顶标题 /
       进出场动画 / 数字滚动 / 档案视图全部在此派生，互不重复计算。
     - 补无障碍：aria-expanded / aria-pressed / 焦点可见 / reduced-motion。
   ============================================================ */
(function () {
  'use strict';

  var mq = window.matchMedia || function () { return { matches: false }; };
  var reduceMotion = mq('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------
  // 1. 首屏加载仪式：真实进度（跟随资源加载）+ 可点击跳过
  //    原实现用 Math.random() 假进度 + 固定 1.2s，改为跟随文档就绪；
  //    保留最小展示时间以维持"仪式感"，reduced-motion 下直接完成。
  // ------------------------------------------------------------
  (function preloader() {
    var loader = document.getElementById('loader');
    var bar = document.getElementById('loaderBar');
    var pct = document.getElementById('loaderPct');
    if (!loader) { document.body.classList.add('loaded'); return; }

    var p = 0, target = 0, done = false, timer = null;
    var MIN_SHOW = 520;                 // 最短展示，避免闪一下
    var start = now();

    function now() { return (window.performance && performance.now()) || Date.now(); }
    function paint(v) {
      if (bar) bar.style.width = v + '%';
      if (pct) pct.textContent = String(Math.floor(v));
    }

    // 用 setInterval 而非 rAF 推进：定时器在无渲染帧环境（后台标签页 /
    // 无头浏览器）依然运行，避免进度停滞导致首屏永久隐藏。
    function tick() {
      p += (target - p) * 0.18 + 0.6;
      if (p > target) p = target;
      paint(p);
      if (target >= 100 && p >= 99.6) { paint(100); finish(); }
    }

    function finish() {
      if (done) return;
      done = true;
      if (timer) clearInterval(timer);
      var wait = reduceMotion ? 0 : Math.max(0, MIN_SHOW - (now() - start));
      setTimeout(function () {
        document.body.classList.add('loaded');
        loader.classList.add('hide');
        paint(100);
        setTimeout(function () {
          if (loader && loader.parentNode) loader.parentNode.removeChild(loader);
        }, 900);
      }, wait);
    }

    function ready() {
      target = 100;
      // 确定性兜底：即使进度循环异常，也在短时间内强制收尾。
      setTimeout(function () { if (!done) { paint(100); finish(); } }, 320);
    }

    if (reduceMotion) { p = 100; target = 100; paint(100); finish(); return; }

    if (document.readyState === 'complete') ready();
    else window.addEventListener('load', ready, { once: true });
    setTimeout(ready, 2200);            // 极慢网络兜底：不让 loader 无限停留
    timer = setInterval(tick, 24);

    // 点击跳过
    loader.setAttribute('role', 'status');
    loader.style.cursor = 'pointer';
    loader.addEventListener('click', function () { target = 100; }, { passive: true });
  })();

  // ------------------------------------------------------------
  // 2. 顶栏滚动变色（passive + rAF 节流）
  // ------------------------------------------------------------
  (function navScroll() {
    var nav = document.getElementById('nav');
    if (!nav) return;
    var ticking = false;
    function update() {
      ticking = false;
      nav.classList.toggle('is-scrolled', window.scrollY > 40);
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  })();

  // ------------------------------------------------------------
  // 3. Hero 视差（fine pointer 且非 reduced-motion；rAF 节流）
  // ------------------------------------------------------------
  (function heroParallax() {
    var heroBg = document.getElementById('heroBg');
    var hero = document.getElementById('top');
    if (!heroBg || !hero || reduceMotion || !mq('(pointer:fine)').matches) return;
    var ticking = false, dx = 0, dy = 0;
    function apply() {
      ticking = false;
      heroBg.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    }
    hero.addEventListener('mousemove', function (e) {
      var r = hero.getBoundingClientRect();
      dx = ((e.clientX - r.left) / r.width - 0.5) * 30;
      dy = ((e.clientY - r.top) / r.height - 0.5) * 30;
      if (!ticking) { ticking = true; requestAnimationFrame(apply); }
    });
    hero.addEventListener('mouseleave', function () {
      dx = 0; dy = 0;
      if (!ticking) { ticking = true; requestAnimationFrame(apply); }
    });
  })();

  // ------------------------------------------------------------
  // 4. 标题逐字浮现（reduced-motion 下直接显示完整文本）
  // ------------------------------------------------------------
  (function splitTitle() {
    var titleEn = document.querySelector('.hero__title-en');
    if (!titleEn || titleEn.dataset.split) return;
    var text = titleEn.getAttribute('data-text') || titleEn.textContent;
    if (reduceMotion) { titleEn.textContent = text; titleEn.dataset.split = '1'; return; }
    titleEn.textContent = '';
    text.split('').forEach(function (ch, i) {
      var span = document.createElement('span');
      span.className = 'ch';
      span.textContent = ch === ' ' ? '\u00A0' : ch;   // 修正：用不换行空格
      span.style.animationDelay = (0.15 + i * 0.05) + 's';
      titleEn.appendChild(span);
    });
    titleEn.dataset.split = '1';
  })();

  // ------------------------------------------------------------
  // 5. 档案屏进场（时间线视图已移除，仅保留档案分栏单视图）
  // ------------------------------------------------------------
  var pfCard = document.getElementById('pfCard');
  var profileHidePending = false;   // 已离开档案，等它完全滑出视口再隐藏
  var profileHideTick = false;

  function profileShow() {
    if (!pfCard) return;
    profileHidePending = false;       // 重新进入：取消待隐藏，避免刚进场就被摘掉
    pfCard.classList.remove('show');
    void pfCard.offsetWidth;          // 重排以重播进场
    pfCard.classList.add('show');
  }

  // 退页不播动画：只在档案彻底滑出视口后才摘 .show。
  // 手机自然滚动时，视口中心一进入下一屏，档案可能还占着上半屏；
  // 这时直接隐藏会读成「突然消失」，等滑出再摘则完全看不见切换。
  function maybeHideProfile() {
    if (!pfCard || !profileHidePending) return;
    if (!pfCard.classList.contains('show')) { profileHidePending = false; return; }
    var r = pfCard.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    if (r.bottom <= 1 || r.top >= vh - 1) {
      pfCard.classList.remove('show');
      profileHidePending = false;
    }
  }
  window.addEventListener('scroll', function () {
    if (!profileHidePending || profileHideTick) return;
    profileHideTick = true;
    requestAnimationFrame(function () { profileHideTick = false; maybeHideProfile(); });
  }, { passive: true });

  // ------------------------------------------------------------
  // 6. 数字滚动（进入关于屏触发一次，尊重 reduced-motion）
  // ------------------------------------------------------------
  var counted = false;
  function countUp() {
    if (counted) return;
    counted = true;
    document.querySelectorAll('.about__stat').forEach(function (el) {
      var b = el.querySelector('b');
      if (!b) return;
      if (el.hasAttribute('data-inf')) { b.textContent = '∞'; return; }
      var target = parseInt(el.getAttribute('data-count'), 10) || 0;
      if (reduceMotion) { b.textContent = ('0' + target).slice(-2); return; }
      var start = null, dur = 900;
      function step(ts) {
        if (!start) start = ts;
        var prog = Math.min((ts - start) / dur, 1);
        var val = Math.floor(prog * target);
        b.textContent = ('0' + val).slice(-2);
        if (prog < 1) requestAnimationFrame(step);
        else b.textContent = ('0' + target).slice(-2);
      }
      requestAnimationFrame(step);
    });
  }

  // ------------------------------------------------------------
  // 7. 准备章节元数据 + 注入装饰元素（HUD 角标 / 分段线）
  // ------------------------------------------------------------
  var PAGES = ['top', 'news', 'operators', 'modules', 'timeline', 'profile', 'about'];
  var navLinks = {};
  var titleData = {};
  var pageEls = {};

  document.querySelectorAll('.nav__link').forEach(function (a) {
    navLinks[a.getAttribute('href').slice(1)] = a;
  });

  PAGES.forEach(function (id) {
    var sec = document.getElementById(id);
    if (!sec) return;
    pageEls[id] = sec;
    if (sec.classList.contains('section')) {
      var hud = document.createElement('div');
      hud.className = 'hud';
      hud.setAttribute('aria-hidden', 'true');
      for (var k = 0; k < 2; k++) hud.appendChild(document.createElement('i'));
      sec.insertBefore(hud, sec.firstChild);
      var line = document.createElement('span');
      line.className = 'seg-line';
      line.setAttribute('aria-hidden', 'true');
      sec.insertBefore(line, sec.firstChild);
    }
    var t = sec.querySelector('.section__title');
    var tag = sec.querySelector('.section__tag');
    if (t) {
      var en = t.querySelector('.en'), cn = t.querySelector('.cn');
      titleData[id] = {
        en: en ? en.textContent.trim() : '',
        cn: cn ? cn.textContent.trim() : '',
        no: tag ? tag.textContent.trim() : ''
      };
    }
  });

  // 吸顶标题
  var stickyEl = document.getElementById('stickyTitle');
  var stickyNo = document.getElementById('stickyNo');
  var stickyEn = document.getElementById('stickyEn');
  var stickyCn = document.getElementById('stickyCn');
  var stickyEnabled = false;
  var lastStickyId = null;

  function updateSticky(id) {
    if (!stickyEl) return;
    var d = titleData[id];
    if (!stickyEnabled || !d) { stickyEl.classList.remove('show'); lastStickyId = null; return; }
    stickyEl.classList.add('show');
    if (id === lastStickyId) return;
    lastStickyId = id;
    stickyNo.textContent = d.no;
    stickyEn.textContent = d.en;
    stickyCn.textContent = d.cn;
    if (!reduceMotion) {
      stickyEn.classList.remove('glitch');
      void stickyEn.offsetWidth;
      stickyEn.classList.add('glitch');
    }
  }

  // ------------------------------------------------------------
  // 8. 唯一的"当前屏变化"出口：所有 UI 从这里派生
  //    取代原 secIo + navIo + pager.updateSticky 三套独立检测。
  // ------------------------------------------------------------
  function onActivate(id, index, silent) {
    // (a) 进出场动画：当前屏 in，其余屏 out
    PAGES.forEach(function (pid) {
      var el = pageEls[pid];
      if (!el) return;
      if (pid === id) {
        el.classList.add('in'); el.classList.remove('out');
        // 当前屏先清掉落定类，等停稳后由 onLand 重新挂上——避免进场前常驻填充态
        el.classList.remove('landed');
      }
      else {
        el.classList.remove('in'); el.classList.add('out');
        // 清掉上一轮到达时挂的落定动画，避免旧屏常驻 landSettle(both) 填充态
        el.classList.remove('landed');
      }
    });

    // (b) 导航高亮 + aria-current
    Object.keys(navLinks).forEach(function (k) {
      var active = (k === id);
      navLinks[k].classList.toggle('is-active', active);
      if (active) navLinks[k].setAttribute('aria-current', 'true');
      else navLinks[k].removeAttribute('aria-current');
    });

    // (c) 吸顶标题
    updateSticky(id);

    // (d) 关于屏数字滚动
    if (id === 'about') countUp();

    // (e) 档案屏进场 / 离场复位（离场不播动画，等滑出视口再隐藏）
    if (id === 'profile') profileShow();
    else if (pfCard) {
      profileHidePending = true;
      maybeHideProfile();
    }
  }

  // ------------------------------------------------------------
  // 9. 启动翻页控制器（单一状态源）
  // ------------------------------------------------------------
  // 到达落定：滚动真正停稳后由 pager 回调，此刻视口已对准当前屏，用户看得到。
  // 先移除 .landed 再强制回流后加回，保证每次翻页（含来回切同一屏）都能重播。
  function onLand(id) {
    var el = pageEls[id];
    if (!el) return;
    el.classList.remove('landed');
    void el.offsetWidth;
    el.classList.add('landed');
  }

  var pager = window.AetherPager({
    ids: PAGES,
    onActivate: onActivate,
    onLand: onLand,
    onSync: function () {}   // 静默自愈无需额外副作用，UI 已在 onActivate 派生
  });

  if (pager) {
    stickyEnabled = pager.fullpage && !pager.reduceMotion && !!stickyEl;
    if (stickyEnabled) document.body.classList.add('sticky-mode');
    // pager 初始化时已按当前屏（可能是 #hash 直开）commit 过一次，这里补渲染
    // 是为了让吸顶标题在 stickyEnabled 就绪后正确显示。
    // 必须用 pager.current() 取实际当前屏：写死 PAGES[0] 会把 hash 直开的
    // 状态覆盖回首屏，导致目标屏停在 out 态（正文 opacity:0 一片空白）。
    var cur = pager.current();
    if (cur >= 0 && cur < PAGES.length) onActivate(PAGES[cur], cur, true);
  }

  // ------------------------------------------------------------
  // 10. 干员卡：悬停满 2s 浮出详情（触屏点击切换）
  //     定时器统一挂在当前卡片上，避免多张卡互相残留。
  //     K-02（data-seed="2"）改用粒子特效：画面粉碎后汇聚成能量核心。
  //     该卡走独立 reveal 路径，不再叠加通用的虚化/毛玻璃。
  // ------------------------------------------------------------
  (function cardReveal() {
    var canHover = mq('(hover: hover)').matches;
    document.querySelectorAll('#operators .card').forEach(function (card) {
      var art = card.querySelector('.card__art');
      var seed = art ? art.getAttribute('data-seed') : null;
      // K-01~06（seed=1..6）骨架一致：正面常规 reveal，背面 canvas 背景
      // ——K-01 粒子网格（K01BackFx）、K-02 持续流星雨（K02BackFx）、
      //   K-03 玻璃裂纹（K03BackFx）、K-04 透视隧道环逐层变灰/中心卡顿（K04BackFx）、
      //   K-05 乱颜料糊面持续蠕动（K05BackFx）、K-06 一前一后人物虚影（K06BackFx）。
      var shatter = null;
      var backFx = null;
      if (seed === '1' && window.K01BackFx) backFx = window.K01BackFx(card);
      if (seed === '2' && window.K02BackFx) backFx = window.K02BackFx(card);
      if (seed === '3' && window.K03BackFx) backFx = window.K03BackFx(card);
      if (seed === '4' && window.K04BackFx) backFx = window.K04BackFx(card);
      if (seed === '5' && window.K05BackFx) backFx = window.K05BackFx(card);
      if (seed === '6' && window.K06BackFx) backFx = window.K06BackFx(card);
      if (window.CardFx && (seed === '7' || seed === '8')) {
        shatter = window.CardFx(card);
        if (shatter) {
          document.body.classList.add('cardfx-on');
          card.setAttribute('data-seed', seed);
        }
      }

      // 触屏 / reduced-motion 下没有真正的粒子动画，退回通用的 revealed 揭示
      var useShatter = !!(shatter && canHover && !reduceMotion);
      if (useShatter) card.classList.add('card--core');

      function show() {
        if (useShatter) { card.classList.add('core-active'); shatter.play(); }
        else {
          card.classList.add('revealed');
          if (backFx) backFx.play();   // K-01 背面粒子网格：随揭示汇聚
        }
      }
      function hide() {
        if (useShatter) { shatter.reset(); card.classList.remove('core-active'); }
        card.classList.remove('revealed');
        if (backFx) backFx.reset();    // K-01 背面粒子网格：散开并停帧
      }

      if (canHover) {
        var timer = null;
        // K-02 粒子特效：悬停立即触发，不再等 2 秒（fx 自身有淡入，不会突兀）。
        // 其余卡片保留原有的 2000ms 延迟，避免划过时误触发揭示。
        var enterDelay = useShatter ? 0 : 2000;
        card.addEventListener('mouseenter', function () {
          clearTimeout(timer);
          if (!enterDelay) show();
          else timer = setTimeout(show, enterDelay);
        });
        card.addEventListener('mouseleave', function () {
          clearTimeout(timer);
          hide();
        });
      } else {
        card.setAttribute('tabindex', '0');
        var toggled = false;
        card.addEventListener('click', function () { toggled = !toggled; toggled ? show() : hide(); });
        card.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggled = !toggled; toggled ? show() : hide(); }
        });
      }

      // 卡片尺寸变化（响应式断点）时重建粒子坐标
      if (useShatter || backFx) {
        var rzTimer = null;
        window.addEventListener('resize', function () {
          var active = useShatter ? card.classList.contains('core-active') : card.classList.contains('revealed');
          if (!active) return;
          clearTimeout(rzTimer);
          rzTimer = setTimeout(function () {
            if (useShatter) shatter.resize();
            if (backFx) backFx.resize();
          }, 180);
        }, { passive: true });
      }
    });
  })();

  // ------------------------------------------------------------
  // 11. 档案条目：悬停满 1s 反差色展示详情（触屏点击切换，可键盘操作）
  // ------------------------------------------------------------
  (function profileReveal() {
    var canHover = mq('(hover: hover) and (pointer: fine)').matches;
    // 触屏没有悬停：把「悬停 1s 展开详情」改成与实际交互一致的提示
    if (!canHover) {
      var hint = document.querySelector('#profile .op__h i');
      if (hint) hint.textContent = '点击展开详情';
    }
    document.querySelectorAll('#profile .acc').forEach(function (acc) {
      // 自动生成一行摘要
      if (!acc.querySelector('.acc__sum')) {
        var b = acc.querySelector('.acc__body');
        var txt = '';
        if (b) {
          var firstLi = b.querySelector('li');
          txt = firstLi ? firstLi.textContent : '';
          txt = txt.replace(/\s+/g, ' ').trim();
          if (txt.length > 46) txt = txt.slice(0, 46) + '…';
        }
        var sum = document.createElement('div');
        sum.className = 'acc__sum';
        sum.textContent = txt;
        acc.insertBefore(sum, acc.querySelector('.acc__body'));
      }
      function toggle() { acc.classList.toggle('revealed'); }
      if (canHover) {
        var timer = null;
        acc.addEventListener('mouseenter', function () {
          clearTimeout(timer);
          timer = setTimeout(function () { acc.classList.add('revealed'); }, 1000);
        });
        acc.addEventListener('mouseleave', function () {
          clearTimeout(timer);
          acc.classList.remove('revealed');
        });
      } else {
        acc.setAttribute('tabindex', '0');
        acc.addEventListener('click', toggle);
        acc.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
        });
      }
    });
  })();

  // ------------------------------------------------------------
  // 12. 移动端菜单（aria-expanded）
  // ------------------------------------------------------------
  (function mobileMenu() {
    var toggle = document.getElementById('navToggle');
    var menu = document.getElementById('navMenu');
    if (!toggle || !menu) return;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'navMenu');
    toggle.addEventListener('click', function () {
      var open = menu.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    menu.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () {
        menu.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  })();

  // ------------------------------------------------------------
  // 13. 时间线年份切换（用 DOM API 构建，避免 innerHTML 拼接；带 aria）
  // ------------------------------------------------------------
  (function timeline() {
    var data = {
      '2026': { hl: '2026 — 边境重启', text: '深境远征赛季开启，新的据点蓝图上线，档案系统完成重构。',
        list: [['11 / 08', '服务器维护与赛季更新'], ['11 / 01', '「深境远征」预告发布'], ['09 / 15', '边境档案 2.0 上线']] },
      '2025': { hl: '2025 — 大地编码', text: '据点建造玩法实装，资源与防线进入动态平衡。',
        list: [['07 / 20', '建造蓝图系统上线'], ['04 / 02', '边境贸易站开放']] },
      '2024': { hl: '2024 — 衍生影像', text: '边境故事以动态影像延续，角色档案进一步丰富。',
        list: [['12 / 10', '年度影像合集发布'], ['06 / 18', '新角色档案解锁']] },
      '2023': { hl: '2023 — 编年史', text: '时间线系统建立，泰拉式世界观逐步铺开。',
        list: [['10 / 01', '编年史模块上线'], ['03 / 09', '首批干员入驻']] },
      '2022': { hl: '2022 — 初探', text: '档案系统雏形建立，第一批边境记录归档。',
        list: [['08 / 15', '项目启动'], ['02 / 01', '内部测试']] },
      '2021': { hl: '2021 — 立项', text: 'AETHER FRONTIER 概念确立，风格框架搭建。',
        list: [['11 / 11', '概念确立']] }
    };
    var years = Array.prototype.slice.call(document.querySelectorAll('.timeline__year'));
    var panel = document.getElementById('tlPanel');
    if (!panel || !years.length) return;

    years.forEach(function (btn) {
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', btn.classList.contains('is-active') ? 'true' : 'false');
      btn.addEventListener('click', function () {
        years.forEach(function (b) {
          b.classList.remove('is-active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-pressed', 'true');

        var d = data[btn.getAttribute('data-year')];
        if (!d) return;
        var hl = document.createElement('h3'); hl.className = 'timeline__hl'; hl.textContent = d.hl;
        var tx = document.createElement('p'); tx.className = 'timeline__text'; tx.textContent = d.text;
        var ul = document.createElement('ul'); ul.className = 'timeline__list';
        d.list.forEach(function (it) {
          var li = document.createElement('li');
          var span = document.createElement('span'); span.textContent = it[0];
          li.appendChild(span);
          li.appendChild(document.createTextNode(it[1]));
          ul.appendChild(li);
        });
        panel.textContent = '';
        panel.appendChild(hl); panel.appendChild(tx); panel.appendChild(ul);
        if (!reduceMotion) {
          panel.classList.remove('is-visible');
          void panel.offsetWidth;
          panel.classList.add('is-visible');
        }
      });
    });
  })();
})();
