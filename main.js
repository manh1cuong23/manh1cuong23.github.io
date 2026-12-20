(function () {
  var root = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Theme toggle (remembers choice when storage is available)
  document.getElementById('themeBtn').addEventListener('click', function () {
    var current = root.dataset.theme ||
      (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    var next = current === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
  });

  document.getElementById('year').textContent = new Date().getFullYear();

  // Phone menu: links route through #hash like the rest of the nav, so the sheet opens and the menu closes
  (function phoneMenu() {
    var btn = document.getElementById('menuBtn');
    var menu = document.getElementById('mobileMenu');
    function set(open) {
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }
    btn.addEventListener('click', function () { set(menu.hidden); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) set(false); });
    window.addEventListener('hashchange', function () { set(false); });
  })();

  // Intro: an incoming video call. Ring -> join -> glitchy signal -> live -> open into the page.
  // scene.js listens for 'intro:reveal' to assemble the globe.
  (function intro() {
    if (!root.classList.contains('intro-pending')) return;
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);

    var overlay = document.getElementById('intro');
    var tcEl = document.getElementById('introTc');
    var statusEl = document.getElementById('introStatus');
    var statusBox = statusEl.parentElement;
    var timers = [];
    var done = false, joined = false;
    var t0 = performance.now();
    var raf;

    // broadcast timecode HH:MM:SS:FF at 24 fps
    function pad(n) { return String(n).padStart(2, '0'); }
    function tick(now) {
      var f = Math.floor((now - t0) / 1000 * 24);
      tcEl.textContent = '00:' + pad(Math.floor(f / 1440) % 60) + ':' + pad(Math.floor(f / 24) % 60) + ':' + pad(f % 24);
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);

    function at(ms, fn) { timers.push(setTimeout(fn, ms)); }
    function clearAll() { timers.forEach(clearTimeout); timers = []; }
    function setStatus(text, ok) { statusEl.textContent = text; statusBox.classList.toggle('ok', !!ok); }

    // ringing phase
    at(650, function () { setStatus('relay · ap-southeast-1'); });
    at(1300, function () { setStatus('secure link · DRM on', true); });
    at(1950, join);

    function join() {
      if (joined || done) return;
      joined = true;
      clearAll();
      setStatus('connected', true);
      overlay.classList.add('s-join');
      document.getElementById('introJoin').textContent = 'Connected';
      at(220, function () { overlay.classList.add('s-glitch'); });
      at(720, function () { overlay.classList.remove('s-glitch'); overlay.classList.add('s-live'); });
      at(1750, leave);
    }

    function leave() {
      if (done) return;
      done = true;
      clearAll();
      root.classList.remove('intro-pending');
      root.classList.add('intro-leaving');
      window.dispatchEvent(new Event('intro:reveal'));
      setTimeout(function () {
        cancelAnimationFrame(raf);
        root.classList.remove('intro-leaving');
        overlay.remove();
      }, 950);
      window.removeEventListener('keydown', onKey);
    }

    function onKey(e) {
      if (!e.isTrusted) return;
      if (e.key === 'Escape') leave();
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); joined ? leave() : join(); }
    }
    document.getElementById('introJoin').addEventListener('click', function (e) { if (e.isTrusted) join(); });
    document.getElementById('introSkip').addEventListener('click', leave);
    window.addEventListener('keydown', onKey);
  })();

  // Toast
  var toast = document.getElementById('toast');
  var toastTimer;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 1800);
  }

  // Copy buttons
  document.querySelectorAll('.copy').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var text = btn.dataset.copy;
      var done = function () { showToast('Copied ' + text); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { selectText(btn.previousElementSibling); });
      } else {
        selectText(btn.previousElementSibling);
      }
    });
  });
  function selectText(el) {
    var range = document.createRange();
    range.selectNodeContents(el);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    showToast('Selected. Press Ctrl/⌘ + C to copy');
  }


  // ---- Detail sheet: landing cards and nav open one panel, routed by #hash ----
  (function sheetRouter() {
    var PANELS = ['about', 'projects', 'experience', 'stack', 'contact'];
    var TITLES = { about: 'About', projects: 'Projects', experience: 'Experience', stack: 'Stack', contact: 'Contact' };
    var ALIAS = { work: 'projects' };
    var sheet = document.getElementById('sheet');
    var scroller = document.getElementById('sheetScroll');
    var titleEl = document.getElementById('sheetTitle');
    var nextEl = document.getElementById('sheetNext');
    var panels = sheet.querySelectorAll('.panel');
    var tabs = sheet.querySelectorAll('[data-tab]');
    var landing = [document.querySelector('main'), document.querySelector('.nav'), document.querySelector('.footer')];
    var current = null, origin = null, lastTrigger = null, steps = 0, fromLanding = false, closeTimer;

    function nameFromHash() {
      var h = decodeURIComponent(location.hash.slice(1)).toLowerCase();
      h = ALIAS[h] || h;
      return PANELS.indexOf(h) >= 0 ? h : null;
    }

    function setClipFrom(el) {
      var r = el && el.getBoundingClientRect();
      if (!r || !r.width) { r = { top: innerHeight * 0.4, left: innerWidth * 0.3, right: innerWidth * 0.7, bottom: innerHeight * 0.6 }; }
      sheet.style.setProperty('--ct', Math.max(0, r.top) + 'px');
      sheet.style.setProperty('--cl', Math.max(0, r.left) + 'px');
      sheet.style.setProperty('--cr', Math.max(0, innerWidth - r.right) + 'px');
      sheet.style.setProperty('--cb', Math.max(0, innerHeight - r.bottom) + 'px');
    }

    function showPanel(name) {
      panels.forEach(function (p) { p.hidden = p.dataset.panel !== name; });
      tabs.forEach(function (t) {
        if (t.dataset.tab === name) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
      });
      titleEl.textContent = TITLES[name];
      var next = PANELS[(PANELS.indexOf(name) + 1) % PANELS.length];
      nextEl.href = '#' + next;
      nextEl.querySelector('b').textContent = TITLES[next];
      scroller.scrollTop = 0;
      document.title = TITLES[name] + ' · Võ Mạnh Cường';
      window.dispatchEvent(new CustomEvent('panel:change', { detail: { index: PANELS.indexOf(name) } }));
    }

    function open(name) {
      clearTimeout(closeTimer);
      if (!current) {
        origin = lastTrigger && lastTrigger.classList.contains('bento-card') ? lastTrigger : null;
        setClipFrom(origin);
        sheet.hidden = false;
        void sheet.offsetWidth; // commit the start clip before animating
        sheet.classList.add('is-open');
        root.classList.add('sheet-open');
        landing.forEach(function (el) { if (el) el.inert = true; });
        setTimeout(function () { document.getElementById('sheetClose').focus({ preventScroll: true }); }, 50);
      }
      current = name;
      showPanel(name);
    }

    function close() {
      if (!current) return;
      current = null;
      setClipFrom(origin && origin.getBoundingClientRect().bottom > 0 ? origin : null);
      sheet.classList.remove('is-open');
      landing.forEach(function (el) { if (el) el.inert = false; });
      closeTimer = setTimeout(function () {
        sheet.hidden = true;
        root.classList.remove('sheet-open');
        document.title = 'Võ Mạnh Cường · Full-Stack Developer';
      }, reduceMotion ? 0 : 650);
      if (origin) origin.focus({ preventScroll: true });
      window.dispatchEvent(new CustomEvent('panel:change', { detail: { index: -1 } }));
    }

    // Close: walk back through the history entries this sheet added, or clear the hash on a deep link
    function requestClose() {
      if (fromLanding && steps > 0) { history.go(-steps); }
      else { history.replaceState(null, '', location.pathname + location.search); close(); }
      steps = 0; fromLanding = false;
    }

    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (a) lastTrigger = a;
      if (a && a.getAttribute('href') === '#top' && current) { e.preventDefault(); requestClose(); }
    }, true);

    window.addEventListener('hashchange', function () {
      var name = nameFromHash();
      if (name) {
        if (!current) { fromLanding = true; steps = 0; }
        steps++;
        open(name);
      } else {
        steps = 0; fromLanding = false;
        close();
      }
    });

    document.getElementById('sheetClose').addEventListener('click', requestClose);
    document.getElementById('sheetBack').addEventListener('click', requestClose);
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && current) requestClose(); });

    // Spotlight on bento cards
    document.querySelectorAll('.bento-card').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        card.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });

    // Deep link (#projects): open after the intro, or right away
    var initial = nameFromHash();
    if (initial) {
      if (root.classList.contains('intro-pending')) {
        window.addEventListener('intro:reveal', function () { setTimeout(function () { open(initial); }, 700); }, { once: true });
      } else {
        open(initial);
      }
    }
  })();

  // 3D tilt + spotlight on cards (fine pointers only)
  if (!reduceMotion && window.matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.tilt').forEach(function (el) {
      var max = el.classList.contains('hero__card') ? 10 : 1.5;
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width;
        var y = (e.clientY - r.top) / r.height;
        el.classList.add('is-tilting');
        el.style.setProperty('--ry', ((x - 0.5) * max * 2).toFixed(2) + 'deg');
        el.style.setProperty('--rx', ((0.5 - y) * max * 2).toFixed(2) + 'deg');
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      });
      el.addEventListener('pointerleave', function () {
        el.classList.remove('is-tilting');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
      });
    });
  }

  // Scroll reveal: hide only what starts below the fold, so the page is complete at rest
  if (!reduceMotion && 'IntersectionObserver' in window) {
    var targets = document.querySelectorAll('.explore__head, .bento-card');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('reveal-in');
          en.target.classList.remove('reveal-pending');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    targets.forEach(function (el, i) {
      if (el.getBoundingClientRect().top > window.innerHeight) {
        el.classList.add('reveal-pending');
        el.style.transitionDelay = (i % 4) * 60 + 'ms';
        io.observe(el);
      }
    });
  }
})();
