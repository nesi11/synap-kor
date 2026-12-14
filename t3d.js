// Лёгкое 3D без библиотек: крутится мышкой и пальцем, инерция, блик, авто-покачивание.
(function () {
  var items = [];
  function attach(el) {
    if (el._t3d) return; el._t3d = 1;
    var max = +el.dataset.max || 35, free = el.dataset.free === '1';
    var st = { rx: 0, ry: 0, vx: 0, vy: 0, drag: false, lx: 0, ly: 0, t0: performance.now(), hover: null };
    var inner = el.querySelector('.t3d-in') || el, shine = el.querySelector('.t3d-shine');
    function down(e) { st.moved = 0; st.drag = true; st.lx = e.clientX; st.ly = e.clientY; st.vx = st.vy = 0; el.classList.add('grab'); el.setPointerCapture && el.setPointerCapture(e.pointerId); }
    function move(e) {
      var r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      if (shine) { shine.style.setProperty('--x', (px * 100) + '%'); shine.style.setProperty('--y', (py * 100) + '%'); }
      if (st.drag) {
        var dx = e.clientX - st.lx, dy = e.clientY - st.ly; st.moved += Math.abs(dx) + Math.abs(dy); st.lx = e.clientX; st.ly = e.clientY;
        st.vy = dx * 0.6; st.vx = -dy * 0.6; st.ry += st.vy; st.rx += st.vx; e.preventDefault();
      } else if (e.pointerType === 'mouse') { st.hover = { x: (py - .5) * -max * .6, y: (px - .5) * max * .8 }; }
    }
    function up() { st.drag = false; el.classList.remove('grab'); }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', function () { st.hover = null; });
    if (el.dataset.flip === '1') el.addEventListener('click', function () { if ((st.moved || 0) < 6) { st.ry = Math.round(st.ry / 180) * 180 + 180; st.vy = 0; } });
    items.push({ el: el, inner: inner, st: st, max: max, free: free }); start();
  }
  var running = false;
  function start() { if (!running) { running = true; requestAnimationFrame(tick); } }
  function tick(now) {
    if (document.hidden || !items.length) { running = false; return; }
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i], s = it.st;
      if (!document.body.contains(it.el)) { items.splice(i, 1); continue; }
      if (!s.drag) {
        s.vx *= 0.92; s.vy *= 0.92; s.rx += s.vx; s.ry += s.vy;
        var tx = s.hover ? s.hover.x : Math.sin((now - s.t0) / 1400) * 6;
        if (!it.free) { s.rx += (tx - s.rx) * 0.06; }
        else { s.rx += (tx - s.rx) * 0.04; if (!s.hover && Math.abs(s.vy) < .3) s.ry += 0.25; }
        if (!it.free) { var ty = s.hover ? s.hover.y : Math.cos((now - s.t0) / 1700) * 10; s.ry += (ty - s.ry) * 0.06; }
      }
      if (!it.free) { s.rx = Math.max(-it.max, Math.min(it.max, s.rx)); }
      s.rx = Math.max(-60, Math.min(60, s.rx));
      it.inner.style.transform = 'rotateX(' + s.rx.toFixed(2) + 'deg) rotateY(' + s.ry.toFixed(2) + 'deg)';
    }
    if (items.length) requestAnimationFrame(tick); else running = false;
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) start(); });
  window.T3D = { scan: function (root) { (root || document).querySelectorAll('.t3d').forEach(attach); } };
})();
