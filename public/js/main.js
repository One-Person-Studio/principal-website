(function () {
  "use strict";

  var html = document.documentElement;
  html.classList.remove("no-js");

  var reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  function applyMotionPref() {
    html.classList.toggle("reduced-motion", reduceMotionQuery.matches);
  }
  applyMotionPref();
  if (reduceMotionQuery.addEventListener) {
    reduceMotionQuery.addEventListener("change", applyMotionPref);
  }

  /* ---------------- mobile nav ---------------- */
  var header = document.querySelector(".site-header");
  var navToggle = document.querySelector(".nav-toggle");
  if (header && navToggle) {
    navToggle.addEventListener("click", function () {
      var open = header.classList.toggle("nav-open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    header.querySelectorAll(".site-nav a").forEach(function (link) {
      link.addEventListener("click", function () {
        header.classList.remove("nav-open");
        navToggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ---------------- hero: video driven by scroll ---------------- */
  var pin = document.getElementById("hero-pin");
  var video = document.getElementById("hero-video");
  var overlay = document.getElementById("hero-overlay");
  var content = document.getElementById("hero-content");
  var cue = document.getElementById("hero-cue");
  var ff = document.getElementById("hero-ff");
  var lf = document.getElementById("hero-lf");
  if (!pin || !video || !overlay || !content) return;
  if (reduceMotionQuery.matches) return;

  var duration = 0;
  var targetProgress = 0;
  var rafId = null;
  var primed = false;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function computeTarget() {
    var total = pin.offsetHeight - window.innerHeight;
    if (total <= 0) {
      targetProgress = 0;
      return;
    }
    var scrolled = -pin.getBoundingClientRect().top;
    targetProgress = clamp(scrolled / total, 0, 1);
  }

  // Overlapping seeks are what actually cause the video to visibly jump/skip:
  // if currentTime is reassigned while a previous seek hasn't resolved yet,
  // the browser can abort/restart the decode. So only one seek is ever in
  // flight — a newer request just updates the pending target and waits for
  // 'seeked' to fire before asking again. This keeps things maximally
  // responsive (no artificial delay) without fighting the decoder.
  var pendingSeekTime = null;
  video.addEventListener("seeked", function () {
    if (pendingSeekTime !== null) requestSeek(pendingSeekTime);
  });
  function requestSeek(t) {
    if (video.seeking) {
      pendingSeekTime = t;
      return;
    }
    pendingSeekTime = null;
    if (Math.abs(video.currentTime - t) > 0.02) {
      try { video.currentTime = t; } catch (e) {}
    }
  }

  function render(p) {
    // 0 -> 0.68 of the pin scrubs the clip; the tail is reserved for the
    // darken + title beat so the reveal never feels rushed against the cut.
    var videoPhase = clamp(p / 0.68, 0, 1);
    if (duration) {
      requestSeek(videoPhase * duration);
    }

    var darkPhase = clamp((p - 0.3) / 0.45, 0, 1);
    overlay.style.opacity = (darkPhase).toFixed(3);

    var titlePhase = clamp((p - 0.5) / 0.42, 0, 1);
    content.style.opacity = titlePhase.toFixed(3);
    content.style.transform = "translateY(" + ((1 - titlePhase) * 22).toFixed(1) + "px)";

    if (cue) {
      var cueOpacity = clamp(1 - p * 6, 0, 1);
      cue.style.opacity = cueOpacity.toFixed(3);
    }

    // FF: crisp still shown until the instant scrolling begins, so the very
    // first paint isn't the compressed video's own first decoded frame.
    if (ff) ff.style.opacity = clamp(1 - p / 0.035, 0, 1).toFixed(3);
    // LF: crisp still swapped in right as the scrub finishes, replacing the
    // compressed clip's held last frame for the static, non-moving hold.
    if (lf) lf.style.opacity = clamp((p - 0.7) / 0.06, 0, 1).toFixed(3);
  }

  // rAF here is purely a throttle — coalesces bursts of scroll events into
  // one render per frame — not an animation. The render itself is always
  // driven straight off the live scroll position, so the video tracks the
  // scrollbar 1:1 with no trailing/catch-up lag.
  function tick() {
    rafId = null;
    render(targetProgress);
  }

  function requestTick() {
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  function onScroll() {
    computeTarget();
    requestTick();
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", function () {
    computeTarget();
    requestTick();
  });

  function primeAndStart() {
    if (primed) return;
    primed = true;
    duration = video.duration || 0;
    // Priming a muted play/pause unlocks smooth arbitrary seeking on iOS Safari.
    var playAttempt = video.play();
    if (playAttempt && playAttempt.then) {
      playAttempt.then(function () { video.pause(); }).catch(function () {});
    } else {
      video.pause();
    }
    computeTarget();
    requestTick();
  }

  if (video.readyState >= 1) {
    primeAndStart();
  } else {
    video.addEventListener("loadedmetadata", primeAndStart, { once: true });
  }
  // Safety net if metadata never fires (slow network) — still release scroll normally.
  window.addEventListener("load", function () {
    if (!primed) primeAndStart();
  });
})();
