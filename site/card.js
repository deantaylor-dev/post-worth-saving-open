/* Draws the shareable picture (1600x900) on a canvas. */
(function () {
  "use strict";
  var W = 1600, H = 900, F = '"Libre Franklin","Segoe UI",sans-serif', T = '"Courier Prime","Courier New",monospace';
  function wrap(c, text, width) {
    var out = [], line = "";
    String(text || "").split(/\s+/).forEach(function (w) {
      var next = line ? line + " " + w : w;
      if (line && c.measureText(next).width > width) { out.push(line); line = w; } else line = next;
    });
    if (line) out.push(line);
    return out;
  }
  // Largest size at which every text fits its width within maxLines.
  function fit(c, texts, width, maxLines, size, min, weight) {
    for (; size > min; size -= 2) {
      c.font = weight + " " + size + "px " + F;
      if (texts.every(function (t) { return wrap(c, t, width).length <= maxLines; })) break;
    }
    c.font = weight + " " + size + "px " + F;
    return size;
  }
  function put(c, text, x, mid, width, size) {
    var ls = wrap(c, text, width), lh = size * 1.18, y = mid - (ls.length - 1) * lh / 2;
    ls.forEach(function (l, n) { c.fillText(l, x, y + n * lh); });
  }
  window.drawCard = function (canvas, img, handle) {
    canvas.width = W; canvas.height = H;
    var c = canvas.getContext("2d"), rows = (img.rows || []).slice(0, 7).map(function (r) { return { left: String(r.left || "").replace(/^\d{1,2}[.)]\s*/, ""), right: r.right }; }), compare = img.kind === "compare";
    c.textBaseline = "middle";
    c.fillStyle = "#dcebe0"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#c92a2a"; c.beginPath(); c.moveTo(1450, 0); c.lineTo(1530, 0); c.lineTo(1530, 190); c.lineTo(1490, 158); c.lineTo(1450, 190); c.fill();
    c.fillStyle = "#17251d";
    var ts = fit(c, [img.title], 1300, 2, 76, 40, 800); put(c, img.title, 80, 125, 1300, ts);
    var top = 235, bottom = 800, head = 0;
    if (compare && img.heads && img.heads.length > 1) {
      head = 62; fit(c, img.heads.slice(0, 2), 680, 1, 36, 22, 800);
      c.fillText(img.heads[0], 80, top + 24); c.fillText(img.heads[1], 830, top + 24);
    }
    var rh = (bottom - top - head) / Math.max(rows.length, 1);
    var width = compare ? 680 : 1290, texts = [];
    rows.forEach(function (r) { texts.push(r.left); if (compare) texts.push(r.right); });
    var size = fit(c, texts, width, 2, Math.min(46, rh * .34), 20, 600);
    rows.forEach(function (r, n) {
      var y = top + head + n * rh, mid = y + rh / 2;
      c.fillStyle = n % 2 ? "#e9f3ec" : "#fff"; c.fillRect(60, y + 3, W - 120, rh - 6);
      c.fillStyle = "#17251d"; c.font = "600 " + size + "px " + F;
      if (compare) { put(c, r.left, 80, mid, width, size); put(c, r.right, 830, mid, width, size); }
      else {
        c.fillStyle = "#5a2a82";
        if (img.kind === "checklist") { c.lineWidth = 4; c.strokeStyle = "#5a2a82"; c.strokeRect(92, mid - 18, 36, 36); }
        else { c.font = "700 46px " + T; c.fillText(String(n + 1), 96, mid); }
        c.fillStyle = "#17251d"; c.font = "600 " + size + "px " + F; put(c, r.left, 170, mid, width, size);
      }
    });
    c.fillStyle = "#17251d"; c.font = "700 34px " + T;
    if (handle) c.fillText("@" + handle.replace(/^@/, ""), 80, 852);
  };
})();
