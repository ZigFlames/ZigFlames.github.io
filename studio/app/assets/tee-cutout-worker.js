/* T-Shirt Studio 🪄 Smart Cutout worker (v20261114b). Free, on-device, runs OFF the main thread.
   Built from what worked on Zig's "Pain Management" cover (dark backdrop + glossy floor reflection + floating title text):
   1) background model: the border colour, refined into a smooth field (vignette / glow) from flat background-like pixels;
   2) "Keep solid object": the main object is found as the biggest solid blob, then its silhouette is traced row by row from
      each side + column by column from the top, and its bottom is cut at the dark contact/shadow line (so a floor reflection
      below it is NOT part of it). Inside the silhouette everything stays 100 % opaque (dark ink, creases, labels);
   3) "Keep text/graphics": everything else is kept by colour distance from the background, with soft edges and defringe
      (colour un-mixed against the background so no dark/white halo);
   4) "Remove reflection below the object": below the contact line only high-contrast neutral text and thin straight lines
      survive (top-hat vs the local floor), glow / mirrored copies are dropped;
   5) Keep / Erase brush strokes + boxes, choke/grow, protect colours.
   Messages in : {cmd:"load", w, h, buf}  ·  {cmd:"run", id, settings, maxSide}
   Messages out: {type:"loaded"} {type:"progress", id, p, label} {type:"done", id, w, h, buf, info} {type:"error", id, error} */
(function (G) {
  "use strict";
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  var DEF = { mode: "smart", tol: 22, reflection: true, forceBelow: false, belowText: true, belowLines: true, speck: 3, choke: 0, protect: [], erase: [], keep: [], strokes: [], objectBox: null };

  // ---------- small helpers on w×h arrays ----------
  function boxBlur(src, w, h, r) { // separable running mean, Float32
    if (r < 1) return Float32Array.from(src);
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h), x, y, s, i;
    for (y = 0; y < h; y++) { var o = y * w; s = 0; for (x = -r; x <= r; x++) s += src[o + clamp(x, 0, w - 1)];
      for (x = 0; x < w; x++) { tmp[o + x] = s / (2 * r + 1); s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
    for (x = 0; x < w; x++) { s = 0; for (y = -r; y <= r; y++) s += tmp[clamp(y, 0, h - 1) * w + x];
      for (y = 0; y < h; y++) { out[y * w + x] = s / (2 * r + 1); s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
    return out;
  }
  function minmax(src, w, h, r, isMax, Ctor) { // separable min/max filter (van Herk not needed at these sizes)
    Ctor = Ctor || Float32Array; var tmp = new Ctor(w * h), out = new Ctor(w * h), x, y, k, v, b;
    for (y = 0; y < h; y++) { var o = y * w; for (x = 0; x < w; x++) { b = src[o + x];
      for (k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) { v = src[o + k]; if (isMax ? v > b : v < b) b = v; } tmp[o + x] = b; } }
    for (x = 0; x < w; x++) for (y = 0; y < h; y++) { b = tmp[y * w + x];
      for (k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) { v = tmp[k * w + x]; if (isMax ? v > b : v < b) b = v; } out[y * w + x] = b; }
    return out;
  }
  function integral(m, w, h) { var I = new Int32Array((w + 1) * (h + 1)); for (var y = 0; y < h; y++) { var s = 0; for (var x = 0; x < w; x++) { s += m[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } } return I; }
  function boxCount(I, w, h, x0, y0, x1, y1) { x0 = clamp(x0, 0, w); x1 = clamp(x1, 0, w); y0 = clamp(y0, 0, h); y1 = clamp(y1, 0, h); var W1 = w + 1; return I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0]; }
  function erodeB(m, w, h, r) { var I = integral(m, w, h), o = new Uint8Array(w * h), full; for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { if (!m[y * w + x]) continue; var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); full = (x1 - x0) * (y1 - y0); if (boxCount(I, w, h, x0, y0, x1, y1) === full) o[y * w + x] = 1; } return o; }
  function dilateB(m, w, h, r) { var I = integral(m, w, h), o = new Uint8Array(w * h); for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (boxCount(I, w, h, x - r, y - r, x + r + 1, y + r + 1) > 0) o[y * w + x] = 1; return o; }
  function comps(m, w, h) { // 8-connected components: labels + per-comp stats
    var lab = new Int32Array(w * h), q = new Int32Array(w * h), st = [{}], n = 0;
    for (var p = 0; p < w * h; p++) {
      if (!m[p] || lab[p]) continue; n++; var qh = 0, qt = 0, s = { n: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 }; lab[p] = n; q[qt++] = p;
      while (qh < qt) { var c = q[qh++], cx = c % w, cy = (c - cx) / w; s.n++; if (cx < s.x0) s.x0 = cx; if (cx > s.x1) s.x1 = cx; if (cy < s.y0) s.y0 = cy; if (cy > s.y1) s.y1 = cy;
        for (var dy = -1; dy <= 1; dy++) { var yy = cy + dy; if (yy < 0 || yy >= h) continue; for (var dx = -1; dx <= 1; dx++) { var xx = cx + dx; if (xx < 0 || xx >= w) continue; var k = yy * w + xx; if (m[k] && !lab[k]) { lab[k] = n; q[qt++] = k; } } } }
      st.push(s);
    }
    return { lab: lab, st: st, n: n };
  }
  function fillHoles(m, w, h) { var reach = new Uint8Array(w * h), q = new Int32Array(w * h), qt = 0, qh = 0;
    function push(p) { if (!m[p] && !reach[p]) { reach[p] = 1; q[qt++] = p; } }
    for (var x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (var y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (qh < qt) { var c = q[qh++], cx = c % w; if (cx > 0) push(c - 1); if (cx < w - 1) push(c + 1); if (c >= w) push(c - w); if (c < w * (h - 1)) push(c + w); }
    var o = new Uint8Array(w * h); for (var p = 0; p < w * h; p++) o[p] = reach[p] ? 0 : 1; return o; }
  function median(arr) { var a = Array.prototype.slice.call(arr).sort(function (p, q) { return p - q; }); return a.length ? a[a.length >> 1] : 0; }
  function medFilt1(a, r) { var o = new Float32Array(a.length); for (var i = 0; i < a.length; i++) { var s = []; for (var k = Math.max(0, i - r); k <= Math.min(a.length - 1, i + r); k++) s.push(a[k]); s.sort(function (p, q) { return p - q; }); o[i] = s[s.length >> 1]; } return o; }
  function hexRgb(hx) { hx = String(hx || "").replace("#", ""); if (hx.length === 3) hx = hx.replace(/./g, "$&$&"); var n = parseInt(hx, 16); if (isNaN(n)) return null; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function resample(src, W, H, w, h) { // area-average RGBA -> RGB float planes
    var R = new Float32Array(w * h), Gc = new Float32Array(w * h), B = new Float32Array(w * h);
    for (var j = 0; j < h; j++) { var y0 = Math.floor(j * H / h), y1 = Math.max(y0 + 1, Math.floor((j + 1) * H / h));
      for (var i = 0; i < w; i++) { var x0 = Math.floor(i * W / w), x1 = Math.max(x0 + 1, Math.floor((i + 1) * W / w)), r = 0, g = 0, b = 0, n = 0;
        for (var y = y0; y < y1; y++) { var o = (y * W + x0) * 4; for (var x = x0; x < x1; x++, o += 4) { r += src[o]; g += src[o + 1]; b += src[o + 2]; n++; } }
        var k = j * w + i; R[k] = r / n; Gc[k] = g / n; B[k] = b / n; } }
    return [R, Gc, B];
  }
  function resampleRGBA(src, W, H, w, h) { var p = resample(src, W, H, w, h), o = new Uint8ClampedArray(w * h * 4); for (var k = 0; k < w * h; k++) { o[k * 4] = p[0][k]; o[k * 4 + 1] = p[1][k]; o[k * 4 + 2] = p[2][k]; o[k * 4 + 3] = 255; } return o; }

  // ---------- analysis (≤ 1000 px working copy) ----------
  function analyze(src, W, H, S, prog) {
    var s = Math.min(1, 1000 / Math.max(W, H)), w = Math.max(8, Math.round(W * s)), h = Math.max(8, Math.round(H * s)); s = w / W;
    var P = resample(src, W, H, w, h), R = P[0], Gc = P[1], B = P[2], N = w * h, k, x, y;
    var L = new Float32Array(N), sat = new Float32Array(N);
    for (k = 0; k < N; k++) { L[k] = 0.299 * R[k] + 0.587 * Gc[k] + 0.114 * B[k]; sat[k] = Math.max(R[k], Gc[k], B[k]) - Math.min(R[k], Gc[k], B[k]); }
    prog(0.08, "Reading the background");
    // border colour (per-channel median of the outer 2 % band)
    var band = Math.max(2, Math.round(0.02 * Math.min(w, h))), br = [], bg_ = [], bb = [];
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { if (x >= band && x < w - band && y >= band && y < h - band) continue; k = y * w + x; br.push(R[k]); bg_.push(Gc[k]); bb.push(B[k]); }
    var bgc = [median(br), median(bg_), median(bb)], dev = [];
    for (k = 0; k < br.length; k++) dev.push(Math.hypot(br[k] - bgc[0], bg_[k] - bgc[1], bb[k] - bgc[2]));
    var noise = median(dev), bgL = 0.299 * bgc[0] + 0.587 * bgc[1] + 0.114 * bgc[2], dark = bgL < 128;
    var bgType = bgL < 70 ? "dark" : bgL > 185 ? "light" : "color", busy = noise > 28;
    var tol = clamp(+S.tol || 22, 4, 120) + Math.min(20, noise * 0.8);
    // smooth background field (vignette / glow) from flat background-like pixels (normalised convolution)
    var mL = boxBlur(L, w, h, 2), mL2 = boxBlur(L.map(function (v) { return v * v; }), w, h, 2), sd = new Float32Array(N);
    for (k = 0; k < N; k++) sd[k] = Math.sqrt(Math.max(0, mL2[k] - mL[k] * mL[k]));
    var cand = new Float32Array(N), bgR, bgG, bgB, rad = Math.max(3, Math.round(Math.max(w, h) / 50));
    for (k = 0; k < N; k++) cand[k] = (Math.hypot(R[k] - bgc[0], Gc[k] - bgc[1], B[k] - bgc[2]) < Math.max(3 * tol, 60) && sd[k] < 8 + noise) ? 1 : 0;
    function field() {
      var den = boxBlur(boxBlur(cand, w, h, rad), w, h, rad), f = [R, Gc, B].map(function (C, c) { var t = new Float32Array(N); for (var q = 0; q < N; q++) t[q] = C[q] * cand[q]; t = boxBlur(boxBlur(t, w, h, rad), w, h, rad); for (q = 0; q < N; q++) t[q] = den[q] > 0.02 ? t[q] / den[q] : bgc[c]; return t; });
      bgR = f[0]; bgG = f[1]; bgB = f[2];
    }
    field();
    var D = new Float32Array(N);
    for (k = 0; k < N; k++) D[k] = Math.hypot(R[k] - bgR[k], Gc[k] - bgG[k], B[k] - bgB[k]);
    for (k = 0; k < N; k++) cand[k] = (D[k] < tol && sd[k] < 8 + noise) ? 1 : 0;
    field();
    for (k = 0; k < N; k++) D[k] = Math.hypot(R[k] - bgR[k], Gc[k] - bgG[k], B[k] - bgB[k]);
    prog(0.2, "Finding the main object");
    var Db = boxBlur(D, w, h, 1), fg = new Uint8Array(N); for (k = 0; k < N; k++) fg[k] = Db[k] > tol * 0.75 ? 1 : 0;
    var cline_ = false, bandB_ = 0, obj = null, objMask = new Uint8Array(N), bottom = null, contactY = -1, hasRefl = false, box = null, seedInfo = "";
    if (S.mode !== "graphics") {
      if (S.objectBox) {
        var ob = S.objectBox; box = { x0: clamp(Math.floor(ob.x0 * w), 0, w - 1), y0: clamp(Math.floor(ob.y0 * h), 0, h - 1), x1: clamp(Math.ceil(ob.x1 * w), 1, w - 1), y1: clamp(Math.ceil(ob.y1 * h), 1, h - 1) };
        seedInfo = "your box";
      } else {
        var kk = Math.max(3, Math.round(w / 80)), op = dilateB(erodeB(fg, w, h, kk), w, h, kk), C = comps(op, w, h), best = 0, bestN = 0;
        for (var c = 1; c <= C.n; c++) { var t = C.st[c], bw = t.x1 - t.x0 + 1, bh = t.y1 - t.y0 + 1; if (t.n >= 0.015 * N && t.n / (bw * bh) >= 0.35 && t.n > bestN) { best = c; bestN = t.n; } }
        if (best) { var tb = C.st[best]; box = { x0: Math.max(0, tb.x0 - 3), y0: Math.max(0, tb.y0 - 3), x1: Math.min(w - 1, tb.x1 + 3), y1: Math.min(h - 1, tb.y1 + 3) }; seedInfo = "auto"; }
      }
      if (box) {
        var bw2 = box.x1 - box.x0 + 1, bh2 = box.y1 - box.y0 + 1, strict = tol * 0.6;
        // the contact shadow is judged against the plain border colour (the smooth field may already contain floor glow)
        var Dg = new Float32Array(N); for (k = 0; k < N; k++) Dg[k] = Math.hypot(R[k] - bgc[0], Gc[k] - bgc[1], B[k] - bgc[2]);
        // contact / shadow line: a (near) full-width background-like row in the lower part, with ink again below it = reflection
        var cx0 = box.x0 + Math.round(bw2 * 0.04), cx1 = box.x1 - Math.round(bw2 * 0.04), nC = cx1 - cx0 + 1;
        // contact / shadow line: the height band where (almost) every column has a 2-px background-like run. It may be slanted
        // or wavy, so each column may hit it a little higher or lower; dark labels / icons inside the object only cover some columns.
        var yS = box.y0 + Math.round(bh2 * 0.55), yE = Math.min(h - 2, box.y1 + Math.round(bh2 * 0.1)), nR = yE - yS + 1, bandC = Math.max(3, Math.round(bh2 * 0.02));
        var pre = new Int32Array((nR + 1) * nC);
        for (x = 0; x < nC; x++) { var acc0 = 0, xx0 = cx0 + x; for (y = 0; y < nR; y++) { var yy0 = yS + y; if (Dg[yy0 * w + xx0] < strict && Dg[(yy0 + 1) * w + xx0] < strict) acc0++; pre[(y + 1) * nC + x] = acc0; } }
        var bestY = -1, bestCov = 0;
        var covs = new Float32Array(nR);
        for (y = 0; y < nR; y++) { var a0 = Math.max(0, y - bandC), a1 = Math.min(nR, y + bandC + 1), cov = 0; for (x = 0; x < nC; x++) if (pre[a1 * nC + x] - pre[a0 * nC + x] > 0) cov++; covs[y] = cov / nC; if (covs[y] > bestCov) { bestCov = covs[y]; bestY = y; } }
        if (bestY >= 0) { var pa = bestY, pb = bestY; while (pa > 0 && covs[pa - 1] >= bestCov - 0.03) pa--; while (pb < nR - 1 && covs[pb + 1] >= bestCov - 0.03) pb++; bestY = Math.round((pa + pb) / 2); } // centre of the plateau
        var cline = null; cline_ = false; if (typeof DEBUG_CUT !== "undefined") console.log("contact", JSON.stringify({ bestY: bestY + yS, bestCov: bestCov, box: box }));
        if (bestCov >= 0.8) {
          var hits = new Float32Array(nC), cy0 = bestY + yS;
          for (x = 0; x < nC; x++) { hits[x] = cy0; var bd = 1e9; for (y = Math.max(yS, cy0 - bandC); y <= Math.min(yE, cy0 + bandC); y++) { var xx1 = cx0 + x; if (Dg[y * w + xx1] < strict && Dg[(y + 1) * w + xx1] < strict && (y === 0 || Dg[(y - 1) * w + xx1] >= strict)) { if (Math.abs(y - cy0) < bd) { bd = Math.abs(y - cy0); hits[x] = y; } } } }
          cline = medFilt1(hits, Math.max(7, Math.round(nC / 25))); contactY = cy0; cline_ = true;
        }
        if (contactY > 0) { var below = 0, tot2 = 0; for (y = contactY + 3; y < Math.min(h, contactY + 3 + Math.round(bh2 * 0.15)); y++) for (x = box.x0; x <= box.x1; x++) { tot2++; if (fg[y * w + x]) below++; }
          hasRefl = tot2 > 0 && below / tot2 > 0.03; }
        if (contactY > 0 && !S.forceBelow) { // a real contact line sits under a WIDE bottom (pouch, box, bottle base); under a round /
          // pointed bottom (seal, badge, logo) the "line" is just the end of the object: trace its bottom instead
          var wide = 0; for (y = Math.max(box.y0, contactY - 3 * bandC); y <= Math.max(box.y0, contactY - bandC); y++) { var lx = -1, rx = -1;
            for (x = box.x0; x <= box.x1; x++) if (fg[y * w + x]) { if (lx < 0) lx = x; rx = x; } if (lx >= 0) wide = Math.max(wide, (rx - lx + 1) / bw2); }
          if (typeof DEBUG_CUT !== "undefined") console.log("wide", wide);
          if (wide < 0.6) { cline = null; cline_ = false; contactY = -1; hasRefl = false; } }
        if (contactY < 0 || (S.objectBox && contactY > box.y1)) contactY = box.y1 + 1;
        var yb = Math.min(contactY, h);
        bottom = new Float32Array(w).fill(-1); var top = new Int32Array(w).fill(-1), left = new Int32Array(h).fill(-1), right = new Int32Array(h).fill(-1);
        var bandB = Math.max(2, Math.round(bh2 * 0.03)); bandB_ = bandB;
        for (x = box.x0; x <= box.x1; x++) {
          for (y = box.y0; y < yb; y++) if (fg[y * w + x]) { top[x] = y; break; }
          if (top[x] < 0) continue;
          var bb2 = -1;
          if (cline) bb2 = cline[clamp(x, cx0, cx1) - cx0]; // generous here; the exact edge is found at full resolution
          else if (contactY <= box.y1) bb2 = contactY;
          else { for (y = Math.min(h - 1, box.y1); y > top[x]; y--) if (fg[y * w + x]) { bb2 = y + 1; break; } }
          bottom[x] = bb2;
        }
        if (cline || contactY <= box.y1) { var bsm = medFilt1(bottom.subarray(box.x0, box.x1 + 1), 6); for (x = box.x0; x <= box.x1; x++) if (bottom[x] >= 0) bottom[x] = bsm[x - box.x0] + (cline ? bandB : 0); } // a traced (no contact line) bottom keeps its exact shape: smoothing would fill gaps between teeth/legs
        var maxB = 0; for (x = box.x0; x <= box.x1; x++) if (bottom[x] > maxB) maxB = bottom[x];
        for (y = box.y0; y < Math.min(h, maxB); y++) { for (x = box.x0; x <= box.x1; x++) if (fg[y * w + x]) { left[y] = x; break; } for (x = box.x1; x >= box.x0; x--) if (fg[y * w + x]) { right[y] = x; break; } }
        for (y = box.y0; y < Math.min(h, maxB); y++) { if (left[y] < 0) continue; for (x = left[y]; x <= right[y]; x++) if (top[x] >= 0 && y >= top[x] && y < bottom[x]) objMask[y * w + x] = 1; }
        objMask = dilateB(erodeB(objMask, w, h, 1), w, h, 1);
        var C2 = comps(objMask, w, h), bi = 0, bn = 0; for (c = 1; c <= C2.n; c++) if (C2.st[c].n > bn) { bn = C2.st[c].n; bi = c; }
        for (k = 0; k < N; k++) objMask[k] = C2.lab[k] === bi && bi ? 1 : 0;
        objMask = fillHoles(objMask, w, h);
        if (!cline_) { // carve background pockets the side/top/bottom scans can't see (gaps under teeth, between legs): plain-background
          // pixels connected to the outside, only near the silhouette edge (so faint dark ink deep inside stays solid)
          var dmax = Math.max(3, Math.round(0.03 * Math.max(bw2, bh2))), qd = new Int32Array(N), qh = 0, qt = 0, dep = new Int16Array(N), lim = tol * 0.5;
          for (k = 0; k < N; k++) if (!objMask[k]) { var kx = k % w, ky = (k - kx) / w;
            if ((kx > 0 && objMask[k - 1]) || (kx < w - 1 && objMask[k + 1]) || (ky > 0 && objMask[k - w]) || (ky < h - 1 && objMask[k + w])) qd[qt++] = k; }
          while (qh < qt) { var q = qd[qh++], qx = q % w, qy = (q - qx) / w, nd2 = (objMask[q] ? dep[q] : 0) + 1; if (nd2 > dmax) continue;
            var nb = [qx > 0 ? q - 1 : -1, qx < w - 1 ? q + 1 : -1, qy > 0 ? q - w : -1, qy < h - 1 ? q + w : -1];
            for (var ni = 0; ni < 4; ni++) { var z = nb[ni]; if (z < 0 || !objMask[z] || D[z] >= lim || Db[z] >= tol * 0.6) continue; objMask[z] = 0; dep[z] = nd2; qd[qt++] = z; } }
        }
        if (bn < 0.01 * N && !S.objectBox) { objMask.fill(0); box = null; }
        else { var ox0 = w, oy0 = h, ox1 = -1, oy1 = -1; for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (objMask[y * w + x]) { if (x < ox0) ox0 = x; if (x > ox1) ox1 = x; if (y < oy0) oy0 = y; if (y > oy1) oy1 = y; }
          obj = { x0: ox0, y0: oy0, x1: ox1, y1: oy1 };
          for (x = 0; x < w; x++) { if (x < ox0 || x > ox1) bottom[x] = contactY; else if (bottom[x] < 0) bottom[x] = contactY; } }
      }
    }
    // full-resolution bottom edge: the first 2-px background-like run at/below the small-scale estimate (the shadow line is only a
    // few px tall, too thin for the 1000-px working copy), gaps interpolated, light median smoothing
    var bottomF = null;
    if (obj) {
      bottomF = new Float32Array(W).fill(NaN); var strictF = tol * 0.6, X0 = Math.floor(obj.x0 / s), X1 = Math.min(W - 1, Math.ceil((obj.x1 + 1) / s)), bandF = Math.round((cline_ ? Math.max(2, Math.round((obj.y1 - obj.y0) * 0.03)) * 2 : 2) / s);
      function dgF(X, Y) { var o = (Y * W + X) * 4; return Math.hypot(src[o] - bgc[0], src[o + 1] - bgc[1], src[o + 2] - bgc[2]); }
      for (var X = X0; X <= X1; X++) {
        var xs0 = clamp(Math.round(X * s), 0, w - 1), est = bottom[xs0] / s; if (!(est > 0)) continue;
        if (!cline_) { bottomF[X] = est; continue; }
        var Ya = Math.max(1, Math.round(est - bandF)), Yb = Math.min(H - 3, Math.round(est + bandF / 2));
        var est0 = (bottom[xs0] - bandB_) / s, bestD = 1e9, prevDark = true;
        for (var Y = Ya; Y <= Yb; Y++) { var dk = dgF(X, Y) < strictF && dgF(X, Y + 1) < strictF && dgF(X, Y + 2) < strictF;
          if (dk && !prevDark && Math.abs(Y - est0) < bestD) { bestD = Math.abs(Y - est0); bottomF[X] = Y; } prevDark = dgF(X, Y) < strictF; }
      }
      // interpolate gaps (nearest at the ends)
      var lastI = -1;
      for (X = X0; X <= X1; X++) { if (!isNaN(bottomF[X])) { if (lastI < 0) for (var q0 = X0; q0 < X; q0++) bottomF[q0] = bottomF[X]; else for (q0 = lastI + 1; q0 < X; q0++) bottomF[q0] = bottomF[lastI] + (bottomF[X] - bottomF[lastI]) * (q0 - lastI) / (X - lastI); lastI = X; } }
      if (lastI >= 0) for (X = lastI + 1; X <= X1; X++) bottomF[X] = bottomF[lastI];
      var seg = medFilt1(bottomF.subarray(X0, X1 + 1), Math.max(2, Math.round(W / 300))); for (X = X0; X <= X1; X++) bottomF[X] = seg[X - X0];
      var cf = contactY / s; for (X = 0; X < W; X++) if (X < X0 || X > X1 || isNaN(bottomF[X])) bottomF[X] = cf;
    }
    prog(0.32, "Looking below the object");
    var zoneOn = !!obj && S.reflection !== false && (hasRefl || S.forceBelow), zone = new Uint8Array(N);
    if (zoneOn) for (x = 0; x < w; x++) { var zb = bottomF[clamp(Math.round((x + 0.5) / s), 0, W - 1)] * s; for (y = 0; y < h; y++) if (y >= zb) zone[y * w + x] = 1; }
    // local floor (opening for a dark floor, closing for a light one) + top-hat contrast for text / lines below the object
    var fr = Math.max(4, Math.round(w / 60)), flR = null, flG = null, flB = null, textZ = new Uint8Array(N), lineZ = new Int32Array(N), lineCols = [null], nText = 0, nLine = 0;
    if (zoneOn) {
      var fl = [R, Gc, B].map(function (Cc) { return boxBlur(minmax(minmax(Cc, w, h, fr, !dark), w, h, fr, dark), w, h, 3); });
      flR = fl[0]; flG = fl[1]; flB = fl[2];
      var tcore = new Uint8Array(N), lcore = new Uint8Array(N);
      for (k = 0; k < N; k++) { if (!zone[k]) continue; var Lf = 0.299 * flR[k] + 0.587 * flG[k] + 0.114 * flB[k], cc = dark ? L[k] - Lf : Lf - L[k];
        if (S.belowText !== false && cc > 70 && sat[k] < 70) tcore[k] = 1; else if (S.belowLines !== false && cc > 35 && sat[k] >= 70) lcore[k] = 1; }
      var T1 = comps(tcore, w, h), keepT = new Uint8Array(N);
      var okT = [0];
      for (c = 1; c <= T1.n; c++) { var tt = T1.st[c], bx = clamp(Math.round((tt.x0 + tt.x1) / 2 / s), 0, W - 1), gap = tt.y0 - bottomF[bx] * s;
        var ok = tt.n >= 3 && gap > 0.01 * h && (tt.y1 - tt.y0 + 1) <= 0.12 * h; okT.push(ok ? 1 : 0); if (ok) nText++; }
      for (k = 0; k < N; k++) if (T1.lab[k] && okT[T1.lab[k]]) keepT[k] = 1;
      textZ = dilateB(keepT, w, h, 2);
      var L1 = comps(lcore, w, h), okL = [0];
      for (c = 1; c <= L1.n; c++) { var q2 = L1.st[c], lw = q2.x1 - q2.x0 + 1, lh = q2.y1 - q2.y0 + 1; okL.push(lw >= 0.04 * w && lh <= Math.max(3, 0.015 * h) && lw / lh >= 10 ? 1 : 0); }
      var acc = {};
      for (k = 0; k < N; k++) { var lb = L1.lab[k]; if (lb && okL[lb]) { (acc[lb] = acc[lb] || [[], [], []]); acc[lb][0].push(R[k]); acc[lb][1].push(Gc[k]); acc[lb][2].push(B[k]); } }
      var idx = {}; Object.keys(acc).forEach(function (lb2) { idx[lb2] = lineCols.length; lineCols.push([median(acc[lb2][0]), median(acc[lb2][1]), median(acc[lb2][2])]); nLine++; });
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) { k = y * w + x; var l3 = L1.lab[k]; if (!(l3 && okL[l3])) continue;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -2; dx <= 2; dx++) { var yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w && zone[yy * w + xx]) lineZ[yy * w + xx] = idx[l3]; } }
    }
    prog(0.42, "Keeping the text and graphics");
    // graphics keep-zone outside the object (drops specks)
    var gz = new Uint8Array(N), nG = 0;
    if (S.mode !== "object") {
      var g0 = new Uint8Array(N); for (k = 0; k < N; k++) if (Db[k] > tol * 0.7 && !objMask[k] && !zone[k]) g0[k] = 1;
      var G1 = comps(g0, w, h), keepG = new Uint8Array(N), sp = Math.max(1, +S.speck || 3);
      function okG(t) { var edge = t.x0 <= 1 || t.y0 <= 1 || t.x1 >= w - 2 || t.y1 >= h - 2; return t.n >= sp && !(edge && t.n < 0.002 * N); }
      for (k = 0; k < N; k++) if (G1.lab[k] && okG(G1.st[G1.lab[k]])) keepG[k] = 1;
      for (c = 1; c <= G1.n; c++) if (okG(G1.st[c])) nG++;
      gz = dilateB(keepG, w, h, 2);
    }
    return { OH: H, bottomF: bottomF, w: w, h: h, s: s, bg: [bgR, bgG, bgB], bgc: bgc, dark: dark, bgType: bgType, busy: busy, noise: noise, tol: tol, objMask: objMask, obj: obj, box: box, bottom: bottom, contactY: contactY, hasRefl: hasRefl, zoneOn: zoneOn,
      floor: zoneOn ? [flR, flG, flB] : null, textZ: textZ, lineZ: lineZ, lineCols: lineCols, gz: gz, nText: nText, nLine: nLine, nG: nG, seed: seedInfo };
  }

  // ---------- render at any resolution ----------
  function render(I, W, H, A, S, prog) {
    var w = A.w, h = A.h, sx = w / W, sy = h / H, N = W * H, out = new Uint8ClampedArray(N * 4), tol = A.tol, t0 = tol * 0.7;
    var Dm = new Uint8Array(N), x, y, k;
    function bil(arr, fx, fy) { var x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0; x0 = clamp(x0, 0, w - 1); y0 = clamp(y0, 0, h - 1); var x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
      return (arr[y0 * w + x0] * (1 - ax) + arr[y0 * w + x1] * ax) * (1 - ay) + (arr[y1 * w + x0] * (1 - ax) + arr[y1 * w + x1] * ax) * ay; }
    // pass 1: distance to the background field
    var bgF = new Float32Array(N * 3);
    for (y = 0; y < H; y++) { var fy = (y + 0.5) * sy - 0.5; for (x = 0; x < W; x++) { var fx = (x + 0.5) * sx - 0.5, k3 = (y * W + x) * 3, o = (y * W + x) * 4;
      var br = bil(A.bg[0], fx, fy), bgg = bil(A.bg[1], fx, fy), bb = bil(A.bg[2], fx, fy); bgF[k3] = br; bgF[k3 + 1] = bgg; bgF[k3 + 2] = bb;
      Dm[y * W + x] = Math.min(255, Math.hypot(I[o] - br, I[o + 1] - bgg, I[o + 2] - bb)); }
      if ((y & 255) === 0) prog(0.45 + 0.15 * y / H, "Edges"); }
    var rr = Math.max(1, Math.round(W / 1000)), Dl = minmax(Dm, W, H, rr * 3, true, Uint8Array);
    // solid core = object mask shrunk 1 px (working scale); edge band = up to 1 px outside the mask, where the alpha comes from the
    // full-resolution contrast against the background (smooth, natural edge instead of the working-scale staircase)
    var objF = new Float32Array(w * h), objO = new Float32Array(w * h), ein = erodeB(A.objMask, w, h, 1), eout = dilateB(A.objMask, w, h, 1);
    for (k = 0; k < w * h; k++) { objF[k] = ein[k]; objO[k] = eout[k]; }
    var protect = (S.protect || []).map(hexRgb).filter(Boolean);
    var bRow = null; if (A.bottomF) { bRow = new Float32Array(W); var OWr = A.bottomF.length; for (x = 0; x < W; x++) bRow[x] = A.bottomF[clamp(Math.round((x + 0.5) * OWr / W - 0.5), 0, OWr - 1)] * H / A.OH; }
    prog(0.6, "Building the cutout");
    for (y = 0; y < H; y++) { var fy2 = (y + 0.5) * sy - 0.5, ys = clamp(Math.round(fy2), 0, h - 1);
      for (x = 0; x < W; x++) {
        var fx2 = (x + 0.5) * sx - 0.5, xs = clamp(Math.round(fx2), 0, w - 1), ks = ys * w + xs, p = y * W + x, o2 = p * 4, k3b = p * 3;
        var r = I[o2], g = I[o2 + 1], b = I[o2 + 2], a = 0, fr = r, fg = g, fb = b, ub = null;
        var bF = bRow ? bRow[x] : 1e9, below = y >= bF;
        var inZone = A.zoneOn && below;
        var m = A.obj && !below ? bil(objF, fx2, fy2) : 0, mo = A.obj && !below ? bil(objO, fx2, fy2) : 0;
        if (m >= 0.5) a = 1;
        else {
          if (mo > 0.02 && !inZone) { a = clamp((Dm[p] - tol * 0.3) / (tol * 2.5), 0, 1); ub = 0; }
          if (inZone) {
            if (A.textZ[ks]) { var flr = bil(A.floor[0], fx2, fy2), flg = bil(A.floor[1], fx2, fy2), flb = bil(A.floor[2], fx2, fy2), Lf = 0.299 * flr + 0.587 * flg + 0.114 * flb, Lp = 0.299 * r + 0.587 * g + 0.114 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
              var cc = A.dark ? Lp - Lf : Lf - Lp, at = clamp((cc - 8) / Math.max(A.dark ? 245 - Lf : Lf - 10, 60), 0, 1); if (sat > 110) at *= 0.3;
              if (at > a) { a = at; ub = [flr, flg, flb]; } }
            var li = A.lineZ[ks];
            if (li) { var lc = A.lineCols[li], f1 = bil(A.floor[0], fx2, fy2), f2 = bil(A.floor[1], fx2, fy2), f3 = bil(A.floor[2], fx2, fy2), dl = Math.hypot(lc[0] - f1, lc[1] - f2, lc[2] - f3), dp = Math.hypot(r - f1, g - f2, b - f3);
              // only pixels that look like the line colour (not just "brighter than the floor")
              var toward = ((r - f1) * (lc[0] - f1) + (g - f2) * (lc[1] - f2) + (b - f3) * (lc[2] - f3)) / Math.max(1, dl * dl), off = Math.hypot(r - (f1 + toward * (lc[0] - f1)), g - (f2 + toward * (lc[1] - f2)), b - (f3 + toward * (lc[2] - f3)));
              var al = clamp((toward - 0.12) / 0.7, 0, 1) * clamp(1 - (off - 25) / 40, 0, 1);
              if (al > a) { a = al; ub = "line"; fr = lc[0]; fg = lc[1]; fb = lc[2]; } }
          } else if (S.mode !== "object" && A.gz[ks]) {
            var ag = clamp((Dm[p] - t0) / Math.max(Dl[p] - t0, 40), 0, 1); if (ag > a) { a = ag; ub = 0; }
          }
        }
        if (protect.length && !inZone && a < 1) for (var q = 0; q < protect.length; q++) { var pc = protect[q], dd = Math.hypot(r - pc[0], g - pc[1], b - pc[2]); if (dd < 50) { var ap = 1 - Math.max(0, dd - 20) / 30; if (ap > a) { a = ap; ub = null; fr = r; fg = g; fb = b; } } }
        if (a > 0.003 && a < 0.985 && ub !== null && ub !== "line") { var u = ub === 0 ? [bgF[k3b], bgF[k3b + 1], bgF[k3b + 2]] : ub;
          fr = clamp(u[0] + (r - u[0]) / a, 0, 255); fg = clamp(u[1] + (g - u[1]) / a, 0, 255); fb = clamp(u[2] + (b - u[2]) / a, 0, 255); }
        out[o2] = fr; out[o2 + 1] = fg; out[o2 + 2] = fb; out[o2 + 3] = Math.round(a * 255);
      }
      if ((y & 127) === 0) prog(0.6 + 0.3 * y / H, "Building the cutout"); }
    // choke / grow
    var ch = Math.round(+S.choke || 0);
    if (ch) { var al8 = new Uint8Array(N); for (k = 0; k < N; k++) al8[k] = out[k * 4 + 3]; var f8 = minmax(al8, W, H, Math.abs(ch) * Math.max(1, Math.round(W / 1500)), ch < 0, Uint8Array);
      for (k = 0; k < N; k++) { out[k * 4 + 3] = f8[k]; if (ch < 0 && f8[k] > al8[k]) { out[k * 4] = I[k * 4]; out[k * 4 + 1] = I[k * 4 + 1]; out[k * 4 + 2] = I[k * 4 + 2]; } } }
    // boxes
    function boxes(list, keep) { (list || []).forEach(function (bx) { var x0 = clamp(Math.floor(bx.x0 * W), 0, W), x1 = clamp(Math.ceil(bx.x1 * W), 0, W), y0 = clamp(Math.floor(bx.y0 * H), 0, H), y1 = clamp(Math.ceil(bx.y1 * H), 0, H);
      for (var yy = y0; yy < y1; yy++) for (var xx = x0; xx < x1; xx++) { var o3 = (yy * W + xx) * 4; if (keep) { out[o3] = I[o3]; out[o3 + 1] = I[o3 + 1]; out[o3 + 2] = I[o3 + 2]; out[o3 + 3] = 255; } else out[o3 + 3] = 0; } }); }
    boxes(S.erase, false); boxes(S.keep, true);
    // brush strokes (normalised coords; radius as a fraction of the long side), soft 1.5 px edge
    (S.strokes || []).forEach(function (st) {
      var rad = Math.max(1, st.r * Math.max(W, H)), pts = st.pts || [], keep = st.t === "keep";
      function stamp(cx, cy) { var x0 = Math.max(0, Math.floor(cx - rad - 2)), x1 = Math.min(W - 1, Math.ceil(cx + rad + 2)), y0 = Math.max(0, Math.floor(cy - rad - 2)), y1 = Math.min(H - 1, Math.ceil(cy + rad + 2));
        for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) { var d = Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy), cov = clamp(rad + 0.75 - d, 0, 1.5) / 1.5; if (cov <= 0) continue; var o4 = (yy * W + xx) * 4;
          if (keep) { var na = Math.max(out[o4 + 3], cov * 255); if (na > out[o4 + 3]) { out[o4] = I[o4]; out[o4 + 1] = I[o4 + 1]; out[o4 + 2] = I[o4 + 2]; out[o4 + 3] = na; } }
          else out[o4 + 3] = Math.round(out[o4 + 3] * (1 - cov)); } }
      for (var i = 0; i < pts.length; i++) { var px = pts[i][0] * W, py = pts[i][1] * H; if (i === 0) { stamp(px, py); continue; } var qx = pts[i - 1][0] * W, qy = pts[i - 1][1] * H, dist = Math.hypot(px - qx, py - qy), n = Math.max(1, Math.ceil(dist / Math.max(1, rad * 0.35)));
        for (var j = 1; j <= n; j++) stamp(qx + (px - qx) * j / n, qy + (py - qy) * j / n); }
    });
    return out;
  }

  var ORIG = null, OW = 0, OH = 0, CACHE = { key: "", A: null }, PREV = { side: 0, buf: null, w: 0, h: 0 };
  function aKey(S) { return JSON.stringify([S.mode, S.tol, S.reflection, S.forceBelow, S.belowText, S.belowLines, S.speck, S.objectBox]); }
  function run(S, maxSide, prog) {
    S = Object.assign({}, DEF, S || {});
    var key = aKey(S), A = CACHE.key === key ? CACHE.A : null;
    if (!A) { A = analyze(ORIG, OW, OH, S, prog); CACHE = { key: key, A: A }; }
    if (typeof DEBUG_CUT !== "undefined") globalThis.__A = A;
    var W = OW, H = OH, I = ORIG;
    if (maxSide && Math.max(OW, OH) > maxSide) { var f = maxSide / Math.max(OW, OH); W = Math.max(1, Math.round(OW * f)); H = Math.max(1, Math.round(OH * f));
      if (PREV.side !== maxSide) { PREV = { side: maxSide, buf: resampleRGBA(ORIG, OW, OH, W, H), w: W, h: H }; } I = PREV.buf; }
    var out = render(I, W, H, A, S, prog);
    var info = { bg: "#" + A.bgc.map(function (v) { return ("0" + Math.round(v).toString(16)).slice(-2); }).join(""), bgType: A.bgType, busy: A.busy, tol: Math.round(A.tol),
      object: A.obj ? { x0: A.obj.x0 / A.w, y0: A.obj.y0 / A.h, x1: (A.obj.x1 + 1) / A.w, y1: (A.obj.y1 + 1) / A.h } : null, seed: A.seed,
      reflection: A.zoneOn, contact: A.contactY > 0 ? A.contactY / A.h : null, text: A.nText, lines: A.nLine, graphics: A.nG };
    return { w: W, h: H, buf: out, info: info };
  }
  G.TeeCutout = { run: run, load: function (buf, w, h) { ORIG = buf; OW = w; OH = h; CACHE = { key: "", A: null }; PREV = { side: 0 }; }, DEF: DEF };
  if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined" && typeof module === "undefined") {
    self.onmessage = function (e) {
      var m = e.data || {};
      try {
        if (m.cmd === "load") { G.TeeCutout.load(new Uint8ClampedArray(m.buf), m.w, m.h); self.postMessage({ type: "loaded", w: m.w, h: m.h }); return; }
        if (m.cmd === "run") {
          if (!ORIG) throw new Error("no image loaded");
          var last = 0, r = run(m.settings, m.maxSide, function (p, label) { var now = Date.now(); if (now - last > 120) { last = now; self.postMessage({ type: "progress", id: m.id, p: p, label: label }); } });
          self.postMessage({ type: "done", id: m.id, w: r.w, h: r.h, buf: r.buf.buffer, info: r.info, full: !m.maxSide || Math.max(OW, OH) <= m.maxSide }, [r.buf.buffer]);
        }
      } catch (err) { self.postMessage({ type: "error", id: m.id, error: String(err && err.message || err) }); }
    };
  }
  if (typeof module !== "undefined") module.exports = G.TeeCutout;
})(typeof self !== "undefined" ? self : this);
