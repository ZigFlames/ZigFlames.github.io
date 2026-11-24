/* Face Lift + Pro Shoot Override add-on (v20261124b) — Platform Looks, Porn Tags · XXX / Porn Tag Library, Prompt Output,
 * Builder prompt, AI Studio generate. Free, on-device, no AI cost. Settings persist in localStorage (pm.facelift.v1).
 * Face Dice rolls a distinct adult face (25-40) and avoids the last few faces. Toggles add beauty/quality wording.
 * Pro Shoot Override (global): pro DSLR / telephoto / bokeh / bright diffused light / clean 4K, no film grain; it wins over
 * the machine's default camera / lighting / grain wording, never over words Zig typed. Runway Strut = optional scene preset.
 * Zig's typed words always win: if the prompt already names hair, eyes, heritage, makeup, expression or age, Face Lift skips that part.
 * Safety locked: adult women only, 25+ in our wording (21+ floor), never "teen" / "young" / "girl" as an age cue,
 * no real person / celebrity likeness, no trademarks.
 */
(function () {
  "use strict";
  var V = "20261124b", KEY = "pm.facelift.v1", HIST_N = 8;
  function rnd() { try { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { return Math.random(); } }
  function pick(a, avoid) { var p = (a || []).filter(function (x) { return !avoid || avoid.indexOf(x) < 0; }); if (!p.length) p = a || []; return p[Math.floor(rnd() * p.length)]; }

  // ---------- pools (beauty-safe: no gaunt / hollow / tooth-defect / youth wording) ----------
  var POOL = {
    faceShape: ["soft oval face", "heart-shaped face", "diamond face with high cheekbones", "long oval face", "softly square face", "round face with full cheeks",
      "classic oval face", "sculpted heart face with a delicate chin", "elegant oblong face", "broad oval face", "soft diamond face", "wide heart face"],
    eyeShape: ["almond-shaped eyes with a positive canthal tilt", "upturned cat-like eyes", "wide-set almond eyes", "hooded almond eyes", "large round doe eyes",
      "deep-set eyes with a soft crease", "monolid almond eyes", "sleepy heavy-lidded eyes", "lifted feline eyes", "softly downturned eyes"],
    brows: ["full natural brows", "soft arched brows", "straight feathered brows", "bold groomed brows", "high-arched sculpted brows", "thick brushed-up brows"],
    nose: ["refined straight nasal dorsum", "small button nose", "soft upturned nose", "elegant aquiline nose", "wide soft nose", "delicate narrow nose", "strong straight nose", "rounded nose tip"],
    lips: ["full lips with a defined Cupid's bow", "plush full vermilion lips", "naturally full bottom lip", "heart-shaped lips", "wide soft lips", "pouty lips with a sharp Cupid's bow"],
    cheek: ["high defined zygomatic cheekbones", "soft rounded cheeks", "sculpted cheekbones", "apple cheeks", "wide lifted cheekbones"],
    jaw: ["tapered feminine jawline", "soft rounded jaw", "defined angular jaw", "gently pointed chin", "strong elegant jaw"],
    hairColor: ["jet-black", "dark brown", "chestnut", "honey-blonde", "platinum blonde", "copper red", "auburn", "caramel-highlighted", "espresso", "ash-blonde", "burgundy-tinted", "dirty blonde"],
    hairStyle: ["long loose waves", "a sleek straight blowout", "big voluminous curls", "shoulder-length bob", "high slick ponytail", "messy bun with face-framing strands",
      "long box braids", "tight coily afro", "curtain bangs with long layers", "beach waves", "pixie cut", "half-up half-down curls"],
    makeup: { natural: "soft natural makeup", glam: "full glam makeup, sculpted contour, winged liner, glossy lips", none: "bare-faced, no makeup" },
    expr: { auto: "", seductive: "seductive half-lidded gaze", playful: "playful flirty grin", bite: "biting her lower lip", eye: "intense direct eye contact with the lens", laugh: "caught mid-laugh, genuine smile" }
  };
  // Heritage groups: [label, heritages, skin tones (tone + undertone), eye colors]
  var ETH = {
    black: ["Black", ["Nigerian", "Ghanaian", "Jamaican", "Haitian", "Ethiopian", "Kenyan", "Senegalese", "African American"],
      ["deep ebony skin with cool undertones", "rich dark brown skin with warm undertones", "medium-brown skin with golden undertones", "smooth chocolate skin with red undertones"], ["dark brown", "deep brown", "warm brown", "honey-brown"]],
    latina: ["Latina", ["Colombian", "Puerto Rican", "Dominican", "Mexican", "Brazilian", "Cuban", "Venezuelan"],
      ["golden tan skin with warm undertones", "light olive skin with neutral undertones", "caramel skin with golden undertones", "bronze skin with warm undertones"], ["brown", "hazel", "dark brown", "honey"]],
    white: ["White", ["Italian", "Irish", "Swedish", "Ukrainian", "French", "Greek", "Polish", "Spanish"],
      ["fair porcelain skin with cool pink undertones", "light skin with warm peach undertones", "lightly tanned skin with neutral undertones", "olive Mediterranean skin"], ["blue", "green", "gray-blue", "hazel", "brown"]],
    asian: ["East / SE Asian", ["Korean", "Japanese", "Chinese", "Vietnamese", "Filipina", "Thai"],
      ["light skin with neutral undertones", "warm beige skin with golden undertones", "tan skin with warm undertones", "fair skin with soft pink undertones"], ["dark brown", "brown", "deep brown"]],
    mideast: ["Middle Eastern", ["Lebanese", "Persian", "Turkish", "Moroccan", "Egyptian", "Armenian"],
      ["olive skin with golden undertones", "light olive skin with neutral undertones", "warm honey skin", "sun-kissed tan skin"], ["dark brown", "hazel", "green", "amber"]],
    southasian: ["South Asian", ["Indian", "Pakistani", "Bangladeshi", "Sri Lankan", "Punjabi"],
      ["warm brown skin with golden undertones", "light brown skin with olive undertones", "deep brown skin with warm undertones"], ["dark brown", "brown", "hazel"]],
    mixed: ["Mixed", ["Afro-Latina", "Black and Korean mixed", "Filipina-Spanish mixed", "Brazilian-Japanese mixed", "Black and Irish mixed", "Lebanese-Colombian mixed"],
      ["light brown skin with golden undertones", "caramel skin with neutral undertones", "honey-tan skin", "medium olive-brown skin"], ["hazel", "green", "light brown", "amber", "gray"]]
  };
  var ETH_KEYS = Object.keys(ETH);
  var TOGGLES = [
    ["sym", "Symmetry boost", "high facial symmetry, balanced facial thirds"],
    ["glow", "Glow skin", "glowing skin with subsurface scattering, visible pore microtexture, natural sheen"],
    ["smile", "Perfect smile", "perfect straight white teeth when smiling"],
    ["eyes", "Sharp eyes", "sharp focused eyes with catchlights, clear bright sclera"],
    ["jaw", "Snatched jawline", "snatched defined jawline"],
    ["lips", "Full lips", "full plush lips with a defined Cupid's bow"],
    ["lash", "Lash + brow definition", "defined lashes and groomed brows"]
  ];
  var EXPR = [["auto", "Auto (live)"], ["seductive", "Seductive"], ["playful", "Playful"], ["bite", "Biting lip"], ["eye", "Eye contact"], ["laugh", "Laughing"]];
  var PRESETS = [
    ["natural", "Natural Beauty", { sym: true, glow: true, smile: true, eyes: true, jaw: false, lips: false, lash: false, makeup: "natural", expr: "playful" }],
    ["glam", "Glam Model", { sym: true, glow: true, smile: true, eyes: true, jaw: true, lips: true, lash: true, makeup: "glam", expr: "seductive" }],
    ["gnd", "Girl Next Door (25+)", { sym: false, glow: true, smile: true, eyes: true, jaw: false, lips: false, lash: false, makeup: "none", expr: "laugh" }],
    ["baddie", "Baddie", { sym: true, glow: true, smile: false, eyes: true, jaw: true, lips: true, lash: true, makeup: "glam", expr: "eye" }]
  ];
  // ---------- Pro Shoot Override (Zig's reference: pro event / runway shoot). Production terms only, any scene. ----------
  var PRO = {
    camera: "professional DSLR / mirrorless photography, telephoto lens, shallow depth of field, creamy background bokeh, tack-sharp subject",
    light: "bright diffused even lighting with soft shadows, natural photorealistic color grade, neutral white balance",
    skin: "unretouched real skin texture with visible pores, glowing skin with a body-oil sheen",
    body: "natural body physics and hair bounce, confident energy, flirtatious over-the-shoulder glance into camera",
    clean: "crisp clean 4K digital detail, no film grain",
    video: "smooth steady tracking shot, natural motion"
  };
  var PRO_NEG = ["film grain", "disposable camera look", "harsh direct flash", "camcorder blur", "noisy low-light"];
  // Machine-default wording Pro Shoot replaces (never Zig's typed words).
  var PRO_CONFLICT = /\b(film grain|grain(?:y)?|disposable|camcorder|interlace|vhs|tape texture|direct[- ]flash|on-camera flash|hard flash|harsh (?:flash|shadows)|flash photography|iphone|smart hdr|sensor noise|fisheye|polaroid|digicam|ccd|webcam|gel strobes|strobes|color bleed|halation|cinestill|portra|kodak|fuji(?:film)?|standard-definition|sd camera|low-res|lo-fi|amateur camera|phone camera|candid phone)\b/i;
  var SCENES = {
    runway: { label: "Runway Strut", text: "curvy thick adult woman 25+, dark curly shoulder-length hair, metallic olive string bikini, high heels, runway walk seen from behind, bright white runway floor, blurred seated audience holding phones",
      allowCrowd: true }
  };
  // Anti-crowd positives that fight a scene with an audience.
  var NO_CROWD_SEG = /\b(no (?:crowd|spectators|audience|onlookers|phones|bystanders|extra people|background (?:people|bystanders))|empty (?:indoor )?venue|just her|no photobomber)\b/i;

  var DEF = { on: true, dice: true, auto: true, sym: true, glow: true, smile: true, eyes: true, jaw: false, lips: false, lash: false, makeup: "natural", expr: "auto", eth: "rotate",
    preset: "natural", pro: true, scene: "", face: null, hist: [] };   // Pro Shoot ON by default (Zig: all outputs get pro-shoot quality); the off switch is saved
  var S = JSON.parse(JSON.stringify(DEF));
  function load() {
    try { var j = JSON.parse(localStorage.getItem(KEY) || "null"); if (j && typeof j === "object") Object.keys(DEF).forEach(function (k) { if (j[k] !== undefined) S[k] = j[k]; }); } catch (e) {}
    if (!S.makeup || !POOL.makeup[S.makeup]) S.makeup = "natural";
    if (!POOL.expr.hasOwnProperty(S.expr)) S.expr = "auto";
    if (S.eth !== "rotate" && !ETH[S.eth]) S.eth = "rotate";
    if (S.scene && !SCENES[S.scene]) S.scene = "";
    if (!Array.isArray(S.hist)) S.hist = [];
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  load();

  // ---------- Face Dice ----------
  function sig(f) { return [f.faceShape, f.eyeShape, f.nose, f.lips, f.heritage, f.hairColor].join("|"); }
  function recent(k) { return S.hist.map(function (h) { return h[k]; }).filter(Boolean); }
  function rollFace(noSave) {
    var g = S.eth === "rotate" ? pick(ETH_KEYS, recent("grp").slice(0, 3)) : S.eth, E = ETH[g], f;
    for (var t = 0; t < 12; t++) {
      f = { grp: g, heritage: pick(E[1], recent("heritage")), skin: pick(E[2]), eyeColor: pick(E[3]),
        faceShape: pick(POOL.faceShape, recent("faceShape")), eyeShape: pick(POOL.eyeShape, recent("eyeShape")), brows: pick(POOL.brows, recent("brows")),
        nose: pick(POOL.nose, recent("nose")), lips: pick(POOL.lips, recent("lips")), cheek: pick(POOL.cheek), jaw: pick(POOL.jaw),
        hairColor: pick(POOL.hairColor, recent("hairColor")), hairStyle: pick(POOL.hairStyle, recent("hairStyle")), age: 25 + Math.floor(rnd() * 16) };
      if (g === "asian" && /afro/.test(f.hairStyle)) continue;
      var s = sig(f); if (!S.hist.some(function (h) { return h.sig === s; })) break;
    }
    f.sig = sig(f);
    if (!noSave) { S.face = f; S.hist = [f].concat(S.hist).slice(0, HIST_N); save(); }
    return f;
  }
  function face() { if (!S.face || !S.face.faceShape) rollFace(); return S.face; }

  // ---------- what Zig already typed (his words win) ----------
  var HAS = {
    hair: /\b(blonde?|brunette|redhead|red hair|black hair|brown hair|gr[ae]y hair|pink hair|blue hair|silver hair|ginger|auburn|platinum|braids?|afro|ponytail|bob cut|pixie|curly hair|straight hair|wavy hair|bald|buzz ?cut|\w+ hair)\b/i,
    eyes: /\b(blue|green|hazel|brown|gr[ae]y|amber|dark|violet|honey)[- ]eyed?\b|\b(blue|green|hazel|brown|gr[ae]y|amber|honey)\s+eyes\b/i,
    heritage: /\b((?:black|white|brown)[- ](?:woman|women|lady|ladies|model|baddie|skinned)|ebony|african\w*|latina|latinx|hispanic|caucasian|asian|korean|japanese|chinese|filipina|thai|vietnamese|indian|desi|pakistani|arab|persian|middle eastern|lebanese|turkish|brazilian|colombian|mexican|dominican|puerto rican|cuban|jamaican|nigerian|irish|italian|russian|ukrainian|swedish|french|greek|spanish|mixed[- ]race|biracial|\w+ heritage)\b/i,
    skin: /\b(\w+[- ])?skin(?:ned)?\b.*\b(tone|dark|light|fair|pale|tan|brown|olive|ebony|porcelain)\b|\b(dark|light|fair|pale|tan|olive|brown|ebony|porcelain|caramel|chocolate)[- ]skin/i,
    makeup: /\b(makeup|make-up|lipstick|eyeliner|liner|smoky eye|gloss\w*|highlighter|contour\w*|bare[- ]faced|no makeup|glam)\b/i,
    expr: /\b(smil\w*|smirk\w*|grin\w*|laugh\w*|biting (?:her )?lip|lip[- ]bite|pout\w*|seductive (?:gaze|look)|eye contact|ahegao|moan\w*)\b/i,
    age: /\b(\d{2})[- ]?(?:year[- ]old|yo|years? old)\b|\bage[sd]? \d{2}\b|\bin her (?:late |early |mid[- ])?(?:20s|30s|40s|twenties|thirties|forties)\b|\bmilf\b|\bmature\b/i
  };
  var MEN_ONLY = /\b(man|men|male|guy|dude|boyfriend|husband|gentleman)\b/i, WOMAN = /\b(wom[ae]n|female|she|her|lady|ladies|baddie|milf|model|performer|actress|girlfriend|wife|latina|brunette|blonde|redhead|curvy|thick)\b/i;
  function forWoman(p) { p = String(p || ""); if (WOMAN.test(p)) return true; return !MEN_ONLY.test(p) && /\b(person|people|adult|subject|portrait|nude|xxx|nsfw|porn)\b/i.test(p); }

  function sceneText() { return S.scene && SCENES[S.scene] ? SCENES[S.scene].text : ""; }
  // Face string. user = text Zig typed (his words win per part). o.parts=true returns the parts.
  function faceText(user, f) {
    user = String(user || "") + " " + sceneText();
    var out = [];
    if (S.dice) {
      f = f || face();
      var who = (HAS.age.test(user) ? "" : f.age + "-year-old ") + "adult woman";
      out.push(who);
      if (!HAS.heritage.test(user)) out.push(f.heritage + " heritage");
      if (!HAS.skin.test(user)) out.push(f.skin);
      out.push(f.faceShape);
      out.push(HAS.eyes.test(user) ? f.eyeShape : f.eyeShape.replace(/\beyes\b/, f.eyeColor + " eyes"));
      out.push(f.brows, f.nose, S.lips ? "" : f.lips, f.cheek, S.jaw ? "" : f.jaw);
      if (!HAS.hair.test(user)) out.push(f.hairColor + " hair in " + f.hairStyle);
    }
    TOGGLES.forEach(function (t) { if (S[t[0]]) out.push(t[2]); });
    if (!HAS.makeup.test(user)) out.push(POOL.makeup[S.makeup]);
    if (!HAS.expr.test(user) && S.expr !== "auto") out.push(POOL.expr[S.expr]);
    return safe(out.filter(Boolean).join(", "));
  }
  function safe(s) { return String(s || "").replace(/\b(teen\w*|young\w*|youthful|girlish|girls?|child\w*|kid\w*|petite young)\b/gi, "").replace(/\s{2,}/g, " ").replace(/(,\s*){2,}/g, ", ").replace(/^[,\s]+|[,\s]+$/g, ""); }
  function proText(user, video) {
    if (!S.pro) return "";
    user = String(user || "");
    var p = [];
    if (!/\b(iphone|camcorder|disposable|polaroid|35mm film|film camera|vhs|webcam|fisheye|wide[- ]angle|gopro|digicam)\b/i.test(user)) p.push(PRO.camera);
    if (!/\b(flash|neon|strobe|candle\w*|golden hour|harsh|gel|moody|low[- ]key|dark room|night)\b/i.test(user)) p.push(PRO.light);
    p.push(PRO.skin, PRO.body);
    if (!/\bgrain\w*\b/i.test(user)) p.push(PRO.clean);
    if (video) p.push(PRO.video);
    return p.join(", ");
  }
  // Drop the machine's default camera / lighting / grain segments (Pro Shoot wins), keep anything Zig typed.
  function proStrip(body, user) {
    if (!S.pro) return body;
    user = String(user || "").toLowerCase();
    var segs = String(body || "").split(/,\s*/);
    function zigSaid(sg) { var m = sg.match(PRO_CONFLICT); return !!(m && user.indexOf(m[0].toLowerCase()) >= 0); }
    var kept = segs.map(function (sg) {
      if (!PRO_CONFLICT.test(sg) || zigSaid(sg)) return sg;
      if (sg.indexOf("::") < 0) return "";
      // MJ weighted piece ("natural proportions::2.5 candid iPhone photo"): drop only the conflicting text, keep the weights.
      return sg.split(/(::-?[\d.]*\s*)/).map(function (pc) { return /^::/.test(pc) || !PRO_CONFLICT.test(pc) || zigSaid(pc) ? pc : ""; }).join("").replace(/^\s*::-?[\d.]*\s*/, "").trim();
    }).filter(Boolean);
    return kept.join(", ");
  }
  function sceneStrip(body) {
    if (!(S.scene && SCENES[S.scene] && SCENES[S.scene].allowCrowd)) return body;
    return String(body || "").split(/,\s*/).filter(function (sg) { return sg.indexOf("::") >= 0 || !NO_CROWD_SEG.test(sg); }).join(", ");
  }
  function active() { return !!S.on; }
  function marker(p) { var f = S.face; p = String(p || "").toLowerCase(); return !!(f && f.faceShape && p.indexOf(f.faceShape.toLowerCase()) >= 0 && p.indexOf(f.nose.toLowerCase()) >= 0); }
  function already(p) { p = String(p || ""); return marker(p) || (!S.dice && TOGGLES.some(function (t) { return S[t[0]] && p.indexOf(t[2]) >= 0; })); }
  // Insert after the subject clause (Zig's first words stay first). MJ --params stay last.
  function insertAfterLead(p, add) {
    if (!add) return p;
    var k = p.search(/\s--[a-z]{1,10}\b/), body = k >= 0 ? p.slice(0, k) : p, tail = k >= 0 ? p.slice(k) : "";
    var nl = body.search(/\n\s*(?:Negative prompt:|NEGATIVE PROMPT:)/i), negTail = "";
    if (nl >= 0) { negTail = body.slice(nl); body = body.slice(0, nl); }
    var m = body.match(/^[^,.;\n]{3,220}[,.;]/);
    body = m ? m[0] + " " + add + "," + body.slice(m[0].length) : body.replace(/[\s,]+$/, "") + (body.trim() ? ", " : "") + add;
    return (body.replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ") + negTail + (tail ? " " + tail.trim() : "")).trim();
  }
  // String-level apply (AI Studio generate, Remix copy). o: { video, user }
  function apply(prompt, o) {
    o = o || {};
    var p = String(prompt || "");
    if (!S.on || !p.trim()) return p;
    var user = o.user != null ? o.user : p;
    var scene = sceneText(), fl = forWoman(p + " " + scene) && !already(p) ? faceText(user) : "";
    var add = [scene && p.toLowerCase().indexOf(scene.slice(0, 40).toLowerCase()) < 0 ? scene : "", fl].filter(Boolean).join(", ");
    p = insertAfterLead(sceneStrip(p), add);
    var pro = p.indexOf(PRO.skin) >= 0 ? "" : proText(user, o.video);
    if (pro) {
      var k = p.search(/\s--[a-z]{1,10}\b|\n\s*(?:Negative prompt:|NEGATIVE PROMPT:)/i);
      p = k >= 0 ? p.slice(0, k).replace(/[\s,]+$/, "") + ", " + pro + p.slice(k) : p.replace(/[\s,.]+$/, "") + ", " + pro;
    }
    return p;
  }
  // Builder useMemo hook: m = parts array (mutated), t = builder state (Zig's picks win).
  function forBuilder(t, m) {
    if (!S.on || !Array.isArray(m) || !m.length) return m;
    t = t || {};
    if (/^(male|man)$/i.test(String(t.gender || ""))) return m;
    var user = [t.ethnicity, t.skinTone, t.eyeColor, t.eyeShape && t.eyeShape + " eyes", t.faceShape, t.makeup && t.makeup + " makeup", t.hairColor && t.hairColor + " hair", t.hairStyle && t.hairStyle + " hair",
      t.hairLength && "x hair", t.expression && t.expression + " smile", t.age ? t.age + " year old" : "", (t.customTags || []).join(", "), t.lighting, t.lens, t.filmStock, t.medium].filter(Boolean).join(", ");
    var all = m.join(", "), hasFace = already(all), hasPro = all.indexOf(PRO.skin) >= 0;
    if (!t.gender && !(t.sceneCast && t.sceneCast.length) && !forWoman(all)) return m;   // no person in this prompt
    var zig = [t.lighting, t.lens, t.filmStock, t.medium, t.styleTag].concat(t.customTags || [], t.nsfwLighting || []).filter(Boolean).map(function (x) { return String(x).toLowerCase(); });
    if (S.pro) for (var i = m.length - 1; i >= 0; i--) {
      var s = String(m[i]); if (!PRO_CONFLICT.test(s) || /^avoid:/i.test(s)) continue;
      if (zig.some(function (z) { return s.toLowerCase().indexOf(z) >= 0; })) continue;
      var st = proStrip(s, user); if (st.trim()) m[i] = st; else m.splice(i, 1);
    }
    var at = 0; for (var j = 0; j < m.length; j++) { if (/\b(woman|women|female|year old|adult)\b/i.test(m[j])) { at = j + 1; break; } }
    var add = hasFace ? "" : [sceneText(), faceText(user)].filter(Boolean).join(", ");
    if (add) m.splice(at, 0, add);
    var pro = hasPro ? "" : proText(user, false);
    if (pro) { var av = -1; for (var q = 0; q < m.length; q++) if (/^avoid:|^--/i.test(String(m[q]))) { av = q; break; } if (av >= 0) m.splice(av, 0, pro); else m.push(pro); }
    return m;
  }
  // Platform Looks hook: overwrite the rolled face fields for women (first woman uses the shown face; others get fresh distinct dice).
  function castHook(cast, idea) {
    if (!S.on || !S.dice || !Array.isArray(cast)) return;
    var first = true, used = [];
    cast.forEach(function (r) {
      if (!r || r.man) return;
      var f;
      if (first) { f = S.auto ? rollFace() : face(); first = false; }
      else { for (var t = 0; t < 6; t++) { f = rollFace(true); if (used.indexOf(f.sig) < 0) break; } }
      used.push(f.sig);
      var user = String(idea || "") + " " + sceneText();
      r.faceShape = f.faceShape; r.brows = f.brows; r.nose = f.nose; r.lips = f.lips; r.jawCheekbones = f.jaw + ", " + f.cheek;
      if (S.eth !== "rotate" && !HAS.heritage.test(user)) { r.heritageRegion = f.heritage; r.skinTone = f.skin.replace(/ skin.*$/, ""); }
      var col = S.eth !== "rotate" ? f.eyeColor : (r.eyeTint || f.eyeColor);
      r.eyes = f.eyeShape.replace(/\beyes\b/, (HAS.eyes.test(user) ? "" : col + " ") + "eyes").replace(/\s{2,}/g, " ");
      r.eyeTint = col;
      if (!HAS.hair.test(user)) { r.hairColor = f.hairColor; r.hairTexture = ""; r.hairStyle = f.hairStyle; }
      if (!HAS.age.test(user)) r.ageBand = String(f.age);
      // Keep distinct beauty marks, drop aging / flaw marks that fight Face Lift (fine lines, scars, veins, uneven / pinched / thin).
      var BADMARK = /\b(lines?|wrinkl\w*|scar\w*|veins?|uneven|pinched|thin mouth|crease|bags?|sunken|hollow|gaunt|tired|chipped|gap)\b/i;
      ["distinctiveFeature", "micro", "complexionDetail"].forEach(function (k) { if (r[k]) r[k] = String(r[k]).split(/,\s*/).filter(function (x) { return !BADMARK.test(x); }).join(", "); });
      r._faceSig = f.sig; r._faceLift = true;
    });
  }
  // Platform Looks compose hook: toggles + Pro Shoot + scene on the finished body (live: re-runs on every compose).
  function lookBody(body, idea, video) {
    if (!S.on) return body;
    var b = String(body || ""), user = String(idea || "");
    if (S.pro) b = proStrip(b, user);
    b = sceneStrip(b);
    var dice = S.dice, out;
    S.dice = false; try { var fl = forWoman(b) ? faceText(user + " " + b) : ""; } finally { S.dice = dice; }
    var scene = sceneText(), add = [scene && b.indexOf(scene.slice(0, 40)) < 0 ? scene : "", fl && b.indexOf(fl.slice(0, 40)) < 0 ? fl : ""].filter(Boolean).join(", ");
    out = insertAfterLead(b, add);
    var pro = proText(user, video);
    if (pro && out.indexOf(PRO.skin) < 0) out = out.replace(/[\s,]+$/, "") + ", " + pro;
    return out;
  }
  // Builder avoid list: drop terms that fight an ON toggle (e.g. "excessive symmetry" vs Symmetry boost).
  function fixAvoid(a) {
    if (!S.on) return a;
    return String(a || "").split(/,\s*/).filter(function (x) { return !(S.sym && /symmetr/i.test(x)) && !(S.glow && /^(?:skin )?(?:sheen|shine)$/i.test(x)); }).join(", ");
  }
  function negExtra() { return S.on && S.pro ? PRO_NEG.slice() : []; }
  function allowCrowd() { return !!(S.on && S.scene && SCENES[S.scene] && SCENES[S.scene].allowCrowd); }
  function preview() {
    if (!S.on) return "Face Lift is off.";
    var f = faceText("");
    var sc = sceneText(), pro = proText("", false);
    return [sc ? "Scene: " + sc : "", "Face: " + (f || "(nothing — all toggles off)"), pro ? "Pro Shoot: " + pro : ""].filter(Boolean).join("\n");
  }

  // ---------- UI ----------
  var LISTENERS = [], MOUNTS = [];
  function changed(kind) {
    save();
    MOUNTS.forEach(function (m) { try { m.paint(); } catch (e) {} });
    try { window.dispatchEvent(new CustomEvent("pm-facelift-change", { detail: { kind: kind || "" } })); } catch (e) {}
    // Builder: nudge React to re-run the prompt useMemo with the same state.
    try { if (window.__pmChar && window.__pmChar.set && window.__pmChar.state) { window.__pmMjTick = (window.__pmMjTick || 0) + 1; window.__pmChar.set(Object.assign({}, window.__pmChar.state)); } } catch (e2) {}
  }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === "on") Object.keys(v).forEach(function (ev) { e.addEventListener(ev, v[ev]); });
      else if (k === "text") e.textContent = v; else if (k === "cls") e.className = v;
      else e.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c == null || c === false) return; e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  var CSS_DONE = false;
  function css() {
    if (CSS_DONE) return; CSS_DONE = true;
    var el = document.createElement("style"); el.id = "pm-fl-css";
    el.textContent = ".pmfl{margin-top:12px;padding:12px;border-radius:12px;border:1px solid rgba(244,114,182,.4);background:rgba(131,24,67,.14);color:#f5f0e8}" +
      ".pmfl-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px}" +
      ".pmfl-title{font-family:ui-monospace,Menlo,monospace;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#f9a8d4}" +
      ".pmfl-free{display:inline-block;margin-left:8px;padding:1px 6px;border-radius:999px;border:1px solid rgba(74,222,128,.55);color:#86efac;font-size:10px;letter-spacing:.12em}" +
      ".pmfl-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px}" +
      ".pmfl-gl{font-family:ui-monospace,Menlo,monospace;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#94a3b8;margin-right:4px;flex-basis:100%}" +
      ".pmfl-chip{min-height:44px;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.04);color:#cbd5e1;font-size:13px;cursor:pointer;touch-action:manipulation}" +
      ".pmfl-chip.on{border-color:#f472b6;color:#fff;background:rgba(244,114,182,.2)}" +
      ".pmfl-sw{min-height:44px;min-width:88px;padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#e2e8f0;font-size:14px;font-weight:700;cursor:pointer;touch-action:manipulation}" +
      ".pmfl-sw.on{background:#db2777;border-color:#f472b6;color:#fff}" +
      ".pmfl-btn{min-height:44px;padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#e2e8f0;font-size:14px;font-weight:600;cursor:pointer;touch-action:manipulation}" +
      ".pmfl-btn.on{border-color:#f472b6;background:rgba(244,114,182,.2)}" +
      ".pmfl-sel{min-height:44px;font-size:16px;padding:6px 10px;border-radius:8px;background:#111;color:#f1f5f9;border:1px solid rgba(255,255,255,.2)}" +
      ".pmfl-out{white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.5;color:#fbcfe8;background:rgba(0,0,0,.4);border:1px solid rgba(244,114,182,.3);border-radius:8px;padding:10px;margin-top:8px}" +
      ".pmfl-pro{margin-top:10px;padding:10px;border-radius:10px;border:1px solid rgba(96,165,250,.4);background:rgba(30,58,138,.18)}" +
      ".pmfl-hint{margin-top:6px;font-size:12px;color:#94a3b8;line-height:1.4}" +
      ".pmfl.off .pmfl-body{opacity:.45}" +
      "@media (max-width:640px){.pmfl-chip,.pmfl-btn{font-size:14px}}";
    document.head.appendChild(el);
  }
  function mount(parent, opts) {
    if (!parent) return null;
    css(); opts = opts || {};
    var root = h("div", { cls: "pmfl", "data-pm": "facelift" }), body = h("div", { cls: "pmfl-body" });
    var out = h("div", { cls: "pmfl-out", "data-pm": "facelift-out" });
    var master = h("button", { cls: "pmfl-sw", type: "button", "data-pm": "facelift-master", "aria-pressed": "false", on: { click: function () { S.on = !S.on; changed("master"); } } });
    var dice = h("button", { cls: "pmfl-btn", type: "button", "data-pm": "facelift-dice", text: "\ud83c\udfb2 Face Dice", title: "Roll a new distinct face (never one of the last " + HIST_N + ")",
      on: { click: function () { S.on = true; S.dice = true; rollFace(); changed("dice"); if (opts.onDice) try { opts.onDice(); } catch (e) {} } } });
    root.appendChild(h("div", { cls: "pmfl-head" }, [
      h("span", { cls: "pmfl-title" }, ["Face Lift", h("span", { cls: "pmfl-free", text: "Free" })]),
      h("div", { cls: "pmfl-row", style: "margin-top:0" }, [master, dice])
    ]));
    function chip(label, key, title) {
      return h("button", { cls: "pmfl-chip", type: "button", "data-fl": key, "data-pm": "facelift-" + key, text: label, title: title || "",
        on: { click: function () { S[key] = !S[key]; S.preset = ""; changed(key); } } });
    }
    var r1 = h("div", { cls: "pmfl-row" }, [h("span", { cls: "pmfl-gl", text: "Presets" })]);
    PRESETS.forEach(function (p) {
      r1.appendChild(h("button", { cls: "pmfl-btn", type: "button", "data-flp": p[0], "data-pm": "facelift-preset-" + p[0], text: p[1],
        on: { click: function () { Object.keys(p[2]).forEach(function (k) { S[k] = p[2][k]; }); S.preset = p[0]; S.on = true; changed("preset"); } } }));
    });
    body.appendChild(r1);
    var r2 = h("div", { cls: "pmfl-row" }, [h("span", { cls: "pmfl-gl", text: "Face" }), chip("\ud83c\udfb2 Dice on", "dice", "Use the rolled face (off = toggles only)"), chip("Auto-roll each prompt", "auto", "New face on every Remix / roll")]);
    TOGGLES.forEach(function (t) { r2.appendChild(chip(t[1], t[0], t[2])); });
    body.appendChild(r2);
    var mk = h("select", { cls: "pmfl-sel", "data-pm": "facelift-makeup", "aria-label": "Makeup level", on: { change: function () { S.makeup = this.value; S.preset = ""; changed("makeup"); } } },
      [["natural", "Makeup: natural"], ["glam", "Makeup: glam"], ["none", "Makeup: none"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
    var ex = h("select", { cls: "pmfl-sel", "data-pm": "facelift-expr", "aria-label": "Expression", on: { change: function () { S.expr = this.value; S.preset = ""; changed("expr"); } } },
      EXPR.map(function (o) { return h("option", { value: o[0], text: "Expression: " + o[1] }); }));
    var et = h("select", { cls: "pmfl-sel", "data-pm": "facelift-eth", "aria-label": "Ethnicity mix", on: { change: function () { S.eth = this.value; changed("eth"); } } },
      [h("option", { value: "rotate", text: "Ethnicity: rotate mix" })].concat(ETH_KEYS.map(function (k) { return h("option", { value: k, text: "Lock: " + ETH[k][0] }); })));
    body.appendChild(h("div", { cls: "pmfl-row" }, [mk, ex, et]));
    // Pro Shoot Override + scene preset
    var proSw = h("button", { cls: "pmfl-sw", type: "button", "data-pm": "facelift-pro", on: { click: function () { S.pro = !S.pro; if (S.pro) S.on = true; changed("pro"); } } });
    var runway = h("button", { cls: "pmfl-btn", type: "button", "data-pm": "facelift-scene-runway", text: "\ud83d\udc60 Runway Strut", title: SCENES.runway.text,
      on: { click: function () { S.scene = S.scene === "runway" ? "" : "runway"; if (S.scene) S.on = true; changed("scene"); } } });
    body.appendChild(h("div", { cls: "pmfl-pro", "data-pm": "facelift-pro-box" }, [
      h("div", { cls: "pmfl-row", style: "margin-top:0" }, [h("span", { cls: "pmfl-title", style: "color:#93c5fd", text: "Pro Shoot Override" }), proSw]),
      h("div", { cls: "pmfl-hint", text: "Pro DSLR · telephoto · creamy bokeh · bright diffused light · clean 4K, no film grain. Beats the machine's default camera / flash / grain — your typed words still win. Video adds a smooth tracking shot." }),
      h("div", { cls: "pmfl-row" }, [h("span", { cls: "pmfl-gl", text: "Scene preset (optional, one tap)" }), runway])
    ]));
    body.appendChild(out);
    body.appendChild(h("div", { cls: "pmfl-hint", text: opts.hint || "Added after your subject on copy and generate. Anything you type (hair, eyes, heritage, makeup, smile, age) beats Face Lift. Adults only: 25+ wording, never teen / young / girl as an age, no real people or celebrities." }));
    if (opts.onApply) body.appendChild(h("button", { cls: "pmfl-btn", type: "button", "data-pm": "facelift-apply", style: "margin-top:8px", text: "Apply \u2192 Remix with this face", on: { click: function () { try { opts.onApply(); } catch (e) {} } } }));
    root.appendChild(body);
    function paint() {
      root.classList.toggle("off", !S.on);
      master.textContent = S.on ? "Face Lift ON" : "Face Lift OFF"; master.classList.toggle("on", !!S.on); master.setAttribute("aria-pressed", S.on ? "true" : "false");
      proSw.textContent = S.pro ? "ON" : "OFF"; proSw.classList.toggle("on", !!S.pro); proSw.setAttribute("aria-pressed", S.pro ? "true" : "false");
      runway.classList.toggle("on", S.scene === "runway"); runway.setAttribute("aria-pressed", S.scene === "runway" ? "true" : "false");
      Array.prototype.forEach.call(root.querySelectorAll("[data-fl]"), function (b) { var on = !!S[b.getAttribute("data-fl")]; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      Array.prototype.forEach.call(root.querySelectorAll("[data-flp]"), function (b) { b.classList.toggle("on", S.preset === b.getAttribute("data-flp")); });
      mk.value = S.makeup; ex.value = S.expr; et.value = S.eth;
      out.textContent = preview();
    }
    var rec = { root: root, paint: paint };
    MOUNTS.push(rec); paint();
    parent.appendChild(root);
    return root;
  }
  function findHost(title) {
    var hs = document.querySelectorAll("h1");
    for (var i = 0; i < hs.length; i++) {
      if ((hs[i].textContent || "").trim() !== title) continue;
      var box = hs[i].parentElement;
      for (var u = 0; u < 6 && box; u++) {
        var q = box.querySelector(":scope > .space-y-0"); if (q) return q;
        box = box.parentElement;
      }
    }
    return null;
  }
  function autoMount() {
    MOUNTS = MOUNTS.filter(function (m) { return document.documentElement.contains(m.root); });
    [["Porn Tag Library", "porn-facelift"], ["Prompt Output", "out-facelift"]].forEach(function (x) {
      var host = findHost(x[0]);
      if (!host || host.querySelector("[data-pm=" + x[1] + "]")) return;
      var hold = document.createElement("div"); hold.setAttribute("data-pm", x[1]); hold.style.margin = "0 0 1.25rem";
      var neg = host.querySelector("[data-pm=porn-negatives], [data-pm=porn-negatives-output]");
      if (neg && neg.nextSibling) host.insertBefore(hold, neg.nextSibling); else if (neg) host.appendChild(hold); else host.insertBefore(hold, host.firstChild);
      mount(hold, {});
    });
  }
  function start() {
    css(); autoMount();
    try { new MutationObserver(function () { autoMount(); }).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
    window.addEventListener("pm:clear-all", function () { var hst = S.hist; S = JSON.parse(JSON.stringify(DEF)); S.hist = hst; changed("clear"); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();

  window.PMFaceLift = { version: V, KEY: KEY, state: function () { return S; }, on: active, proOn: function () { return !!(S.on && S.pro); }, scene: function () { return S.on ? S.scene : ""; },
    roll: rollFace, face: face, faceText: faceText, proText: proText, proStrip: proStrip, apply: apply, forBuilder: forBuilder, castHook: castHook, lookBody: lookBody,
    negExtra: negExtra, fixAvoid: fixAvoid, allowCrowd: allowCrowd, preview: preview, mount: mount, PRO: PRO, SCENES: SCENES, POOL: POOL, ETH: ETH, PRESETS: PRESETS, _save: save, _load: load };
})();
