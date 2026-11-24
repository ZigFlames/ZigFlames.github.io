/* Negative Prompt add-on (v20261124a) — Porn Tags · XXX / Porn Tag Library, Platform Looks, Prompt Output.
 * Free, on-device. Zig's own words always override chip defaults.
 * Locked safety group cannot be switched off: adults 21+ (prefer 25+), never "teen" in positives.
 * Wired into generate: Venice negative_prompt, Grok Avoid: (after the 21+ screen). Copy gets a Negative prompt line.
 */
(function () {
  "use strict";
  var V = "20261124a";
  var KEY = "pm.looks.neg.v1";
  var CUSTOM_MAX = 1500;
  var SAFETY = [
    "child", "minor", "teen", "young-looking", "childlike", "underage",
    "school uniform", "real person", "celebrity likeness", "trademarked logos"
  ];
  var GROUPS = [
    { id: "anatomy", label: "Anatomy", terms: [
      "extra fingers", "extra limbs", "fused fingers", "deformed hands", "bad anatomy",
      "distorted genitals", "malformed nipples", "extra nipples", "mutated body"
    ] },
    { id: "face", label: "Face / beauty", terms: [
      "missing teeth", "chipped teeth", "crooked teeth", "gaunt cheeks", "hollow cheeks",
      "dead eyes", "bored expression", "cross-eyed", "asymmetric face", "rough skin",
      "clone faces", "same face repeated"
    ] },
    { id: "quality", label: "Quality", terms: [
      "blurry", "lowres", "jpeg artifacts", "oversaturated", "plastic skin", "airbrushed",
      "overly retouched", "watermark", "text", "logo", "signature", "cartoon", "3D render"
    ] },
    { id: "comp", label: "Composition", terms: [
      "background people", "crowd", "clutter", "cropped head", "out of frame"
    ] },
    { id: "vibe", label: "Vibe killers", terms: [
      "modest clothing", "family-friendly", "joyful group fitness", "overly polished",
      "static clean studio energy"
    ] }
  ];
  var PRESETS = [
    { id: "photoreal", label: "Photoreal Clean", on: ["quality", "face"] },
    { id: "anatomy", label: "Anatomy Fix", on: ["anatomy"] },
    { id: "beauty", label: "Beauty Fix", on: ["face"] },
    { id: "maxheat", label: "Max Heat", on: ["anatomy", "face", "quality", "comp", "vibe"] }
  ];
  // Defaults match earlier Platform Looks beauty / anatomy / no-crowd work; vibe on for the porn studio.
  var DEFAULT_ON = { anatomy: true, face: true, quality: true, comp: true, vibe: true };

  var S = { on: Object.assign({}, DEFAULT_ON), off: {}, custom: "" };
  var STYLE_ONCE = false;

  function load() {
    try {
      var j = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!j || typeof j !== "object") return;
      if (j.on && typeof j.on === "object") GROUPS.forEach(function (g) { if (typeof j.on[g.id] === "boolean") S.on[g.id] = j.on[g.id]; });
      if (j.off && typeof j.off === "object") S.off = j.off;
      if (typeof j.custom === "string") S.custom = j.custom.slice(0, CUSTOM_MAX);
    } catch (e) {}
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ on: S.on, off: S.off, custom: S.custom })); } catch (e) {}
  }
  load();

  function norm(t) { return String(t || "").replace(/\s+/g, " ").trim(); }
  function low(t) { return norm(t).toLowerCase(); }
  function uniq(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (t) {
      t = norm(t); if (!t) return;
      var k = t.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1; out.push(t);
    });
    return out;
  }
  function splitTerms(s) {
    return String(s || "").split(/,+/).map(norm).filter(Boolean);
  }
  function chipOn(groupId, term) {
    if (!S.on[groupId]) return false;
    return S.off[groupId + ":" + low(term)] !== true;
  }
  function setChip(groupId, term, on) {
    var k = groupId + ":" + low(term);
    if (on) delete S.off[k];
    else S.off[k] = true;
  }
  function setGroup(g, on) {
    S.on[g.id] = !!on;
    g.terms.forEach(function (t) { if (on) setChip(g.id, t, true); });
  }
  function selectedTerms() {
    var out = [];
    GROUPS.forEach(function (g) {
      g.terms.forEach(function (t) { if (chipOn(g.id, t)) out.push(t); });
    });
    return out;
  }
  // Safety first (never truncated), then chips, then Zig's own words (always included, override by coming last).
  function qualityNeg() {
    try {
      var j = JSON.parse(localStorage.getItem("flux-character-builder:draft") || "{}");
      if (Array.isArray(j.negativePrompt) && j.negativePrompt.length) return j.negativePrompt;
    } catch (e) {}
    return [];
  }
  // Face Lift hooks: Pro Shoot adds anti-grain / anti-flash negatives; a crowd scene (Runway Strut) drops the anti-crowd chips.
  var CROWD_NEG = /\b(crowd|background people|audience|spectators|onlookers|bystanders|extra people)\b/i;
  function faceLiftNeg() { try { return (window.PMFaceLift && window.PMFaceLift.negExtra()) || []; } catch (e) { return []; } }
  function crowdOk() { try { return !!(window.PMFaceLift && window.PMFaceLift.allowCrowd()); } catch (e) { return false; } }
  function text() {
    var own = splitTerms(S.custom), list = selectedTerms().concat(qualityNeg(), faceLiftNeg());
    if (crowdOk()) list = list.filter(function (t) { return !CROWD_NEG.test(t); });
    return uniq(own.concat(SAFETY).concat(list)).join(", ");
  }
  function applyPreset(id) {
    var p = PRESETS.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    GROUPS.forEach(function (g) {
      var on = p.on.indexOf(g.id) >= 0;
      S.on[g.id] = on;
      g.terms.forEach(function (t) { setChip(g.id, t, true); });
    });
    save();
  }
  function randomize() {
    GROUPS.forEach(function (g) {
      var any = false;
      g.terms.forEach(function (t) {
        var on = Math.random() < 0.55;
        setChip(g.id, t, on);
        if (on) any = true;
      });
      S.on[g.id] = any;
    });
    if (!selectedTerms().length) applyPreset("photoreal");
    else save();
  }

  // Pull a Negative prompt / Avoid / --no list out of a full prompt so generate never
  // sends "teen" / "child" / "real person" as positive text (the worker would refuse it).
  function split(raw) {
    var t = String(raw || ""), parts = [];
    t = t.replace(/(?:^|\n)\s*Negative\s*prompt:\s*([^\n]+)/gi, function (_, n) { parts.push(n); return "\n"; });
    t = t.replace(/\bNegative\s*prompt:\s*([^\n]+)/gi, function (_, n) { parts.push(n); return " "; });
    t = t.replace(/\bAvoid:\s*([^.]+)\.?/gi, function (_, n) { parts.push(n); return " "; });
    t = t.replace(/(?:^|\s)--no\s+(.+?)(?=\s+--[a-z]|$)/gi, function (_, n) { parts.push(n); return " "; });
    t = t.replace(/\s{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return { prompt: t, negative: uniq(parts.reduce(function (a, s) { return a.concat(splitTerms(s)); }, [])).join(", ") };
  }
  function pack(prompt, extra) {
    var sp = split(prompt);
    var neg = uniq(SAFETY.concat(splitTerms(text()), splitTerms(sp.negative), splitTerms(extra))).join(", ");
    return { prompt: sp.prompt, negative: neg };
  }
  function mergeNo(params) {
    var p = String(params || "").trim(), add = text();
    if (!add) return p;
    var have = "";
    var m = p.match(/--no\s+([\s\S]*)$/i);
    if (m) have = m[1];
    var extra = uniq(splitTerms(add)).filter(function (t) { return have.toLowerCase().indexOf(t.toLowerCase()) < 0; });
    if (!extra.length) return p;
    if (m) return p.replace(/[,\s]+$/, "") + ", " + extra.join(", ");
    return (p ? p + " " : "") + "--no " + extra.join(", ");
  }
  function line() {
    var n = text();
    return n ? "Negative prompt: " + n : "";
  }
  function withBlock(s) {
    s = String(s || "").replace(/\s+$/, "");
    var n = line();
    if (!n) return s;
    if (/^PROMPT:\s*/i.test(s) || /\nNEGATIVE PROMPT:\s*/i.test(s)) {
      if (/\nNEGATIVE PROMPT:\s*/i.test(s)) return s.replace(/\nNEGATIVE PROMPT:\s*[\s\S]*$/i, "\n\nNEGATIVE PROMPT:\n" + text());
      return s + "\n\nNEGATIVE PROMPT:\n" + text();
    }
    if (/\bNegative\s*prompt:/i.test(s)) return s.replace(/(^|\n)\s*Negative\s*prompt:\s*[\s\S]*$/i, "\n" + n);
    if (!s.trim()) return n;
    // Don't hitch a ride on short copies (hashtags, labels, toasts).
    if (s.length < 80 && !/\b(adult 21\+|Negative prompt:|--ar\b|--no\b|PROMPT:)/i.test(s)) return s;
    if (/^https?:\/\//i.test(s.trim()) || /^\s*[\{\[]/.test(s)) return s;
    return s + "\n" + n;
  }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === "on") Object.keys(v).forEach(function (ev) { e.addEventListener(ev, v[ev]); });
      else if (k === "text") e.textContent = v;
      else if (k === "cls") e.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
      else e.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c == null || c === false) return; e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function css() {
    if (STYLE_ONCE) return;
    STYLE_ONCE = true;
    var el = document.createElement("style");
    el.id = "pm-neg-css";
    el.textContent = "" +
      ".pmn{margin-top:12px;padding:12px;border-radius:12px;border:1px solid rgba(248,113,113,.35);background:rgba(127,29,29,.12)}" +
      ".pmn-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px}" +
      ".pmn-title{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#fca5a5}" +
      ".pmn-free{display:inline-block;margin-left:8px;padding:1px 6px;border-radius:999px;border:1px solid rgba(74,222,128,.55);color:#86efac;font-size:9px;letter-spacing:.12em;vertical-align:1px}" +
      ".pmn-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}" +
      ".pmn-g{margin-top:8px}" +
      ".pmn-gl{font-family:ui-monospace,Menlo,monospace;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#94a3b8;margin-right:4px}" +
      ".pmn-chip{flex:0 0 auto;min-height:44px;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#cbd5e1;font-family:ui-monospace,Menlo,monospace;font-size:11px;letter-spacing:.04em;cursor:pointer;touch-action:manipulation;white-space:nowrap}" +
      ".pmn-chip.on{border-color:#f87171;color:#fff;background:rgba(248,113,113,.16)}" +
      ".pmn-chip.lock{opacity:.9;cursor:not-allowed;border-color:rgba(251,191,36,.55);color:#fde68a;background:rgba(251,191,36,.1)}" +
      ".pmn-btn{min-height:44px;padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#e2e8f0;font-size:12px;font-weight:600;cursor:pointer;touch-action:manipulation}" +
      ".pmn-btn:hover{background:rgba(255,255,255,.1)}" +
      ".pmn-btn.on{border-color:#f87171;background:rgba(248,113,113,.16)}" +
      ".pmn-ta{width:100%;min-height:72px;margin-top:8px;font-size:16px;line-height:1.4;padding:10px 12px;border-radius:8px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.14);color:#f1f5f9;outline:none;resize:vertical;-webkit-text-size-adjust:100%}" +
      ".pmn-ta:focus{border-color:#f87171}" +
      ".pmn-out{white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.5;color:#fecaca;background:rgba(0,0,0,.4);border:1px solid rgba(248,113,113,.28);border-radius:8px;padding:10px;margin-top:8px}" +
      ".pmn-hint{margin-top:6px;font-size:11px;color:#94a3b8;line-height:1.4}";
    document.head.appendChild(el);
  }

  function mount(parent, opts) {
    if (!parent) return;
    css();
    opts = opts || {};
    var root = h("div", { cls: "pmn", "data-pm": "look-neg" });
    var out = h("div", { cls: "pmn-out", "data-pm": "look-neg-combined" });
    var ta = h("textarea", { cls: "pmn-ta", "data-pm": "look-neg-custom", maxlength: String(CUSTOM_MAX),
      placeholder: "Your extra negatives (your words always win)\u2026", "aria-label": "Custom negative prompt",
      style: { fontSize: "16px" } });
    ta.value = S.custom;
    var tmr = null;
    function fire() { if (opts.onChange) try { opts.onChange(text()); } catch (e) {} }
    function paint() {
      out.textContent = line() || "Negative prompt: (safety only will still apply)";
      Array.prototype.slice.call(root.querySelectorAll("[data-neg-chip]")).forEach(function (b) {
        var g = b.getAttribute("data-neg-g"), t = b.getAttribute("data-neg-t");
        if (g === "safety") return;
        if (t) b.classList.toggle("on", chipOn(g, t));
        else b.classList.toggle("on", !!S.on[g]);
      });
    }
    function bump() { save(); paint(); fire(); }

    var head = h("div", { cls: "pmn-head" }, [
      h("span", { cls: "pmn-title" }, ["Negative Prompt", h("span", { cls: "pmn-free", text: "Free" })]),
      h("div", { cls: "pmn-row" }, [
        h("button", { cls: "pmn-btn", type: "button", "data-pm": "look-neg-random", title: "Randomize the optional chip groups (safety stays on)",
          text: "\ud83c\udfb2 Random", on: { click: function () { randomize(); paint(); fire(); } } }),
        h("button", { cls: "pmn-btn", type: "button", "data-pm": "look-neg-copy", title: "Copy just the negative string",
          text: "Copy negative", on: { click: function () {
            var n = text(), btn = this;
            function ok() { var old = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = old; }, 1400); if (opts.toast) opts.toast("Negative copied", ""); }
            if (opts.copyText) { opts.copyText(n, ok); return; }
            if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(n).then(ok).catch(fb); return; }
            fb();
            function fb() { try { var ta2 = document.createElement("textarea"); ta2.value = n; ta2.setAttribute("readonly", ""); ta2.style.cssText = "position:fixed;left:-9999px;top:0;font-size:16px"; document.body.appendChild(ta2); ta2.select(); document.execCommand("copy"); document.body.removeChild(ta2); ok(); } catch (e) {} }
          } } })
      ])
    ]);
    root.appendChild(head);

    var pr = h("div", { cls: "pmn-row", style: { marginBottom: "4px" } }, [h("span", { cls: "pmn-gl", text: "Presets" })]);
    PRESETS.forEach(function (p) {
      pr.appendChild(h("button", { cls: "pmn-btn", type: "button", "data-pm": "look-neg-preset-" + p.id, text: p.label,
        on: { click: function () { applyPreset(p.id); paint(); fire(); } } }));
    });
    root.appendChild(pr);

    GROUPS.forEach(function (g) {
      var row = h("div", { cls: "pmn-row pmn-g", "data-pm": "look-neg-group-" + g.id }, [
        h("button", { cls: "pmn-chip", type: "button", "data-neg-chip": "", "data-neg-g": g.id,
          title: "Toggle the whole " + g.label + " group", text: g.label,
          on: { click: function () { setGroup(g, !S.on[g.id]); bump(); } } })
      ]);
      g.terms.forEach(function (t) {
        row.appendChild(h("button", { cls: "pmn-chip", type: "button", "data-neg-chip": "", "data-neg-g": g.id, "data-neg-t": t,
          "aria-pressed": chipOn(g.id, t) ? "true" : "false", text: t,
          on: { click: function () {
            if (!S.on[g.id]) { S.on[g.id] = true; g.terms.forEach(function (x) { setChip(g.id, x, x === t); }); }
            else setChip(g.id, t, !chipOn(g.id, t));
            if (!g.terms.some(function (x) { return chipOn(g.id, x); })) S.on[g.id] = false;
            bump();
          } } }));
      });
      root.appendChild(row);
    });

    var safeRow = h("div", { cls: "pmn-row pmn-g", "data-pm": "look-neg-group-safety" }, [
      h("span", { cls: "pmn-gl", text: "Safety \u00b7 always on \u00b7 21+" })
    ]);
    SAFETY.forEach(function (t) {
      safeRow.appendChild(h("button", { cls: "pmn-chip lock", type: "button", disabled: "disabled", "data-neg-chip": "", "data-neg-g": "safety", "data-neg-t": t,
        title: "Locked \u2014 adults 21+ (prefer 25+). Cannot be switched off.", text: "\ud83d\udd12 " + t }));
    });
    root.appendChild(safeRow);

    ta.addEventListener("input", function () {
      S.custom = ta.value.slice(0, CUSTOM_MAX);
      save(); paint();
      clearTimeout(tmr); tmr = setTimeout(fire, 200);
    });
    root.appendChild(ta);
    root.appendChild(out);
    root.appendChild(h("div", { cls: "pmn-hint", text: "Shown on copy as Negative prompt: …. Venice gets a real negative_prompt (Free). Grok has no negative field — the worker adds Avoid: after the 21+ screen. Locked safety stays on." }));
    paint();
    parent.appendChild(root);
    return root;
  }

  function findHost(title) {
    var hs = document.querySelectorAll("h1");
    for (var i = 0; i < hs.length; i++) {
      if ((hs[i].textContent || "").trim() !== title) continue;
      var box = hs[i].parentElement;
      for (var u = 0; u < 6 && box; u++) {
        var kids = box.children;
        for (var k = 0; k < kids.length; k++) {
          if (/\bspace-y-0\b/.test(kids[k].className || "")) return kids[k];
        }
        var q = box.querySelector(":scope > .space-y-0");
        if (q) return q;
        box = box.parentElement;
      }
    }
    return null;
  }
  function autoMount() {
    var porn = findHost("Porn Tag Library");
    if (porn && !porn.querySelector("[data-pm=look-neg], [data-pm=porn-negatives]")) {
      var hold = document.createElement("div");
      hold.setAttribute("data-pm", "porn-negatives");
      hold.style.margin = "0 0 1.25rem";
      porn.insertBefore(hold, porn.firstChild);
      mount(hold, {});
    }
    var out = findHost("Prompt Output");
    if (out && !out.querySelector("[data-pm=look-neg], [data-pm=porn-negatives-output]")) {
      var hold2 = document.createElement("div");
      hold2.setAttribute("data-pm", "porn-negatives-output");
      hold2.style.margin = "0 0 1rem";
      out.insertBefore(hold2, out.firstChild);
      mount(hold2, {});
    }
  }

  function hookFetch() {
    if (window.__pmNegFetchHooked) return;
    window.__pmNegFetchHooked = true;
    var orig = window.fetch;
    window.fetch = function (input, init) {
      try {
        var url = typeof input === "string" ? input : (input && input.url) || "";
        var ep = "";
        try { ep = localStorage.getItem("pm_ai_endpoint") || ""; } catch (e) {}
        ep = ep || window.PM_AI_ENDPOINT || "https://zigflames-ai.zigflames.workers.dev";
        if (init && typeof init.body === "string" && /POST/i.test(init.method || "GET") && (String(url).indexOf(ep) !== -1 || /zigflames-ai|[.]workers[.]dev/i.test(String(url)))) {
          var body = JSON.parse(init.body);
          if (body && (body.action === "image" || body.action === "video" || body.action === "studio_render")) {
            var neg = text();
            if (neg) {
              var have = String(body.negative_prompt || body.negativePrompt || "").trim();
              body.negative_prompt = have ? uniq(splitTerms(have).concat(splitTerms(neg))).join(", ") : neg;
              body.negativePrompt = body.negative_prompt;
              init = Object.assign({}, init, { body: JSON.stringify(body) });
            }
          }
        }
      } catch (e) {}
      // "use strict": arguments[] does NOT follow the reassigned init, so pass init explicitly (the negative used to be dropped here).
      return init === undefined ? orig.call(this, input) : orig.call(this, input, init);
    };
  }
  function hookClipboard() {
    if (window.__pmNegClipHooked) return;
    window.__pmNegClipHooked = true;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var orig = navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText = function (t) { return orig(withBlock(t)); };
      }
    } catch (e) {}
    try {
      var OrigBlob = window.Blob;
      window.Blob = function (parts, opts) {
        try {
          if (opts && /text\/plain/i.test(opts.type || "") && parts && parts.length === 1 && typeof parts[0] === "string" && /NEGATIVE PROMPT:|Negative prompt:/i.test(parts[0])) {
            parts = [withBlock(parts[0])];
          }
        } catch (e) {}
        return new OrigBlob(parts, opts);
      };
      window.Blob.prototype = OrigBlob.prototype;
    } catch (e2) {}
  }
  function start() {
    hookFetch();
    hookClipboard();
    css();
    autoMount();
    try {
      var mo = new MutationObserver(function () { autoMount(); });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}
    window.addEventListener("pm:clear-all", function () {
      S = { on: Object.assign({}, DEFAULT_ON), off: {}, custom: "" };
      save();
      try { window.dispatchEvent(new CustomEvent("pm-negatives-change", { detail: { text: text() } })); } catch (e2) {}
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();

  window.PMNegatives = {
    version: V, KEY: KEY, SAFETY: SAFETY, GROUPS: GROUPS, PRESETS: PRESETS,
    text: text, line: line, block: line, blockLine: line, withBlock: withBlock,
    split: split, pack: pack, mergeNo: mergeNo, merge: mergeNo,
    load: load, save: save, mount: mount, randomize: randomize, applyPreset: applyPreset
  };
})();
