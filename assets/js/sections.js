/* ============================================================================
 sections.js — コンセプト（全画面・文章の切り替え）／SMTの特徴（1本の動画をスクロールで再生）
 依存：GSAP 3.12.5 + ScrollTrigger（effects.js と同じ）
 方針：
  - 動きを減らす設定、またはライブラリが無いときは何もしない（4項目が縦に並んだ静的な表示のまま）
  - 文章の入れ替えはスクロール量に1対1で対応（scrub）。戻れば前の文章に戻る
  - 特徴の動画は Higgsfield で作った4本を WebP のコマにし、canvas に描く（ヒーローと同じ方式）
============================================================================ */
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  var SP = window.matchMedia('(max-width: 767px)').matches;
  var cn = navigator.connection;
  var SAVE_DATA = !!(cn && (cn.saveData || /(^|-)(2g|3g)$/.test(cn.effectiveType || '')));
  var MOVE = SP ? 24 : 40;

  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var scrollToY = function (y) {
    if (window.__fxLenis) window.__fxLenis.scrollTo(y, { duration: 1.2 });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  };
  // 見えていない文章は読み上げ・Tab移動の対象から外す
  var setActive = function (items, idx) {
    items.forEach(function (el, i) {
      var on = i === idx;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-hidden', on ? 'false' : 'true');
      [].forEach.call(el.querySelectorAll('a'), function (a) { a.tabIndex = on ? 0 : -1; });
    });
  };

  /* ---------- 1. コンセプト ---------- */
  (function () {
    var root = document.querySelector('.concept');
    if (!root) return;
    var stage = root.querySelector('.concept_stage');
    var media = root.querySelector('.concept_media');
    var slides = gsap.utils.toArray(root.querySelectorAll('.concept_slide'));
    var now = root.querySelector('.concept_count-now');
    if (!slides.length) return;
    root.classList.add('is-live');

    // 背景：夜の走行ループ（見えている間だけ再生）
    if (!SAVE_DATA) {
      var v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'none'; v.autoplay = true;
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
      v.addEventListener('playing', function () { v.classList.add('is-playing'); }, { once: true });
      v.addEventListener('error', function () { if (v.parentNode) v.parentNode.removeChild(v); });
      media.appendChild(v);
      var play = function () { var p = v.play(); if (p && p.catch) p.catch(function () {}); };
      // 1画面手前で読み込みを始め、セクションに入った時にはもう動いているようにする
      ScrollTrigger.create({
        trigger: root, start: 'top bottom+=100%', once: true,
        onEnter: function () { v.src = 'assets/videos/concept-night.mp4'; v.load(); }
      });
      // 「見えている間だけ再生」は、下のピン留めを作った後に登録する（startVideoToggle）。
      // ScrollTrigger は作った順に位置を計算するため、先に作るとピンで伸びた長さが入らず、
      // 文章 2/4 のあたりで動画が止まってしまう（実測：ピン 1800〜4770px に対し、終わりが 2700px）
      var startVideoToggle = function () {
        ScrollTrigger.create({
          trigger: root, start: 'top bottom', end: 'bottom top',
          onToggle: function (self) { if (self.isActive) play(); else v.pause(); }
        });
      };
      v.addEventListener('canplay', function () {
        var r = root.getBoundingClientRect();
        if (r.top < window.innerHeight && r.bottom > 0) play();   // 読み込みが入った後に届いた場合も再生
      });
    }

    var n = slides.length;
    var current = -1;
    var show = function (i) {
      if (i === current) return;
      current = i;
      setActive(slides, i);
      if (now) now.textContent = pad(i + 1);
    };
    gsap.set(slides.slice(1), { autoAlpha: 0 });
    show(0);

    // 1つの文章につき画面1枚分スクロール。前半で入れ替わり、後半は読む時間
    var tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: root,
        start: 'top top',
        end: function () { return '+=' + window.innerHeight * (n - 1) * (SP ? 0.9 : 1.1); },
        pin: stage,
        scrub: 0.8,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: function (self) {
          var t = self.progress * self.animation.duration();   // 入れ替えの中ほど（i - 0.5）を越えたら次の文章
          show(Math.max(0, Math.min(n - 1, Math.floor(t + 0.5))));
        }
      }
    });
    tl.fromTo(media, { scale: 1.12 }, { scale: 1, duration: n - 1 }, 0);
    for (var i = 1; i < n; i++) {
      var at = i - 0.75;
      tl.fromTo(slides[i - 1], { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -MOVE, duration: 0.25 }, at)
        .fromTo(slides[i], { autoAlpha: 0, y: MOVE }, { autoAlpha: 1, y: 0, duration: 0.3 }, at + 0.2);
    }
    tl.to({}, { duration: 0.25 }, n - 1);   // 最後の文章を読む余白
    if (typeof startVideoToggle === 'function') startVideoToggle();
  })();

  /* ---------- 2. SMTの特徴 ---------- */
  (function () {
    var root = document.querySelector('.feat');
    if (!root) return;
    var stage = root.querySelector('.feat_stage');
    var media = root.querySelector('.feat_media');
    var items = gsap.utils.toArray(root.querySelectorAll('.feat_item'));
    var tabs = gsap.utils.toArray(root.querySelectorAll('.feat_tab'));
    var bars = tabs.map(function (t) { return t.querySelector('.feat_tab-bar i'); });
    var n = items.length;
    if (!n) return;
    root.classList.add('is-live');

    /* --- 動画のコマ：clip ごとに 30 コマ（assets/images/top/feat/c{clip}-{nnn}.webp） --- */
    var CLIPS = n, PER = 30, STEP = SP ? 2 : 1;      // スマホは1コマおき（転送量を半分）
    var DIR = 'assets/images/top/feat/';
    var HOLD = 0.82;                                   // 各区間の 82% は動画を進め、残りで次の動画へ溶ける
    var canvas = document.createElement('canvas');
    media.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    var frames = [];                                   // frames[clip][k]
    var posters = items.map(function (li) { return li.querySelector('.feat_img img'); });
    for (var c = 0; c < CLIPS; c++) frames.push([]);
    var ok = function (im) { return im && im.complete && im.naturalWidth; };
    // 指定コマが未読込なら近いコマ、無ければその項目の写真で代用
    var pick = function (c, k) {
      var arr = frames[c];
      for (var d = 0; d < PER; d++) {
        if (ok(arr[k - d])) return arr[k - d];
        if (ok(arr[k + d])) return arr[k + d];
      }
      return ok(posters[c]) ? posters[c] : null;
    };
    var draw = function (img, alpha) {
      if (!img) return;
      var cw = canvas.width, ch = canvas.height, iw = img.naturalWidth, ih = img.naturalHeight;
      var s = Math.max(cw / iw, ch / ih), w = iw * s, h = ih * s;
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
      ctx.globalAlpha = 1;
    };
    var state = { p: 0 };                              // 0 〜 n（区間 = 項目）
    var last = '';
    var render = function (force) {
      var p = Math.max(0, Math.min(n - 1e-4, state.p));
      var c = Math.floor(p), t = p - c;
      var k = Math.round(Math.min(1, t / HOLD) * (PER - 1));
      k -= k % STEP;
      var mix = c < n - 1 && t > HOLD ? (t - HOLD) / (1 - HOLD) : 0;
      var a = pick(c, k), b = mix ? pick(c + 1, 0) : null;
      var key = c + ':' + k + ':' + mix.toFixed(2) + ':' + (a && a.src) + (b && b.src);
      if (!force && key === last) return;
      last = key;
      draw(a, 1);
      if (b) draw(b, mix);
    };
    var size = function () {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(media.clientWidth * dpr);
      canvas.height = Math.round(media.clientHeight * dpr);
      render(true);
    };
    window.addEventListener('resize', size);
    size();
    posters.forEach(function (im) { if (im && !ok(im)) { im.loading = 'eager'; im.addEventListener('load', function () { render(true); }, { once: true }); } });

    var loadFrames = function () {
      if (SAVE_DATA) return;                           // データ節約時は写真だけで切り替える
      var queue = [], firsts = [];
      for (var c = 0; c < CLIPS; c++) {
        for (var k = 0; k < PER; k += STEP) (k === 0 ? firsts : (k % 6 === 0 ? firsts : queue)).push([c, k]);
      }
      queue = firsts.concat(queue);                    // 先に各動画の頭と6コマおきを読み、隙間を後で埋める
      var running = 0;
      var next = function () {
        while (running < 4 && queue.length) {
          var job = queue.shift(), im = new Image();
          running++;
          im.decoding = 'async';
          im.onload = im.onerror = function () { running--; render(true); next(); };
          im.src = DIR + 'c' + job[0] + '-' + ('00' + job[1]).slice(-3) + '.webp';
          frames[job[0]][job[1]] = im;
        }
      };
      next();
    };
    ScrollTrigger.create({ trigger: root, start: 'top bottom+=100%', once: true, onEnter: loadFrames });

    /* --- 文章とタブ --- */
    var current = -1;
    var show = function (i) {
      if (i === current) return;
      current = i;
      setActive(items, i);
      tabs.forEach(function (t, j) {
        t.classList.toggle('is-active', j === i);
        if (j === i) t.setAttribute('aria-current', 'step'); else t.removeAttribute('aria-current');
      });
    };
    gsap.set(items.slice(1), { autoAlpha: 0 });
    show(0);

    var st;
    var tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: root,
        start: 'top top',
        end: function () { return '+=' + window.innerHeight * n * (SP ? 0.9 : 1.1); },
        pin: stage,
        scrub: 0.6,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: function (self) {
          var p = self.progress * n;
          var c = Math.floor(Math.min(n - 1e-4, p)), t = p - c;
          show(Math.min(n - 1, c + (t > HOLD + (1 - HOLD) / 2 ? 1 : 0)));
          bars.forEach(function (b, j) { if (b) b.style.transform = 'scaleX(' + Math.max(0, Math.min(1, p - j)) + ')'; });
        }
      }
    });
    st = tl.scrollTrigger;
    tl.fromTo(state, { p: 0 }, { p: n, duration: n, onUpdate: function () { render(); } }, 0);
    for (var i = 1; i < n; i++) {
      var at = i - 1 + HOLD;
      tl.fromTo(items[i - 1], { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -MOVE, duration: (1 - HOLD) * 0.6 }, at)
        .fromTo(items[i], { autoAlpha: 0, y: MOVE }, { autoAlpha: 1, y: 0, duration: (1 - HOLD) * 0.8 }, at + (1 - HOLD) * 0.4);
    }

    // タブ：その項目の位置まで送る（動画もその場面に合う）
    tabs.forEach(function (t, j) {
      t.addEventListener('click', function (e) {
        e.preventDefault();
        var y = st.start + (st.end - st.start) * ((j + 0.3) / n);
        scrollToY(Math.round(y));
      });
    });
  })();

  window.addEventListener('load', function () { ScrollTrigger.refresh(); });
})();
