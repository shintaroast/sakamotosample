/* ============================================================================
 effects.js — サカモト自動車 演出（差分追加）
 依存： GSAP 3.12.5 + ScrollTrigger / Lenis 1.1.x（いずれもCDN・defer）
 方針：
  - イージング署名 power2.out / 基本 0.7秒 / 移動 24px
  - prefers-reduced-motion、またはライブラリ未読込なら何もしない（元の表示のまま）
  - 既存DOMの文言・リンクは変更しない。演出用の要素はJSで追加するのみ
 構成：
  1 土台（Lenis）  2 ヒーロー：Higgsfield動画＋スクロールシーケンス
  4 価格カード：3Dチルト  6 フェードアップ
  ※ コンセプト・特徴は sections.js
============================================================================ */
(function () {
  'use strict';
  var JS_DIR = (document.currentScript && document.currentScript.src || 'assets/js/effects.js').replace(/[^/]*$/, '');

  /* ---------- 0. ヘッダー：ヒーロー上では透明、スクロールしたら墨のガラス（reduced-motion でも有効） ---------- */
  (function () {
    var header = document.querySelector('.header');
    if (!header) return;
    document.documentElement.classList.add('js-header');
    var btn = document.getElementById('js-hamburger');
    var isOpen = function () { return document.body.classList.contains('is-spMenuOpen'); };
    var update = function () {
      header.classList.toggle('is-solid', isOpen() || window.scrollY > 40);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    if (btn) {
      // 開閉そのものは既存の common.js が body.is-spMenuOpen を切り替える。ここでは状態を伝えるだけ
      btn.addEventListener('click', function () {
        setTimeout(function () {
          var open = isOpen();
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          btn.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニュー');
          if (window.__fxLenis) window.__fxLenis[open ? 'stop' : 'start']();
          update();
        }, 0);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && isOpen()) { btn.click(); btn.focus(); }
      });
      [].forEach.call(document.querySelectorAll('.header_menu a'), function (a) {
        a.addEventListener('click', function () { if (isOpen()) btn.click(); });
      });
    }
  })();

  /* ---------- 0b. ショールーム：3Dの車を360°（three.js。reduced-motion でも操作できる。自動回転だけ止める） ---------- */
  (function () {
    var stage = document.getElementById('js-showroom');
    if (!stage) return;
    var sp = window.matchMedia('(max-width: 767px)').matches;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var c = navigator.connection;
    if (c && c.saveData) return;                    // データ節約モードは静止画のまま
    try {
      var test = document.createElement('canvas');
      if (!test.getContext('webgl2')) return;
    } catch (e) { return; }
    var buttons = [].slice.call(stage.querySelectorAll('.showroom_color'));
    var api = null;
    var current = function () { var a = stage.querySelector('.showroom_color.is-active'); return a ? a.getAttribute('data-variant') : 'Black'; };
    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        buttons.forEach(function (x) {
          var on = x === b;
          x.classList.toggle('is-active', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (api) api.setPaint(b.getAttribute('data-variant'));
      });
    });
    // 普通の <script> を差し込んで読み込む（ファイルを直接開いても、埋め込み表示でも動くように）
    var loadScript = function (src) {
      return new Promise(function (res, rej) {
        var el = document.createElement('script');
        el.src = src; el.onload = res; el.onerror = rej;
        document.head.appendChild(el);
      });
    };
    // 車のデータ：gzip した GLB を base64 で JS に入れてある。ブラウザ標準の DecompressionStream で展開
    var modelBuffer = function () {
      var b = atob(window.SUV_GLB_GZ), u = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    };
    var start = function () {
      if (!('DecompressionStream' in window)) return;          // 古いブラウザは静止画のまま
      Promise.all([loadScript(JS_DIR + 'showroom3d.js'), loadScript(JS_DIR + '../models/suv-data.js')]).then(function () {
        return window.SakamotoShowroom.init(stage, {
          isSP: sp,
          reduce: reduce,
          model: modelBuffer,
          variant: current(),
          label: 'SMT:HEV X（SUV）の3Dモデル。ドラッグまたは左右キーで回転',
          onReady: function () { stage.classList.add('is-ready'); },
          onError: function (e) { if (window.console) console.warn('showroom 3D:', e); }
        });
      }).then(function (a) {
        api = a;
        stage.insertBefore(api.canvas, stage.querySelector('.showroom_ui'));
      }).catch(function (e) { if (window.console) console.warn('showroom 3D:', e); });
    };
    // 画面に近づいてから読み込む（three.js 約0.7MB＋モデル約3MB）
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { io.disconnect(); start(); }
      }, { rootMargin: '800px 0px' });
      io.observe(stage);
    } else {
      start();
    }
  })();

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion || !window.gsap || !window.ScrollTrigger) return;

  gsap.registerPlugin(ScrollTrigger);
  document.documentElement.classList.add('fx-on');

  var EASE = 'power2.out';
  var DUR = 0.7;
  var MOVE = 24;
  var SP_QUERY = '(max-width: 768px)';
  var HEADER_SOLID = 72; // スクロール後のヘッダーの高さ（PC）
  var FINE_POINTER = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var cn = navigator.connection;
  var SAVE_DATA = !!(cn && (cn.saveData || /(^|-)(2g|3g)$/.test(cn.effectiveType || '')));
  gsap.defaults({ ease: EASE, duration: DUR });

  /* ---------- 1. 土台：Lenis（スムーズスクロール）とScrollTriggerの同期 ---------- */
  if (window.Lenis) {
    var lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    window.__fxLenis = lenis;
    gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
    gsap.ticker.lagSmoothing(0);
  }

  function afterLoad(fn) {
    if (document.readyState === 'complete') fn();
    else window.addEventListener('load', fn);
  }

  // 背景動画：写真の上に重ね、再生が始まったらフェードイン。画面外では止める
  function addLoopVideo(parent, className, src, trigger) {
    if (SAVE_DATA) return null;
    var v = document.createElement('video');
    v.className = className;
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('aria-hidden', 'true');
    v.preload = 'none';
    parent.appendChild(v);
    gsap.set(v, { autoAlpha: 0 });
    v.addEventListener('playing', function () { gsap.to(v, { autoAlpha: 1 }); }, { once: true });
    v.addEventListener('error', function () { if (v.parentNode) v.parentNode.removeChild(v); });
    var loaded = false;
    var play = function () {
      if (!loaded) { loaded = true; v.src = src; }
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    };
    afterLoad(function () {
      ScrollTrigger.create({
        trigger: trigger || parent,
        start: 'top bottom',
        end: 'bottom top',
        onToggle: function (self) { if (self.isActive) play(); else v.pause(); }
      });
    });
    return v;
  }

  /* ---------- 2. ヒーロー：Higgsfield動画（既存写真から生成）＋スクロールシーケンス ---------- */
  var mv = document.querySelector('.section_mv');
  var mvContainer = mv && mv.querySelector('.mv_container');
  var mvTitle = mvContainer && mvContainer.querySelector('h2');
  var mvCar = null;
  var mvSpec = null;
  var heroSeq = null;

  if (mv && mvContainer) {
    // 車写真（既存の背景）を動かすための層。背景は親から inherit し、動画の poster も兼ねる
    mvCar = document.createElement('div');
    mvCar.className = 'fx-mv-car';
    mvCar.setAttribute('aria-hidden', 'true');
    mv.insertBefore(mvCar, mv.firstChild);
    // ループ再生はやめ、スクロール量に合わせてコマを進める（止まっている間は静止画）。
    // スマホは通信量を抑えるため既存のスマホ用写真のまま
    if (!window.matchMedia(SP_QUERY).matches && !SAVE_DATA) heroSeq = createHeroSequence(mvCar);

    // 価格・グレード情報：既存カードの文言をそのまま複製（数値を手入力しない）
    mvSpec = buildHeroSpec();
    if (mvSpec) mvContainer.appendChild(mvSpec);
  }

  // Higgsfield の動画（既存写真から生成）を 71 コマの WebP にして canvas に描く（Apple 方式）
  function createHeroSequence(host) {
    var COUNT = 71;
    var PATH = 'assets/images/top/seq/';
    var canvas = document.createElement('canvas');
    canvas.className = 'fx-mv-seq';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    gsap.set(canvas, { autoAlpha: 0 });
    var ctx = canvas.getContext('2d');
    var imgs = new Array(COUNT);
    var state = { frame: 0 };
    var drawn = -1;
    var ok = function (im) { return im && im.complete && im.naturalWidth; };
    var nearest = function (i) {
      for (var d = 0; d < COUNT; d++) {
        if (ok(imgs[i - d])) return imgs[i - d];
        if (ok(imgs[i + d])) return imgs[i + d];
      }
      return null;
    };
    var render = function () {
      var i = Math.max(0, Math.min(COUNT - 1, Math.round(state.frame)));
      if (i === drawn) return;
      var img = nearest(i);
      if (!img) return;
      var cw = canvas.width, ch = canvas.height, iw = img.naturalWidth, ih = img.naturalHeight;
      var sc = Math.max(cw / iw, ch / ih), w = iw * sc, h = ih * sc;
      ctx.drawImage(img, (cw - w) / 2, ch - h, w, h);   // CSS の background-position: center bottom と同じ
      drawn = img === imgs[i] ? i : -1;
    };
    var size = function () {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(host.clientWidth * dpr);
      canvas.height = Math.round(host.clientHeight * dpr);
      drawn = -1;
      render();
    };
    var load = function (i) {
      return new Promise(function (res) {
        var im = new Image();
        im.decoding = 'async';
        im.onload = im.onerror = function () { res(); };
        im.src = PATH + ('00' + i).slice(-3) + '.webp';
        imgs[i] = im;
      });
    };
    afterLoad(function () {
      load(0).then(function () {
        size();
        gsap.to(canvas, { autoAlpha: 1, duration: 0.8 });
        // まず6コマおきに読み、残りを埋める（途中でスクロールされても近いコマで描ける）
        var first = [], rest = [];
        for (var k = 1; k < COUNT; k++) (k % 6 === 0 ? first : rest).push(k);
        var queue = first.concat(rest), running = 0;
        var next = function () {
          while (running < 4 && queue.length) {
            running++;
            load(queue.shift()).then(function () { running--; drawn = -1; render(); next(); });
          }
        };
        next();
      });
    });
    window.addEventListener('resize', size);
    return { state: state, render: render, last: COUNT - 1 };
  }

  function buildHeroSpec() {
    var card = document.querySelector('.showroom_spec');
    if (!card) return null;
    var text = function (el, sel) {
      var t = el && el.querySelector(sel);
      return t ? t.textContent.trim() : '';
    };

    var wrap = document.createElement('div');
    wrap.className = 'fx-mv-spec';
    // 同じ情報が下の「価格・グレード」にあるため、読み上げの重複を避ける
    wrap.setAttribute('aria-hidden', 'true');

    var name = document.createElement('p');
    name.className = 'fx-mv-spec_name';
    name.textContent = text(card, '.car-title-main');
    var sub = document.createElement('small');
    sub.textContent = text(card, '.car-title-sub');
    name.appendChild(sub);
    wrap.appendChild(name);

    var list = document.createElement('div');
    list.className = 'fx-mv-spec_list';
    var labels = card.querySelectorAll('.specifications-text');
    var values = card.querySelectorAll('.specifications-number');
    for (var i = 0; i < labels.length && i < values.length; i++) {
      var item = document.createElement('div');
      var label = document.createElement('span');
      label.className = 'fx-mv-spec_label';
      label.textContent = text(labels[i], 'span') + text(labels[i], 'small, p');
      var value = document.createElement('span');
      value.className = 'fx-mv-spec_value';
      value.textContent = text(values[i], 'span');
      var unit = document.createElement('small');
      unit.textContent = text(values[i], 'p');
      value.appendChild(unit);
      item.appendChild(label);
      item.appendChild(value);
      list.appendChild(item);
    }
    wrap.appendChild(list);
    return wrap;
  }

  function headerHeight() {
    var h = document.querySelector('.header');
    return h ? h.offsetHeight : 0;
  }

  // ヒーローの登場：車名が枠の下からせり上がり、ヘッダーと「SCROLL」の合図が遅れて出る
  // 「SCROLL」の合図はサイトごとに選べる：<html data-scroll-cue="off"> で出さない（属性がなければ出す）
  var scrollCue = null;
  var CUE = document.documentElement.getAttribute('data-scroll-cue') !== 'off';
  if (mv) {
    if (CUE) {
      scrollCue = document.createElement('div');
      scrollCue.className = 'fx-scroll';
      scrollCue.setAttribute('aria-hidden', 'true');
      scrollCue.innerHTML = '<span>Scroll</span><i></i>';
      mv.appendChild(scrollCue);
    }
    var intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
    var titlePic = mvTitle && mvTitle.querySelector('picture');
    if (titlePic) intro.from(titlePic, { yPercent: 105, duration: 1.6, clearProps: 'transform' }, 0.2);
    if (scrollCue) intro.from(scrollCue, { autoAlpha: 0, duration: 1 }, 1.1);
    intro.from('.header', { autoAlpha: 0, y: -16, duration: 1.2, clearProps: 'opacity,visibility,transform' }, 0.5);
    var mvCta = document.querySelector('.mv-cta');   // ヒーロー内のボタンはサイトによって置かない
    if (mvCta) intro.from(mvCta, { autoAlpha: 0, y: MOVE, duration: 1.2, clearProps: 'opacity,visibility,transform' }, 0.9);
  }

  /* ---------- PC / スマホで量を変える部分（幅が変わると自動で作り直し） ---------- */
  var mm = gsap.matchMedia();
  mm.add({ isSP: SP_QUERY, isPC: '(min-width: 769px)' }, function (ctx) {
    var sp = ctx.conditions.isSP;

    // ヒーロー：ピン留め → 車が寄る → 見出しと入れ替わりに価格・グレード情報が出る
    if (mv && mvCar) {
      // ヒーローは画面いっぱい（100svh）なので、PC は空白なくピン留めできる。スマホは自然スクロールのまま寄るだけ
      var pin = !sp;
      var showSpec = !sp && mvSpec; // スマホはヒーロー内に情報を置く余白がないため車の寄りのみ
      if (mvSpec && !showSpec) gsap.set(mvSpec, { display: 'none' });

      var tl = gsap.timeline({
        defaults: { ease: EASE },
        scrollTrigger: {
          trigger: mv,
          start: 'top top',
          end: pin ? '+=100%' : 'bottom top',
          pin: pin,
          scrub: 0.6,
          anticipatePin: pin ? 1 : 0,
          invalidateOnRefresh: true
        }
      });
      // invalidateOnRefresh と from()/to() の組み合わせは始点・終点を読み直して崩れるため、両端を明示する
      if (heroSeq) {
        // スクロール量とコマを 1:1 で対応させる（ease は none）。枠はわずかに寄るだけ
        tl.fromTo(heroSeq.state, { frame: 0 }, { frame: heroSeq.last, ease: 'none', duration: 1, onUpdate: heroSeq.render }, 0);
        tl.fromTo(mvCar, { scale: 1 }, { scale: 1.03, duration: 1 }, 0);
      } else {
        tl.fromTo(mvCar, { scale: 1, xPercent: 0, rotation: 0 }, {
          scale: sp ? 1.08 : 1.12,
          xPercent: sp ? -2 : -3,
          rotation: sp ? 0.4 : 0.8,
          duration: 1
        }, 0);
      }
      if (scrollCue) tl.fromTo(scrollCue, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.15 }, 0);
      if (mvTitle && showSpec) {
        tl.fromTo(mvTitle, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -MOVE, duration: 0.35 }, 0.15);
      }
      if (showSpec) {
        // 入れ物（暗い下敷き）ごと隠しておき、見出しが消えてから出す
        tl.fromTo(mvSpec, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, 0.36);
        tl.fromTo(mvSpec.querySelector('.fx-mv-spec_name'),
          { autoAlpha: 0, y: MOVE }, { autoAlpha: 1, y: 0, duration: 0.35 }, 0.4);
        tl.fromTo(mvSpec.querySelectorAll('.fx-mv-spec_list > div'),
          { autoAlpha: 0, y: MOVE }, { autoAlpha: 1, y: 0, duration: 0.3, stagger: 0.12 }, 0.5);
        tl.fromTo(mvSpec.querySelector('.fx-mv-spec_list'),
          { borderTopColor: 'rgba(255,255,255,0)' }, { borderTopColor: 'rgba(255,255,255,0.5)', duration: 0.3 }, 0.5);
      }
    }

  });

  /* ---------- 6. 出現の演出 ---------- */
  function onceInView(trigger, start, fn) {
    var done = false;
    var run = function () { if (!done) { done = true; fn(); } };
    ScrollTrigger.create({ trigger: trigger, start: start || 'top 85%', once: true, onEnter: run, onLeave: run });
  }

  // a) 行マスク：枠の下から文字がせり上がる（見出し・コピー）
  function wrapLine(el) {
    var inner = document.createElement('span');
    inner.className = 'fx-line';
    while (el.firstChild) inner.appendChild(el.firstChild);
    el.appendChild(inner);
    el.classList.add('fx-mask');
    return inner;
  }
  function maskReveal(targets, opts) {
    opts = opts || {};
    var els = gsap.utils.toArray(targets);
    if (!els.length) return;
    var inners = els.map(wrapLine);
    gsap.set(inners, { yPercent: 110 });
    onceInView(opts.trigger || els[0], opts.start, function () {
      if (opts.onStart) opts.onStart();
      gsap.to(inners, { yPercent: 0, duration: 1.3, ease: 'expo.out', stagger: opts.stagger || 0.1, clearProps: 'transform' });
    });
  }

  // b) 写真：上下から幕が開くように出す
  function clipReveal(targets, opts) {
    opts = opts || {};
    gsap.utils.toArray(targets).forEach(function (el) {
      gsap.set(el, { clipPath: 'inset(14% 6% 14% 6%)', autoAlpha: 0 });
      onceInView(el, opts.start || 'top 88%', function () {
        gsap.to(el, { clipPath: 'inset(0% 0% 0% 0%)', autoAlpha: 1, duration: 1.6, ease: 'expo.out', clearProps: 'clipPath,opacity,visibility' });
      });
    });
  }

  // c) 小さな要素：短くフェードアップ（カード・ボタン）
  function reveal(targets, opts) {
    opts = opts || {};
    var els = gsap.utils.toArray(targets);
    if (!els.length) return;
    gsap.set(els, { autoAlpha: 0, y: MOVE });
    onceInView(opts.trigger || els[0], opts.start, function () {
      var list = opts.filter ? opts.filter(els) : els;
      var rest = els.filter(function (el) { return list.indexOf(el) < 0; });
      if (rest.length) gsap.set(rest, { clearProps: 'opacity,visibility,transform' });
      gsap.to(list, { autoAlpha: 1, y: 0, duration: 1, ease: 'expo.out', stagger: opts.stagger || 0, clearProps: 'opacity,visibility,transform' });
    });
  }

  // セクション見出し：縦の線が伸び → 英字 → 和文
  gsap.utils.toArray('.title_section').forEach(function (h) {
    maskReveal(h.children, { trigger: h, stagger: 0.12, onStart: function () { h.classList.add('is-in'); } });
  });


  // ショールーム：車名 → 数字を順に → 試乗予約
  reveal('.showroom_name', { start: 'top 90%' });
  reveal('.showroom_numbers > div', { trigger: '.showroom_numbers', start: 'top 90%', stagger: 0.12 });
  reveal('.showroom_cta', { start: 'top 95%' });
  reveal('.showroom_ui', { trigger: '.showroom_stage', start: 'top 70%' });

  // 一覧ボタン
  gsap.utils.toArray('.list_link').forEach(function (a) { if (!a.closest('.showroom_cta')) reveal(a, { start: 'top 92%' }); });

  // オプション・お知らせ：写真は幕が開くように
  clipReveal('.option-feature');
  clipReveal('.news_cards');

  // 画像読み込み後に位置を再計算
  window.addEventListener('load', function () { ScrollTrigger.refresh(); });
})();
