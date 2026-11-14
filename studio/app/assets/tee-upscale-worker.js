/* T-Shirt Studio AI Upscale worker (v20261114a; first version v20261110c2).
   Runs ESRGAN-slim (UpscalerJS's free model, TensorFlow.js) OFF the main thread so the page never freezes.
   Backend: WebGL (via OffscreenCanvas inside this worker) when available, otherwise WASM, otherwise CPU.
   Works tile by tile and yields between tiles, so Cancel is handled right away and the page gets progress after every tile.
   v20261114a: each AI tile (×F) is resampled straight into the TARGET size (tw × th, e.g. exactly 300 PPI at the print width), so a
   big photo (2–3K px wide) no longer needs a giant ×F buffer — that is what made the page refuse to start the AI on big photos.
   The input tensor is built per tile (no full-image float copy). Alpha is carried over with a smooth (bilinear) resample.
   Messages in : {cmd:"run", w, h, buf (RGBA ArrayBuffer), factor, patch, pad, tw, th}  ·  {cmd:"cancel"}
   Messages out: {type:"backend"} {type:"model"} {type:"est"} {type:"progress"} {type:"done", w, h, buf} {type:"error"} */
var TF = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.11.0/dist/tf.min.js";
var WASM = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@4.11.0/dist/";
var MODEL = "https://cdn.jsdelivr.net/npm/@upscalerjs/esrgan-slim@1.0.0/models/x{F}/model.json";
var cancelled = false;
function post(m, t) { self.postMessage(m, t || []); }
function yieldNow() { return new Promise(function (r) { setTimeout(r, 0); }); }
async function pickBackend() {
  try { importScripts(TF); } catch (e) { throw new Error("couldn't download TensorFlow.js (" + (e && e.message || e) + ")"); }
  var tf = self.tf, tried = [];
  if (typeof OffscreenCanvas !== "undefined") {
    try { if (await tf.setBackend("webgl")) { await tf.ready(); var gl = tf.backend().gpgpu && tf.backend().gpgpu.gl, r = ""; try { var ext = gl && gl.getExtension("WEBGL_debug_renderer_info"); r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ""; } catch (e) {} return { name: "webgl", gpu: !/swiftshader|llvmpipe|software|basic render/i.test(r), renderer: r }; } } catch (e) { tried.push("webgl: " + e.message); }
  }
  try { importScripts(WASM + "tf-backend-wasm.min.js"); tf.wasm.setWasmPaths(WASM); if (await tf.setBackend("wasm")) { await tf.ready(); return { name: "wasm", gpu: false }; } } catch (e) { tried.push("wasm: " + e.message); }
  await tf.setBackend("cpu"); await tf.ready(); return { name: "cpu", gpu: false, tried: tried };
}
self.onmessage = async function (ev) {
  var m = ev.data || {};
  if (m.cmd === "cancel") { cancelled = true; return; }
  if (m.cmd !== "run") return;
  cancelled = false;
  var model = null;
  try {
    var be = await pickBackend(); post({ type: "backend", backend: be });
    var tf = self.tf, F = m.factor === 4 ? 4 : 2;
    try { model = await tf.loadLayersModel(MODEL.replace("{F}", F)); } catch (e) { throw new Error("couldn't download the AI model (" + (e && e.message || e) + ")"); }
    post({ type: "model" });
    var W = m.w, H = m.h, src = new Uint8ClampedArray(m.buf), P = m.patch || 128, PAD = m.pad || 8;
    var OW = Math.max(1, Math.round(m.tw || W * F)), OH = Math.max(1, Math.round(m.th || H * F)), sx = OW / W, sy = OH / H; // target scale (≤ F)
    var out = new Uint8ClampedArray(OW * OH * 4);
    var cols = Math.ceil(W / P), rows = Math.ceil(H / P), total = cols * rows, done = 0, t0 = Date.now();
    for (var ty = 0; ty < rows; ty++) for (var tx = 0; tx < cols; tx++) {
      if (cancelled) { model.dispose(); post({ type: "error", cancelled: true, error: "cancelled" }); return; }
      var x0 = tx * P, y0 = ty * P, x1 = Math.min(W, x0 + P), y1 = Math.min(H, y0 + P);
      var px0 = Math.max(0, x0 - PAD), py0 = Math.max(0, y0 - PAD), px1 = Math.min(W, x1 + PAD), py1 = Math.min(H, y1 + PAD), pw = px1 - px0, ph = py1 - py0;
      var ts = Date.now(), rgb = new Float32Array(pw * ph * 3), k = 0;
      for (var yy = py0; yy < py1; yy++) for (var xx = px0, si = (yy * W + px0) * 4; xx < px1; xx++, si += 4) { rgb[k++] = src[si]; rgb[k++] = src[si + 1]; rgb[k++] = src[si + 2]; }
      var res = tf.tidy(function () { return model.predict(tf.tensor3d(rgb, [ph, pw, 3]).expandDims(0)).clipByValue(0, 255).squeeze(); });
      var d = await res.data(); res.dispose(); rgb = null;
      // resample this tile's ×F result into the target-size region it owns (bilinear; target scale is ≤ F so this only shrinks)
      var tw = pw * F, th = ph * F, X0 = Math.round(x0 * sx), X1 = x1 >= W ? OW : Math.round(x1 * sx), Y0 = Math.round(y0 * sy), Y1 = y1 >= H ? OH : Math.round(y1 * sy);
      for (var Y = Y0; Y < Y1; Y++) {
        var syS = (Y + 0.5) / sy - 0.5, fy = (Y + 0.5) * F / sy - 0.5 - py0 * F; if (fy < 0) fy = 0; if (fy > th - 1) fy = th - 1;
        var iy = Math.floor(fy), iy1 = Math.min(th - 1, iy + 1), wy = fy - iy;
        var ay = syS < 0 ? 0 : syS > H - 1 ? H - 1 : syS, ay0 = Math.floor(ay), ay1 = Math.min(H - 1, ay0 + 1), way = ay - ay0;
        for (var X = X0, di = (Y * OW + X0) * 4; X < X1; X++, di += 4) {
          var fx = (X + 0.5) * F / sx - 0.5 - px0 * F; if (fx < 0) fx = 0; if (fx > tw - 1) fx = tw - 1;
          var ix = Math.floor(fx), ix1 = Math.min(tw - 1, ix + 1), wx = fx - ix;
          var a00 = (iy * tw + ix) * 3, a01 = (iy * tw + ix1) * 3, a10 = (iy1 * tw + ix) * 3, a11 = (iy1 * tw + ix1) * 3;
          for (var c = 0; c < 3; c++) out[di + c] = (d[a00 + c] * (1 - wx) + d[a01 + c] * wx) * (1 - wy) + (d[a10 + c] * (1 - wx) + d[a11 + c] * wx) * wy;
          var sxS = (X + 0.5) / sx - 0.5, ax = sxS < 0 ? 0 : sxS > W - 1 ? W - 1 : sxS, ax0 = Math.floor(ax), ax1 = Math.min(W - 1, ax0 + 1), wax = ax - ax0;
          out[di + 3] = (src[(ay0 * W + ax0) * 4 + 3] * (1 - wax) + src[(ay0 * W + ax1) * 4 + 3] * wax) * (1 - way) + (src[(ay1 * W + ax0) * 4 + 3] * (1 - wax) + src[(ay1 * W + ax1) * 4 + 3] * wax) * way;
        }
      }
      done++;
      var ms = Date.now() - ts;
      // estimate from the 2nd tile (the 1st one includes GPU shader compile time, which made estimates far too pessimistic)
      if (done === Math.min(2, total)) post({ type: "est", msPerTile: ms, total: total, sec: Math.round(ms * (total - done) / 1000) });
      var el = Date.now() - t0; post({ type: "progress", done: done, total: total, tileMs: ms, left: Math.round(el / done * (total - done) / 1000) });
      await yieldNow(); // let Cancel in, and keep progress flowing
    }
    model.dispose();
    post({ type: "done", w: OW, h: OH, buf: out.buffer, secs: Math.round((Date.now() - t0) / 1000), backend: be.name }, [out.buffer]);
  } catch (e) { try { if (model) model.dispose(); } catch (e2) {} post({ type: "error", error: String(e && e.message || e) }); }
};
