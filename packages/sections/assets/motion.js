/*
 * ACF Builder motion runtime (knowledge/05-motion.md). Shared by the preview and the WP theme.
 * - Reveals [data-motion] elements once, as soon as they are 4% into the viewport (never replays).
 * - count-up animates the number in the text; parallax-soft drifts decorative layers.
 * - Does nothing for reduced-motion users or automation (screenshots, QA).
 * HEAD_SNIPPET must run in <head> before first paint to avoid a flash.
 */
export const HEAD_SNIPPET =
  "(function(d){try{if(navigator.webdriver||matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.classList.add('m-on');setTimeout(function(){if(!window.__acfbMotion)d.classList.remove('m-on')},2500)}catch(e){}})(document.documentElement);";

export function initMotion() {
  var root = document.documentElement;
  window.__acfbMotion = true;
  if (!root.classList.contains("m-on") || !("IntersectionObserver" in window)) {
    root.classList.remove("m-on");
    return;
  }
  var els = Array.prototype.slice.call(document.querySelectorAll("[data-motion]"));

  function countUp(el) {
    var target = el.querySelector("span > span") || el;
    var text = target.textContent || "";
    var m = text.match(/(\d[\d,.]*)/);
    if (!m) return;
    var raw = m[1];
    var end = parseFloat(raw.replace(/,/g, ""));
    var decimals = (raw.split(".")[1] || "").length;
    var start = performance.now();
    var dur = 1500;
    function tick(now) {
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      var v = (end * eased).toFixed(decimals);
      if (raw.indexOf(",") > -1) v = Number(v).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      target.textContent = text.replace(raw, v);
      if (p < 1) requestAnimationFrame(tick);
      else target.textContent = text;
    }
    requestAnimationFrame(tick);
  }

  var io = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("m-in");
        if (e.target.getAttribute("data-motion") === "count-up") countUp(e.target);
        io.unobserve(e.target);
      });
    },
    { rootMargin: "0px 0px -4% 0px" },
  );

  var parallax = [];
  els.forEach(function (el) {
    var kind = el.getAttribute("data-motion");
    if (kind === "parallax-soft") {
      if (window.matchMedia("(min-width: 768px)").matches) parallax.push(el);
      el.classList.add("m-in");
    } else io.observe(el);
  });

  if (parallax.length) {
    var ticking = false;
    function update() {
      var vh = window.innerHeight;
      parallax.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var offset = (r.top + r.height / 2 - vh / 2) * -0.12;
        el.style.transform = "translate3d(0," + offset.toFixed(1) + "px,0)";
      });
      ticking = false;
    }
    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true },
    );
    update();
  }
}
