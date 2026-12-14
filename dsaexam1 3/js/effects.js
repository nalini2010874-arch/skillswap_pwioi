(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var main = document.getElementById('app-main');
  if (!main) return;

  function coin(x, y, s, spin, bob, d, cls) {
    return '<div class="coin ' + (cls || '') + '" style="--x:' + x + ';--y:' + y + ';--s:' + s + 'px;--spin:' + spin + 's;--bob:' + bob + 's;--d:' + d + 's">' +
      '<span class="coin-edge"></span><span class="coin-edge"></span><span class="coin-edge"></span><span class="coin-edge"></span><span class="coin-edge"></span>' +
      '<span class="coin-face">1</span><span class="coin-face back">cr</span></div>';
  }
  function sceneHtml() {
    return '<div class="hero-scene" aria-hidden="true"><div class="scene-layer" data-depth="1">' +
      coin('52%', '5%', 58, 9, 6, 0, 'only-narrow') + coin('58%', '74%', 44, 7, 5, -2, 'only-narrow') + coin('91%', '3%', 38, 11, 7, -4) + coin('46%', '84%', 30, 8, 6, -1, 'only-narrow') +
      '<div class="cube" style="--x:92%;--y:82%"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '</div></div>';
  }

  // Counter animation: only animate values that changed since last render
  var lastVals = {};
  function animateCounters() {
    if (reduce) return;
    main.querySelectorAll('.kpi-card').forEach(function (card) {
      var label = card.querySelector('.kpi-label'), val = card.querySelector('.kpi-value');
      if (!label || !val) return;
      var key = label.textContent.trim(), text = val.textContent;
      var m = text.match(/^([+-]?)(\d+)(.*)$/);
      var prev = lastVals[key];
      lastVals[key] = text;
      if (!m || prev === text) return;
      var target = parseInt(m[2], 10), start = 0, t0 = performance.now();
      if (target === 0) return;
      (function step(t) {
        var p = Math.min(1, (t - t0) / 650), e = 1 - Math.pow(1 - p, 3);
        val.textContent = m[1] + Math.round(start + (target - start) * e) + m[3];
        if (p < 1) requestAnimationFrame(step); else val.textContent = text;
      })(t0);
    });
  }


  // ---------- Intro ----------
  var root = document.documentElement;
  function initIntro() {
    var el = document.getElementById('intro');
    if (!el || !root.classList.contains('intro-on')) { setTimeout(greet, 1500); return; }
    var done = false;
    function finish() {
      if (done) return; done = true;
      root.classList.add('intro-opening'); el.classList.add('opening');
      setTimeout(function () { root.classList.remove('intro-on', 'intro-opening'); setTimeout(greet, 900); }, 1000);
    }
    setTimeout(finish, 2700);
    el.addEventListener('click', finish);
    document.addEventListener('keydown', function () { if (root.classList.contains('intro-on')) finish(); });
  }

  // ---------- Swappy the robot ----------
  var TIPS = [
    "Hi, I'm Swappy! Every member starts with 10 credits.",
    'Cancel 2+ hours ahead for a full refund; later gets half.',
    'You can hold up to 3 active bookings at once.',
    'Mentors earn credits once a session is marked Completed.',
    'Switch demo members in the top bar to compare wallets.',
    'Try dark mode with the moon button.',
    'Type your roll number on the card, then press Save.'
  ];
  var tipIdx = 0, bubbleTimer = null, autoCount = 0;
  function robotHtml() {
    var slices = '';
    for (var z = -18; z <= 12; z += 6) slices += '<i class="bs" style="--z:' + z + 'px"></i>';
    return '<button type="button" class="robot-stage" aria-label="Swappy, the helper robot. Press for a tip.">' +
      '<span class="robot-bubble" aria-hidden="true"><span class="robot-text"></span></span>' +
      '<span class="robot-float"><span class="robot-rig">' +
        '<span class="head"><span class="antenna"></span>' +
          '<span class="hf front"><span class="visor"><span class="eye l"><b></b></span><span class="eye r"><b></b></span><span class="smile"></span></span></span>' +
          '<span class="hf back"></span><span class="hf left"></span><span class="hf right"></span><span class="hf top"></span><span class="hf bottom"></span>' +
          '<span class="ear l"></span><span class="ear r"></span></span>' +
        '<span class="torso">' + slices + '<i class="bs front" style="--z:18px"><span class="chest"><svg width="13" height="13" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span></i></span>' +
        '<span class="arm l"><i></i><i></i></span><span class="arm r"><i></i><i></i></span><span class="jet"></span>' +
      '</span></span><span class="robot-shadow"></span><span class="sr-only" role="status" aria-live="polite"></span></button>';
  }
  function say(stage, text, ms, announce) {
    stage.querySelector('.robot-text').textContent = text;
    if (announce) stage.querySelector('.sr-only').textContent = text;
    stage.classList.add('talking');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { stage.classList.remove('talking'); }, ms || 5500);
  }
  function nextTip(announce) {
    var stage = main.querySelector('.robot-stage');
    if (!stage) return;
    say(stage, TIPS[tipIdx % TIPS.length], 5800, announce);
    tipIdx++;
  }
  function greet() { var st = main.querySelector('.robot-stage'); if (st && tipIdx === 0) { say(st, TIPS[0], 6000); tipIdx = 1; } }
  function bindRobot(stage) {
    stage.addEventListener('click', function () {
      nextTip(true);
      stage.classList.add('waving', 'cheer');
      setTimeout(function () { stage.classList.remove('waving', 'cheer'); }, 1000);
    });
  }
  setInterval(function () {
    if (document.hidden || root.classList.contains('intro-on') || autoCount >= 3) return;
    if (main.querySelector('.robot-stage')) { autoCount++; nextTip(false); }
  }, 16000);

  var lastView = null, lastBalance = null;
  function enhance() {
    var hero = main.querySelector('.hero-banner');
    if (hero && !hero.querySelector('.hero-scene')) hero.insertAdjacentHTML('afterbegin', sceneHtml());
    if (hero && !hero.querySelector('.robot-stage')) {
      hero.classList.add('has-robot');
      var tmp = document.createElement('div'); tmp.innerHTML = robotHtml();
      var node = tmp.firstChild; hero.insertBefore(node, hero.querySelector('.roll-card')); bindRobot(node);
    }
    main.querySelectorAll('.offer-card, .kpi-card, .panel, .roll-card').forEach(function (el) { el.classList.add('tilt-ready'); });
    var view = document.getElementById('page-title') ? document.getElementById('page-title').textContent : '';
    if (view !== lastView) { main.classList.remove('view-enter'); void main.offsetWidth; if (lastView !== null) main.classList.add('view-enter'); lastView = view; }
    animateCounters();
    var bal = document.getElementById('topbar-balance-text');
    if (bal) {
      if (lastBalance !== null && bal.textContent !== lastBalance) {
        var pill = document.getElementById('topbar-wallet-pill');
        if (pill) { pill.classList.remove('pulse'); void pill.offsetWidth; pill.classList.add('pulse'); }
      }
      lastBalance = bal.textContent;
    }
  }
  new MutationObserver(function () { enhance(); }).observe(main, { childList: true });
  enhance();
  initIntro();

  if (reduce) return;

  // Pointer-driven tilt (delegated, survives re-renders) + hero parallax
  var active = null;
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var hero = e.target.closest && e.target.closest('.hero-banner');
    if (hero) {
      var hr = hero.getBoundingClientRect(), layer = hero.querySelector('.scene-layer');
      if (layer) layer.style.transform = 'rotateY(' + (((e.clientX - hr.left) / hr.width - 0.5) * 10) + 'deg) rotateX(' + (-((e.clientY - hr.top) / hr.height - 0.5) * 8) + 'deg)';
    }
    var card = e.target.closest && e.target.closest('.tilt-ready');
    if (active && active !== card) { active.classList.remove('is-tilting'); active.style.transform = ''; active = null; }
    if (!card) return;
    var r = card.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    var max = card.classList.contains('roll-card') ? 9 : 6;
    card.classList.add('is-tilting');
    card.style.transform = 'perspective(900px) rotateX(' + ((0.5 - py) * max) + 'deg) rotateY(' + ((px - 0.5) * max * 1.2) + 'deg) translateZ(0)';
    card.style.setProperty('--mx', (px * 100) + '%'); card.style.setProperty('--my', (py * 100) + '%');
    active = card;
  });
  document.addEventListener('pointerleave', function () {
    if (active) { active.classList.remove('is-tilting'); active.style.transform = ''; active = null; }
  }, true);
  document.addEventListener('pointerout', function (e) {
    var hero = e.target.closest && e.target.closest('.hero-banner');
    if (hero && !hero.contains(e.relatedTarget)) { var l = hero.querySelector('.scene-layer'); if (l) l.style.transform = ''; }
  });

  // Robot head follows the cursor
  var raf = 0, lastE = null;
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    lastE = e;
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      var st = main.querySelector('.robot-stage');
      if (!st || !lastE) return;
      var hb = st.querySelector('.head').getBoundingClientRect();
      var dx = lastE.clientX - (hb.left + hb.width / 2), dy = lastE.clientY - (hb.top + hb.height / 2);
      var nx = Math.max(-1, Math.min(1, dx / 420)), ny = Math.max(-1, Math.min(1, dy / 320));
      st.style.setProperty('--ry', (nx * 26) + 'deg'); st.style.setProperty('--rx', (-ny * 14) + 'deg');
      st.style.setProperty('--ex', (nx * 3.5).toFixed(2)); st.style.setProperty('--ey', (ny * 3).toFixed(2));
    });
  });

  // Button ripple
  document.addEventListener('pointerdown', function (e) {
    var btn = e.target.closest && e.target.closest('.btn');
    if (!btn || btn.disabled) return;
    var r = btn.getBoundingClientRect(), size = Math.max(r.width, r.height) / 2, s = document.createElement('span');
    s.className = 'ripple'; s.style.width = s.style.height = size + 'px';
    s.style.left = (e.clientX - r.left - size / 2) + 'px'; s.style.top = (e.clientY - r.top - size / 2) + 'px';
    btn.appendChild(s); setTimeout(function () { s.remove(); }, 650);
  });
})();
