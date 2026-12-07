/* ITR Filing, Redesigned — presentation controller */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const body = document.body;
  const stage = $('#stage');
  const slides = $$('.slide', stage);
  const total = slides.length;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = n => String(n).padStart(2, '0');

  let idx = 0;
  let step = 0; // click-through beats inside a slide (data-steps="N" → classes s1…sN)
  const stepsOf = s => parseInt(s.dataset.steps || '0', 10);
  function setStep(k, entered = false) {
    const s = slides[idx], max = stepsOf(s);
    step = Math.max(0, Math.min(max, k));
    for (let i = 1; i <= max; i++) s.classList.toggle(`s${i}`, i <= step);
    $('#steps').innerHTML = max ? Array.from({ length: max + 1 }, (_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('') : '';
    $('#nextBtn').disabled = idx === total - 1 && step === max;
    // lets slide-specific choreography (e.g. the journey map) follow along
    document.dispatchEvent(new CustomEvent('deck:step', { detail: { slide: s, step, entered } }));
  }

  /* ---------- Scale the 1920×1080 stage to the window ---------- */
  function fit() {
    const reserve = parseFloat(getComputedStyle(body).getPropertyValue('--reserve')) || 0;
    const s = Math.min(innerWidth / 1920, (innerHeight - reserve) / 1080);
    document.documentElement.style.setProperty('--scale', s);
    sizeThumbs();
  }

  /* ---------- Navigation ---------- */
  function go(n, { instant = false, atEnd = false } = {}) {
    n = Math.max(0, Math.min(total - 1, n));
    if (n === idx && slides[n].classList.contains('is-active')) return;
    idx = n;

    slides.forEach((s, i) => {
      s.classList.toggle('is-active', i === idx);
      s.classList.toggle('is-before', i < idx);
      s.setAttribute('aria-hidden', i === idx ? 'false' : 'true');
      if (instant) { s.style.transition = 'none'; requestAnimationFrame(() => (s.style.transition = '')); }
    });

    const slide = slides[idx];
    runCounters(slide);
    updateChrome(slide);
    setStep(atEnd ? stepsOf(slide) : 0, true);
    history.replaceState(null, '', `#slide-${idx + 1}`);
  }
  const next = () => (step < stepsOf(slides[idx]) ? setStep(step + 1) : go(idx + 1));
  const prev = () => (step > 0 ? setStep(step - 1) : go(idx - 1, { atEnd: true }));

  function updateChrome(slide) {
    $('#cur').textContent = pad(idx + 1);
    $('#total').textContent = pad(total);
    $('#prevBtn').disabled = idx === 0;
    $('#nextBtn').disabled = idx === total - 1;
    $('.progress-bar').style.width = `${((idx + 1) / total) * 100}%`;

    const label = $('#sectionLabel');
    const sec = slide.dataset.section || '';
    if (label.textContent !== sec) {
      label.textContent = sec;
      label.classList.remove('swap'); void label.offsetWidth; label.classList.add('swap');
    }

    // speaker notes
    const raw = ($('.notes', slide)?.textContent || '').trim();
    const m = raw.match(/^([\d:]+\s*[–-]\s*[\d:]+)(\s*\([^)]*\))?\.?\s*/);
    $('#notesTime').textContent = m ? m[1] + (m[2] || '') : '';
    $('#notesTitle').textContent = `${pad(idx + 1)} · ${slide.dataset.title || ''}`;
    $('#notesBody').textContent = m ? raw.slice(m[0].length) : raw;

    $$('.thumb').forEach((t, i) => t.classList.toggle('current', i === idx));
  }

  /* ---------- Count-up numbers ---------- */
  const timers = new WeakMap();
  function runCounters(slide) {
    $$('[data-to]', slide).forEach(el => {
      const to = parseFloat(el.dataset.to);
      const from = parseFloat(el.dataset.from ?? 0);
      const dec = parseInt(el.dataset.dec || '0', 10);
      const fmt = v => v.toFixed(dec);
      cancelAnimationFrame(timers.get(el));
      if (reduceMotion) { el.textContent = fmt(to); return; }

      el.textContent = fmt(from);
      const block = el.closest('[style*="--d"]');
      const d = block ? parseFloat(getComputedStyle(block).getPropertyValue('--d')) || 0 : 0;
      const delay = 380 + d * 130 + 250;
      const dur = 1500;
      const t0 = performance.now() + delay;
      const ease = t => 1 - Math.pow(1 - t, 4);
      const tick = now => {
        const t = Math.min(1, Math.max(0, (now - t0) / dur));
        el.textContent = fmt(from + (to - from) * ease(t));
        if (t < 1) timers.set(el, requestAnimationFrame(tick));
      };
      timers.set(el, requestAnimationFrame(tick));
    });
  }

  /* ---------- Fullscreen ---------- */
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  let pseudoFs = false; // fallback where the Fullscreen API is missing or refused (iPhone, embeds)
  function setPseudo(on) {
    pseudoFs = on;
    onFsChange();
  }
  function toggleFullscreen() {
    if (pseudoFs) return setPseudo(false);
    if (fsEl()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return setPseudo(true);
    try {
      const p = req.call(el);
      if (p && p.catch) p.catch(() => setPseudo(true));
    } catch { setPseudo(true); }
    // Some embedded browsers neither resolve nor reject: fall back after a beat.
    setTimeout(() => { if (!fsEl() && !pseudoFs) setPseudo(true); }, 1200);
  }
  function onFsChange() {
    if (fsEl()) pseudoFs = false;
    body.classList.toggle('is-fullscreen', !!fsEl() || pseudoFs);
    fit();
    poke();
  }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);

  /* Hide controls + cursor after a moment of stillness (full screen only) */
  let idleTimer;
  function poke() {
    body.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => body.classList.add('idle'), 2200);
  }
  addEventListener('mousemove', poke, { passive: true });

  /* ---------- Speaker notes ---------- */
  function toggleNotes(force) {
    const on = body.classList.toggle('notes-open', force);
    $('#notesBtn').classList.toggle('on', on);
  }

  /* ---------- Overview grid ---------- */
  const grid = $('#overviewGrid');
  slides.forEach((s, i) => {
    const btn = document.createElement('button');
    btn.className = 'thumb';
    btn.style.setProperty('--i', i);
    btn.setAttribute('aria-label', `Go to slide ${i + 1}: ${s.dataset.title || ''}`);
    const frame = document.createElement('div'); frame.className = 'thumb-frame';
    const inner = document.createElement('div'); inner.className = 'thumb-inner';
    const clone = s.cloneNode(true);
    clone.classList.remove('is-active', 'is-before');
    for (let k = 1; k <= stepsOf(s); k++) clone.classList.add(`s${k}`); // thumbnails show the final beat
    clone.removeAttribute('aria-hidden');
    $$('.zoomable', clone).forEach(z => z.classList.remove('zoomable'));
    $$('[data-to]', clone).forEach(z => (z.textContent = (+z.dataset.to).toFixed(+(z.dataset.dec || 0))));
    inner.appendChild(clone); frame.appendChild(inner);
    const meta = document.createElement('div'); meta.className = 'thumb-meta';
    meta.innerHTML = `<span class="thumb-num">${pad(i + 1)}</span><span class="thumb-title"></span>`;
    meta.lastChild.textContent = s.dataset.title || '';
    btn.append(frame, meta);
    btn.addEventListener('click', () => { toggleOverview(false); go(i); });
    grid.appendChild(btn);
  });
  function sizeThumbs() {
    const f = $('.thumb-frame');
    if (f && f.clientWidth) grid.style.setProperty('--tscale', f.clientWidth / 1920);
  }
  function toggleOverview(force) {
    const on = body.classList.toggle('overview-open', force);
    $('#overview').setAttribute('aria-hidden', on ? 'false' : 'true');
    $('#gridBtn').classList.toggle('on', on);
    if (on) {
      requestAnimationFrame(sizeThumbs);
      $$('.thumb')[idx]?.scrollIntoView({ block: 'center' });
    }
  }
  new ResizeObserver(sizeThumbs).observe(grid);

  /* ---------- Journey maps (slides 3 and 8): strip → expand → travel end to end; click → zoom into one phase ---------- */
  // ex: the map image is a 1.35x export of the FigJam map whose top-left is board (ox, oy), padded 130px
  // zoom: board box to fill the view on click; focus: board box the spotlight rings
  function journeyMap(slide, { ex: EX, zoom: ZOOM, focus: FOCUS, steps: STEPS, pan: PAN }) {
    if (!slide) return;
    const vp = $('.jmap', slide), track = $('.jtrack', slide), focus = $('.jfocus', slide), counter = $('.jsteps', slide);
    const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';
    let anim = null, raf = 0, timer = 0, shown = false;

    const geo = () => {
      const H = vp.clientHeight, VW = vp.clientWidth, u = H / EX.h, W = EX.w * u;
      const bx = x => ((x - EX.ox) * EX.scale + EX.pad) * u;
      const by = y => ((y - EX.oy) * EX.scale + EX.pad) * u;
      const f = (VW - 240) / W;
      const [x0, y0, x1, y1] = [bx(ZOOM[0]), by(ZOOM[1]), bx(ZOOM[2]), by(ZOOM[3])];
      const s = Math.min((VW - 120) / (x1 - x0), (H - 24) / (y1 - y0));
      return {
        W, bx, by,
        fit: { x: 120, y: (H - H * f) / 2, s: f },
        start: { x: 0, y: 0, s: 1 },
        end: { x: VW - W, y: 0, s: 1 },
        // centred on the box, but never past the map's own edges (a phase at the very start sits left)
        zoom: { x: Math.min(0, Math.max(VW - W * s, VW / 2 - ((x0 + x1) / 2) * s)), y: H / 2 - ((y0 + y1) / 2) * s, s },
      };
    };
    const tf = p => `translate(${p.x}px, ${p.y}px) scale(${p.s})`;

    // size the track, any HD overlays and the spotlight from the same geometry
    const g0 = geo();
    track.style.width = `${g0.W}px`;
    $$('.jhi', track).forEach(img => {
      const [x, y, w, h] = img.dataset.board.split(' ').map(Number);
      Object.assign(img.style, {
        left: `${g0.bx(x)}px`, top: `${g0.by(y)}px`,
        width: `${g0.bx(x + w) - g0.bx(x)}px`, height: `${g0.by(y + h) - g0.by(y)}px`,
      });
    });
    Object.assign(focus.style, {
      left: `${g0.bx(FOCUS[0])}px`, top: `${g0.by(FOCUS[1])}px`,
      width: `${g0.bx(FOCUS[2]) - g0.bx(FOCUS[0])}px`, height: `${g0.by(FOCUS[3]) - g0.by(FOCUS[1])}px`,
    });

    // The map must be decoded before it moves: a huge image that isn't ready paints blank
    // for the whole travel. Decode every tile now, and check again on each entry (the
    // browser may have dropped them from memory since).
    const imgs = $$('img', track);
    const decodeAll = () => Promise.all(imgs.map(i => i.decode().catch(() => {})));
    decodeAll();
    let entry = 0; // bumps on every step event, so a late decode never starts a stale travel

    const stop = () => { if (anim) anim.cancel(); anim = null; cancelAnimationFrame(raf); clearTimeout(timer); };
    // When a move ends, bake the final transform into the element and drop the animation.
    // Chrome keeps a finished animation's layer at the resolution it started with (blurry
    // after a big zoom); a plain inline transform makes it redraw the map sharp.
    const settle = a => {
      a.onfinish = () => {
        if (anim !== a) return;
        track.style.transform = getComputedStyle(track).transform; // same as commitStyles(), but never throws
        a.cancel(); anim = null;
      };
      return a;
    };
    const hold = p => { stop(); track.style.transform = tf(p); };
    const moveTo = (p, duration) => {
      const from = getComputedStyle(track).transform;
      stop();
      anim = settle(track.animate([{ transform: from }, { transform: tf(p) }], { duration, easing: EASE, fill: 'forwards' }));
    };
    // the step counter follows how far the map has travelled
    const follow = endX => {
      const tick = () => {
        const x = new DOMMatrixReadOnly(getComputedStyle(track).transform).e;
        counter.textContent = Math.round(STEPS * Math.min(1, Math.max(0, x / endX)));
        if (anim && anim.playState !== 'finished') raf = requestAnimationFrame(tick);
        else counter.textContent = STEPS;
      };
      raf = requestAnimationFrame(tick);
    };

    // Show the whole map as a still strip, wait until every tile is decoded (at most 4 s,
    // so it always starts), then travel. Time spent waiting comes off the opening hold.
    function enter() {
      const my = entry, t0 = performance.now();
      stop();
      counter.textContent = 0;
      if (reduceMotion) { hold(geo().end); counter.textContent = STEPS; return; }
      hold(geo().fit);
      Promise.race([decodeAll(), new Promise(r => setTimeout(r, 4000))]).then(() => {
        if (my === entry) travel(performance.now() - t0);
      });
    }

    function travel(waited = 0) {
      const g = geo();
      stop();
      counter.textContent = 0;
      const HOLD = Math.max(300, 1400 - waited), GROW = 1300, T = HOLD + GROW + PAN;
      anim = settle(track.animate([
        { transform: tf(g.fit), offset: 0 },
        { transform: tf(g.fit), offset: HOLD / T, easing: EASE },
        { transform: tf(g.start), offset: (HOLD + GROW) / T, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' },
        { transform: tf(g.end), offset: 1 },
      ], { duration: T, fill: 'forwards' }));
      follow(g.end.x);
    }

    document.addEventListener('deck:step', ({ detail: { slide: s, step: k, entered } }) => {
      entry++;
      if (s !== slide) {
        // let the slide finish leaving before resetting, so it never jumps on the way out
        if (shown) { shown = false; clearTimeout(timer); timer = setTimeout(() => { stop(); track.style.transform = ''; }, 900); }
        return;
      }
      const g = geo();
      if (entered || !shown) {
        shown = true;
        if (k === 0) enter(); else { hold(g.zoom); counter.textContent = STEPS; }
      } else if (k === 1) {
        reduceMotion ? hold(g.zoom) : moveTo(g.zoom, 1900);
      } else {
        reduceMotion ? hold(g.end) : moveTo(g.end, 1500);
        counter.textContent = STEPS;
      }
    });
  }

  // slide 3, today: 62 steps; zoom into phase 1's sticky wall (30 of 95 insights)
  journeyMap($('.slide.journey-now'), {
    ex: { w: 32849, h: 4041, scale: 1.35, pad: 130, ox: 5408, oy: 10410 },
    zoom: [5726.88, 11099.69, 7286.33, 11859.92],   // the user's FigJam view of phase 1 (stickies + chevron)
    focus: [5746, 11114, 7266, 11663],
    steps: 62, pan: 8000,
  });
  // slide 8, desired: 46 steps; zoom into the new first phase, Prepare All Year, down to its emotion curve
  journeyMap($('.slide.journey-new'), {
    ex: { w: 25021, h: 2121, scale: 1.35, pad: 130, ox: 40893, oy: 12312 },
    zoom: [40900, 12290, 42936, 13630],   // the phase, its row labels and its stretch of the emotion curve
    focus: [40912, 12298, 42910, 13624],
    steps: 46, pan: 8500,
  });

  /* ---------- Personas: keep screen readers on the page that's showing ---------- */
  document.addEventListener('deck:step', ({ detail: { slide: s, step: k } }) => {
    if (!s.classList.contains('persona')) return;
    $$('.pr-page', s).forEach(p => p.setAttribute('aria-hidden', String(+p.dataset.page !== k)));
  });

  /* ---------- Lightbox with pan + zoom ---------- */
  const lb = { s: 1, x: 0, y: 0 };
  const lbView = $('#lbView');
  const lbCanvas = $('#lbCanvas');
  let lbMax = 8;
  const applyLb = (smooth) => {
    lbView.classList.toggle('smooth', !!smooth);
    lbView.style.transform = `translate(${lb.x}px, ${lb.y}px) scale(${lb.s})`;
  };
  /* Opens an image; huge maps carry data-tiles (full-res strips laid side by side)
     and data-w/h (their combined pixel size) so zoom can go all the way to full detail. */
  function openLightbox(img) {
    const tiles = (img.dataset.tiles || '').split(',').map(t => t.trim()).filter(Boolean);
    const srcs = tiles.length ? tiles : [img.currentSrc || img.src];
    const nw = +img.dataset.w || img.naturalWidth || 1600;
    const nh = +img.dataset.h || img.naturalHeight || 900;
    const r = lbCanvas.getBoundingClientRect();
    const fit = Math.min((r.width * 0.94) / nw, (r.height - 44) / nh);
    lbView.style.width = `${nw * fit}px`;
    lbView.style.height = `${nh * fit}px`;
    lbMax = Math.max(8, 1 / fit);  /* stop at 1 export pixel per CSS pixel */
    const tw = Math.ceil(nw / srcs.length);
    lbView.replaceChildren(...srcs.map((src, i) => {
      const t = new Image();
      t.src = src; t.alt = ''; t.draggable = false; t.decoding = 'async';
      const w = i < srcs.length - 1 ? tw : nw - tw * (srcs.length - 1);
      t.style.width = `${(w / nw) * 100}%`;
      return t;
    }));
    lbView.setAttribute('aria-label', img.alt);
    $('#lbCaption').textContent = img.alt;
    Object.assign(lb, { s: 1, x: 0, y: 0 }); applyLb();
    body.classList.add('lb-open');
    $('#lightbox').setAttribute('aria-hidden', 'false');
  }
  function closeLightbox() {
    body.classList.remove('lb-open');
    $('#lightbox').setAttribute('aria-hidden', 'true');
  }
  function zoomAt(factor, cx, cy, smooth) {
    const r = lbCanvas.getBoundingClientRect();
    const px = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2);
    const py = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    const ns = Math.min(lbMax, Math.max(1, lb.s * factor));
    const k = ns / lb.s;
    lb.x = px - k * (px - lb.x);
    lb.y = py - k * (py - lb.y);
    lb.s = ns;
    if (ns === 1) { lb.x = 0; lb.y = 0; }
    applyLb(smooth);
  }
  stage.addEventListener('click', e => {
    const z = e.target.closest('.zoomable');
    if (z) openLightbox(z.tagName === 'IMG' ? z : $('img', z));
  });
  lbCanvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
  }, { passive: false });
  lbCanvas.addEventListener('dblclick', e => {
    if (lb.s > 1.05) { Object.assign(lb, { s: 1, x: 0, y: 0 }); applyLb(true); }
    else zoomAt(2.6, e.clientX, e.clientY, true);
  });
  let drag = null;
  lbCanvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, ox: lb.x, oy: lb.y, moved: false };
    lbCanvas.setPointerCapture(e.pointerId);
    lbCanvas.classList.add('dragging');
  });
  lbCanvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    lb.x = drag.ox + dx; lb.y = drag.oy + dy; applyLb();
  });
  lbCanvas.addEventListener('pointerup', e => {
    lbCanvas.classList.remove('dragging');
    const clickedBackdrop = drag && !drag.moved && e.target === lbCanvas;
    drag = null;
    if (clickedBackdrop) closeLightbox();
  });
  $('#lbIn').onclick = () => zoomAt(1.6, null, null, true);
  $('#lbOut').onclick = () => zoomAt(1 / 1.6, null, null, true);
  $('#lbReset').onclick = () => { Object.assign(lb, { s: 1, x: 0, y: 0 }); applyLb(true); };
  $('#lbClose').onclick = closeLightbox;

  /* ---------- Controls ---------- */
  $('#prevBtn').onclick = prev;
  $('#nextBtn').onclick = next;
  $('#fsBtn').onclick = toggleFullscreen;
  $('#notesBtn').onclick = () => toggleNotes();
  $('#gridBtn').onclick = () => toggleOverview();
  $('#overviewClose').onclick = () => toggleOverview(false);

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;

    if (body.classList.contains('lb-open')) {
      if (k === 'Escape') closeLightbox();
      else if (k === '+' || k === '=') zoomAt(1.4, null, null, true);
      else if (k === '-') zoomAt(1 / 1.4, null, null, true);
      return;
    }
    if (body.classList.contains('overview-open')) {
      if (k === 'Escape' || k === 'o' || k === 'O' || k === 'g' || k === 'G') toggleOverview(false);
      return;
    }

    switch (k) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case 'Enter':
        e.preventDefault(); next(); break;
      case ' ':
        e.preventDefault(); e.shiftKey ? prev() : next(); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace':
        e.preventDefault(); prev(); break;
      case 'Home': e.preventDefault(); go(0); break;
      case 'End':  e.preventDefault(); go(total - 1); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 'n': case 'N': toggleNotes(); break;
      case 'o': case 'O': case 'g': case 'G': toggleOverview(true); break;
      case 'Escape':
        if (body.classList.contains('notes-open')) toggleNotes(false);
        else if (pseudoFs) setPseudo(false);
        break;
      default:
        if (/^[1-9]$/.test(k)) go(parseInt(k, 10) - 1);
    }
  });

  /* Swipe on touch screens */
  let touch = null;
  $('#viewport').addEventListener('touchstart', e => {
    const t = e.changedTouches[0]; touch = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  $('#viewport').addEventListener('touchend', e => {
    if (!touch) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) (dx < 0 ? next : prev)();
    touch = null;
  }, { passive: true });

  addEventListener('resize', fit);
  addEventListener('hashchange', () => {
    const m = location.hash.match(/slide-(\d+)/);
    if (m) go(parseInt(m[1], 10) - 1);
  });

  /* ---------- Start ---------- */
  fit();
  const start = location.hash.match(/slide-(\d+)/);
  idx = -1;
  go(start ? parseInt(start[1], 10) - 1 : 0, { instant: true });
})();
