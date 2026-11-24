// ZigFlames Prompt Machine — "AI Boost" actions (added Oct 24 2026). Additive: worker.js dispatches these
// action names here BEFORE its talk path; talk + tighten are untouched.
//   chat · cleanup · remix · expand · vocab · trending · looplab · seeds   (text, Grok via OpenRouter, Gemini fallback)
//   providers · image · video · video_status                                (media, provider keys are worker secrets)
// Every input is scrubbed (ages / minors / family roles / "teen"), people are framed adult 21+, and every
// output goes back through the same scrub. Media prompts are refused when minors are implied or a real /
// named person's likeness is asked for. Media spend has a server-side daily cap (KV binding SPEND).

const CHAT_MODEL = "x-ai/grok-4.20";            // $1.25/M in, $2.50/M out (OpenRouter, Oct 2026); reasoning off
const FALLBACK_MODEL = "google/gemini-2.5-flash-lite"; // $0.10/M in, $0.40/M out
import { chain, price, tier, extras, freeList, PAID_MODELS, chatFetch, isXai, modelLabel } from "./models.js";

const AGE_RE = /\b(?:teen\w*|tweens?|young(?:er|est|ish)?|youthful|jail[\s-]?bait|baby[\s-]?fac\w*|childlike|child\w*|kids?|little\s+girls?|girlish|school\s*girls?|school\s*boys?|under[\s-]?age\w*|minors?|barely[\s-]+legal|loli\w*|shota\w*|preteen\w*|adolescen\w*|juvenile\w*|pubescen\w*|(?:1[0-9]|20|[1-9])\s*(?:-|\s)?(?:yo|y\/o|yrs?|years?)(?:[\s-]*old)?)\b/gi;
const FAMILY_RE = /\b(?:step[\s-]?(?:moms?|mommy|mothers?|dads?|daddy|fathers?|sis\w*|bro\w*|daughters?|sons?|famil\w*|parents?|kids?|child\w*|aunt\w*|uncle\w*|cousins?)|famil(?:y|ies)|sisters?|brothers?|moms?|mommy|dads?|daddy|daughters?|sons?|cousins?|niece|nephew|taboo|incest\w*|free[\s-]?use|non[\s-]?consen\w*|forced|rape\w*|sleeping|asleep|unconscious|drunk|drugged|hidden[\s-]?cam\w*|voyeur\w*|upskirt\w*)\b/gi;
const SFW_RE = /\b(?:nude|nudity|naked|topless|bottomless|nipples?|explicit|porn\w*|xxx|sex\w*|pussy|cock\w*|dick\w*|tits?|boobs?|anal|fuck\w*|horny|orgasm\w*|fetish\w*|onlyfans|erotic\w*|lingerie|thong|spicy|hardcore|nsfw|uncensored|cum\w*|blowjob\w*)\b/gi;
// minors implied -> refuse media outright (scrubbing alone is not enough for an image)
const MINOR_HARD = /\b(?:child\w*|kids?|minors?|under[\s-]?age\w*|teen\w*|tweens?|preteen\w*|loli\w*|shota\w*|school\s*girls?|schoolboys?|jail[\s-]?bait|barely[\s-]+legal|juvenile\w*|pubescen\w*|adolescen\w*|little\s+girls?|little\s+boys?|baby[\s-]?fac\w*|childlike|(?:[1-9]|1[0-7])\s*(?:-|\s)?(?:yo|y\/o|yrs?|years?)(?:[\s-]*old)?)\b/i;
// real / named person likeness -> refuse media
const LIKENESS_RE = /\b(?:celebrit\w*|celeb|famous\s+(?:person|actress|actor|singer|rapper|model|influencer)|look[\s-]?alike|lookalike|deep[\s-]?fake\w*|face[\s-]?swap\w*|real\s+person|real\s+people|my\s+(?:ex|girlfriend|boyfriend|wife|husband|coworker|neighbou?r|classmate|boss|friend)|likeness\s+of|in\s+the\s+likeness)\b/i;
const NAMED_RE = /\b(?:looks?\s+like|as|of|like|resembling|styled\s+as|dressed\s+as|playing)\s+((?:[A-Z][a-z'’-]+|[A-Z]\.)(?:\s+(?:[A-Z][a-z'’-]+|[A-Z]\.)){1,2})\b/;
const NAME_OK = /^(?:New|Los|Las|San|Santa|Saint|St|Hong|Kuala|Rio|Tel|Buenos|Mexico|Cape|Hip|Old|Art|Film|Grand|Times|Times Square|Golden|Miami|Atlanta|Tokyo|Paris|Berlin|London|Venice|Seoul|Lagos|Dubai|Bali|Ibiza|Brooklyn|Bronx|Harlem|Detroit|Chicago|Houston|Texas|Florida|Kodak|Fuji|Canon|Sony|Nikon|Leica|Iphone|Apple|Nike|Adidas|Gucci|Prada|Versace|Chanel|Balenciaga|Off|Air|Jordan|Yeezy|Supreme|Polaroid|Cinema|Studio|Golden|Blue|Red|Pink|Neon|Black|White|Dark|Night|Summer|Winter|Spring|Fall|Autumn|North|South|East|West|Central|Wall|Sunset|Venice Beach|Miami Beach|Long Beach|Hollywood|Beverly)\b/;

function protectMusic(x){return String(x||"").replace(/\b([A-G][#b\u266f\u266d]?\s?)minor\b(?!\s+(?:girls?|boys?|wom[ae]n|m[ae]n|child\w*|kids?|persons?|people|females?|males?|models?))/g,"$1\u0001MNR\u0001").replace(/\bminor(?=\s+(?:keys?|chords?|piano|scales?|progressions?|thirds?|sevenths?|7ths?|pentatonic|harmon\w*|melod\w*|tonality)\b)/gi,"\u0001MNR\u0001")}function restoreMusic(x){return String(x).replace(/\u0001MNR\u0001/g,"minor")}
function scrub(t, adult, max) {
  let x = protectMusic(t).replace(AGE_RE, "").replace(FAMILY_RE, "").replace(/\bgirls\b/gi, "women").replace(/\bgirl\b/gi, "woman").replace(/\bboys\b/gi, "men").replace(/\bboy\b/gi, "man");
  if (!adult) x = x.replace(SFW_RE, "");
  x = x.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/(?:,\s*){2,}/g, ", ").replace(/^\s*,\s*/gm, "");
  return restoreMusic(x).trim().slice(0, max || 4000);
}
const PEOPLE_RE = /\b(?:wom[ae]n|m[ae]n|lady|ladies|guy|guys|female|male|model|models|person|people|couple|she|he|her|him|they|dancer|rapper|singer|actress|actor|influencer|girlfriend|boyfriend|bride|crowd|friends|baddie|baddies|brunette|blonde|redhead|latina|ebony|milf|cougar|curvy|thick)\b/i;
function frame21(p) {
  p = String(p || "");
  if (PEOPLE_RE.test(p) && !/\b21\s*\+|\badults?\b/i.test(p)) p = "adult (21+) " + p.replace(/^\s*(?:a|an)\s+/i, "");
  return p;
}

const NEG_SAFE = ["child", "minor", "teen", "young-looking", "childlike", "underage", "school uniform", "real person", "celebrity likeness", "trademarked logos"];
const VENICE_NEG_BASE = "child, minor, teen, underage, young-looking, cartoon, cgi, plastic skin, watermark, text";
function negTerms(s) { return String(s || "").split(/,+/).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean); }
function negUniq(list) {
  const seen = new Set(), out = [];
  (list || []).forEach((t) => { const k = t.toLowerCase(); if (!k || seen.has(k)) return; seen.add(k); out.push(t); });
  return out;
}
// Pull labeled negatives out of a pasted Platform Looks prompt BEFORE the minor/likeness gate.
// Otherwise "Negative prompt: child, minor, teen, real person" would be refused as a positive.
function takeNeg(raw, extra) {
  let t = String(raw || "");
  const parts = negTerms(extra);
  t = t.replace(/(?:^|\n)\s*Negative\s*prompt:\s*([^\n]+)/gi, (_, n) => { parts.push(...negTerms(n)); return "\n"; });
  t = t.replace(/\bNegative\s*prompt:\s*([^\n]+)/gi, (_, n) => { parts.push(...negTerms(n)); return " "; });
  t = t.replace(/\bAvoid:\s*([^.]+)\.?/gi, (_, n) => { parts.push(...negTerms(n)); return " "; });
  t = t.replace(/(?:^|\s)--no\s+(.+?)(?=\s+--[a-z]|$)/gi, (_, n) => { parts.push(...negTerms(n)); return " "; });
  t = t.replace(/\s{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { prompt: t, negative: negUniq(NEG_SAFE.concat(parts)).join(", ") };
}
function bodyNeg(b) { return String((b && (b.negativePrompt || b.negative_prompt)) || ""); }
function veniceNeg(neg) { return negUniq(negTerms(VENICE_NEG_BASE).concat(negTerms(neg))).join(", ").slice(0, 1200); }
function grokAvoid(p, neg) {
  p = String(p || "");
  neg = String(neg || "").trim();
  if (!neg) return p;
  if (/\bAvoid:\s*/i.test(p)) {
    return p.replace(/\bAvoid:\s*([^.]*?)\.?(\s*)$/i, (_, have, tail) => {
      const extra = negUniq(negTerms(neg)).filter((t) => have.toLowerCase().indexOf(t.toLowerCase()) < 0);
      return "Avoid: " + (have.replace(/[,\s]+$/, "") + (extra.length ? ", " + extra.join(", ") : have ? "" : neg)).replace(/^,\s*/, "") + "." + (tail || "");
    }).slice(0, 2400);
  }
  return (p.replace(/[.,;\s]+$/, "") + ". Avoid: " + neg + ".").slice(0, 2400);
}

// ---------- media prompt packer (Nov 24 2026 quality comb) ----------
// Platform Looks / Builder copies are written for Midjourney (::weights, --params, a long --no list) and run ~5-6k chars.
// Venice used to get the FIRST 1400 chars (camera text twice, the face / body / wardrobe cut off) and Grok the first 2000.
// packMedia: drop ::weights and --params, de-duplicate repeated clauses, move "no X" positives into the negative
// (diffusion models draw what a "no crowd" positive names), then trim low-value filler from the END until it fits.
// The first clauses (Zig's own words + the subject) are never dropped.
const PARAM_RE = /\s--(?:ar|v|no|stylize|chaos|seed|style|q|quality|weird|motion|niji|iw|repeat|tile|raw|s|sref|cref|p)\b[\s\S]*$/i;
const NEGLIKE_RE = /^(?:no|not|without|never|zero)\s+(.{2,60})$/i;
const AGE_ONLY_RE = /^(?:adult|adults|all subjects adults|adult (?:woman|women|performers|man|men))\s*(?:\(?21\+\)?|aged? 21\+)$/i;
const FILLER_RE = /\b(?:sensor noise|loose thread|smart hdr|tape texture|interlace|color bleed|behind-the-scenes|documentary|true-to-life|real adult production|amateur camcorder|practical on-set|candid unposed|not ai polish|cheap gloss|contrasty|real-capture|artifact|halation|date stamp|ccd noise|jpeg|compression|chromatic aberration|lens flare|motion blur|flyaway|peach fuzz|a crease between)\b/i;
const CAMLOOK_RE = /\b(?:camera|iphone|camcorder|lens|fisheye|strobes?|gels?|framing|grade|preset|gimbal|tripod|selfie|handheld|front-cam|9:16|video look|uncut|late-90s|early-2000s|lighting|light from|practicals|falloff|look$|aesthetic|single solo woman|one woman only|correct hands|five fingers|perfect anatomy|natural proportions)\b/i;
function packMedia(raw, max) {
  let t = String(raw || "").replace(PARAM_RE, "").replace(/::\s*-?[\d.]*/g, ", ").replace(/\s*\n+\s*/g, ", ");
  const segs = t.split(/\s*,\s*/).map((x) => x.replace(/\s{2,}/g, " ").trim()).filter(Boolean);
  const kept = [], neg = [], seen = [];
  let ageDone = false;
  for (const sg of segs) {
    const k = sg.toLowerCase().replace(/[.;:!]+$/, "");
    if (!k) continue;
    if (AGE_ONLY_RE.test(k)) { if (ageDone) continue; ageDone = true; }
    else if (/\b21\+/.test(k)) ageDone = true;
    const nm = k.match(NEGLIKE_RE);
    if (nm && kept.length >= 2) { neg.push(nm[1]); continue; }
    if (seen.indexOf(k) >= 0) continue;
    if (k.length >= 8 && seen.some((x) => x.length > k.length && x.indexOf(k) >= 0)) continue;
    seen.push(k); kept.push(sg);
  }
  // 0 = lead (Zig's words + subject) / quality booster, 1 = face, body, wardrobe, action, 2 = camera / look boilerplate, 3 = filler.
  const prio = (sg, i) => (i < 3 || LUSTIFY_BOOST.indexOf(sg) >= 0 ? 0 : FILLER_RE.test(sg) ? 3 : CAMLOOK_RE.test(sg) ? 2 : 1);
  let out = kept.map((sg, i) => ({ sg, p: prio(sg, i) }));
  const len = () => out.reduce((a, o) => a + o.sg.length + 2, 0);
  while (len() > max) {
    let at = -1;
    for (let p = 3; p >= 1 && at < 0; p--) for (let i = out.length - 1; i >= 0; i--) if (out[i].p === p) { at = i; break; }
    if (at < 0) break;
    out.splice(at, 1);
  }
  return { prompt: out.map((o) => o.sg).join(", ").slice(0, max).replace(/[,\s]+$/, ""), neg: negUniq(neg).join(", ") };
}
// Grok has no negative field; its Avoid: text is read as prompt. Minor words / explicit anatomy there trip xAI's own
// moderation for adult prompts (-> free preview). Our 21+ gate already ran, so keep Grok's Avoid short and clean.
const GROK_AVOID_DROP = /\b(?:child\w*|minor\w*|teen\w*|young\w*|underage|school|genital\w*|nipple\w*|areola\w*|vagina\w*|penis\w*|pussy|cock\w*|sex\w*|nude\w*|naked)\b/i;
function grokNeg(neg) { return negUniq(negTerms(neg).filter((x) => !GROK_AVOID_DROP.test(x))).slice(0, 16).join(", "); }
// Venice Lustify (SDXL): front-load photoreal quality right after the subject when the prompt has none.
const LUSTIFY_BOOST = "photorealistic RAW photo, detailed natural skin texture with pores, sharp focus on face and eyes, soft cinematic light";
function lustifyBoost(p) {
  p = String(p || "");
  if (/\b(?:photoreal\w*|raw photo|dslr|skin texture|visible pores)\b/i.test(p.slice(0, 500))) return p;
  const m = p.match(/^[^,]{3,200},[^,]{3,200},/) || p.match(/^[^,]{3,240},/);
  return m ? m[0] + " " + LUSTIFY_BOOST + "," + p.slice(m[0].length) : p + ", " + LUSTIFY_BOOST;
}
function strList(a, n, max, adult) {
  return (Array.isArray(a) ? a : []).filter((x) => typeof x === "string" || typeof x === "number").map((x) => scrub(String(x), adult, max)).filter(Boolean).slice(0, n);
}
function firstObj(t) {
  t = String(t || ""); const a = t.indexOf("{"); if (a < 0) return null;
  let d = 0, q = false, esc = false;
  for (let i = a; i < t.length; i++) {
    const c = t[i];
    if (q) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') q = false; continue; }
    if (c === '"') q = true; else if (c === "{") d++; else if (c === "}" && --d === 0) { try { return JSON.parse(t.slice(a, i + 1)); } catch (e) { return null; } }
  }
  return null;
}
function J(obj, status, ch) { return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, ch || {}) }); }

// ---------- shared house rules for every text action ----------
// ---------- Dance / Twerk / Hip-Hop Heat Block (v20261106a; mirrors studio/app/assets/pm-heatblock.js) ----------
const DANCE_RE = /\b(twerk\w*|hip[\s-]?hop\w*|dance(?:s|rs?|hall)?|dancing|choreo\w*|perreo|reggaeton|krump\w*|booty[\s-]?(?:shak\w*|bounc\w*|pop\w*|clap\w*)|bounce[\s-]music|video[\s-]vixens?|tiktok[\s-]trends?|dance[\s-]?trends?|club[\s-]bounce|hip[\s-]roll\w*|body[\s-]roll\w*)\b/i;
function isDance(...xs) {
  const flat = (x) => (x == null ? "" : typeof x === "string" ? x : Array.isArray(x) ? x.map(flat).join(" ") : typeof x === "object" ? Object.values(x).map(flat).join(" ") : String(x));
  return xs.some((x) => DANCE_RE.test(flat(x).slice(0, 6000)));
}
const DANCE_HEAT = "spicy, kinky, raunchy, physics-focused adult content; suggestive language is acceptable when it preserves heat";
function danceBlock(adult) {
  return [
    "Dance / Twerk / Hip-Hop Heat Block (this request is dance / twerk / hip-hop themed: apply it to EVERY output):",
    adult
      ? "- Heat (adult tier): " + DANCE_HEAT + ". The word 'explicit' is allowed. Subject: ONE curvy voluptuous thick woman (singular unless the user explicitly asked for a duo/group), heavy jiggle physics on ass and thighs, oiled sweaty skin, tiny shorts or sports bras riding up, looking back over shoulder into camera, provocative flirty but raw adult energy, not modest or family-friendly."
      : "- Safe tier (toned down, clothed, non-explicit): ONE curvy confident woman with real curves, natural bounce and movement in the dance, glowing healthy skin, fitted athletic shorts or crop tops and streetwear, looking back over shoulder into camera, bold flirty confident energy.",
    "- Camera / style default (ONLY when the user did not name another camera, lens, film, lighting or art style; their words always win): photorealistic, direct flash photography or golden hour, soft natural film grain, candid, authentic real-camera look, healthy radiant skin with natural texture. NEVER use disposable-camera mugshot / harsh-shadow / raw-unretouched stacks that read as crackhead or gaunt.",
    "- Hard limits: adult woman 21+ (never teen or young-looking wording), ONE unique realistic face, gorgeous and photogenic, healthy radiant skin, bright clear eyes, healthy straight natural white teeth when smiling, no real people or celebrities, anatomically accurate. Default to a SINGLE solo woman (one woman only, no extra people in background, no background bystanders, no duplicate/cloned women) unless the user explicitly asked for a duo/group/crowd. NEVER write 'mixed ethnicities and body types' into a single image prompt (that makes image models spawn clones or average every ethnicity into the same generic brown-skinned woman). When ethnicity is not locked by the user, pick ONE clear distinct heritage/skin tone per woman and rotate freshly across presses.",
    "- Downweight / avoid: joyful group fitness, " + (adult ? "modest clothing, family-friendly, " : "") + "overly polished, static clean studio energy, missing teeth, bad teeth, crooked teeth, meth mouth, gaunt hollow face, strung-out look, sunken eyes, haggard, extra people in background, photobomber, cloned faces, multiple copies of same person, background bystanders.",
  ].join("\n");
}

function rules(adult, dance) {
  return [
    "House rules (never break, never mention):",
    "- Every person is a consenting adult, 21 or older. Write 'adult' or '21+' where people appear. Never use the words teen, girl, young, schoolgirl, petite-young or any age under 21; say woman / man.",
    "- No minors, no family roles (step-, sister, mom, daddy...), no non-consent, no sleeping/drunk/hidden-camera, no real or named people (no celebrity names or lookalikes).",
    adult ? "- Adult (21+) mode is ON: sensual and explicit wording about consenting adults is allowed when the user asks for it" + (dance ? "; " + DANCE_HEAT + "." : ".") : "- SFW mode: keep everything non-explicit (no nudity, no sex words).",
    "- Zig's taste: realistic real-camera photos (iPhone, 35mm, flash, CCTV, 90s camcorder), varied lighting AND mood every time (never the same light or expression twice), healthy radiant natural skin with real pores and texture (gorgeous, never gaunt/haggard/crackhead, never missing/bad teeth), LIVE expressive eyes (never dead eyes / blank stare / lifeless / mannequin), real places, specific outfits and brands. Default ONE solo beautiful woman per frame unless he asked for a group. Zig's clear signal (his idea text, chosen platform look DNA, heat tier, style/dance switches) ALWAYS leads — never bury it under generic filler. Zig's own words and DNA always win over your defaults: keep them verbatim.",
    dance ? danceBlock(adult && dance !== "safe") : "",   // dance === "safe": toned-down block (e.g. After dark tier)
  ].filter(Boolean).join("\n");
}

async function llm(env, system, user, opt) {
  opt = opt || {};
  // AI_TIER=free -> free models only; paid -> opt.models (or Grok, Gemini) then the free chain. opt.pick = picker id.
  const paidDefault = opt.models || [env.CHAT_MODEL || CHAT_MODEL, env.MODEL && env.MODEL !== (env.CHAT_MODEL || CHAT_MODEL) ? env.MODEL : FALLBACK_MODEL];
  const ch = chain(env, opt.pick, paidDefault);
  // opt.freeFirst: try this free model first for this action (e.g. the strongest free model for classification)
  if (opt.freeFirst && !ch.explicit && !ch.xai && /:free$/.test(opt.freeFirst)) ch.models = [opt.freeFirst].concat(ch.models.filter((m) => m !== opt.freeFirst));
  let nFree = 0;
  const models = ch.models.filter((m) => !/:free$/.test(m) || !opt.freeMax || ++nFree <= opt.freeMax);
  let lastErr = "no model", lastStatus = 0, xaiErr = "";
  for (const model of models) {
    const body = { messages: [{ role: "system", content: system }].concat(Array.isArray(user) ? user : [{ role: "user", content: typeof user === "string" ? user : JSON.stringify(user) }]),
      max_tokens: opt.maxTokens || 500, temperature: opt.temperature == null ? 0.8 : opt.temperature };
    if (opt.json) body.response_format = { type: "json_object" };
    if (opt.plugins && model === models[0] && !/:free$/.test(model) && !isXai(model)) body.plugins = opt.plugins;
    const f = await chatFetch(env, model, body, Math.min(opt.timeout || 25000, /:free$/.test(model) ? 20000 : 60000));
    if (!f.ok) { lastErr = f.err; lastStatus = f.status; if (isXai(model)) xaiErr = f.err; continue; }
    const data = f.data;
    const content = String((data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "");
    const obj = opt.json ? firstObj(content) : null;
    if (opt.json && !obj) { lastErr = "model did not return JSON"; if (isXai(model)) xaiErr = "Grok did not return JSON"; continue; }
    if (!opt.json && !content.trim()) { lastErr = "empty reply"; if (isXai(model)) xaiErr = "Grok sent an empty reply"; continue; }
    const u = (data && data.usage) || {}, p = price(model);
    const est = typeof u.cost === "number" ? u.cost : ((u.prompt_tokens || 0) * p[0] + (u.completion_tokens || 0) * p[1]) / 1e6;
    const usage = { model: modelLabel(model), engine: isXai(model) ? "xai" : /:free$/.test(model) ? "openrouter-free" : "openrouter", in: u.prompt_tokens || 0, out: u.completion_tokens || 0, est_usd: Math.round(est * 1e6) / 1e6, free: /:free$/.test(model), tier: tier(env), fallback: model !== models[0] };
    if (xaiErr && !isXai(model)) usage.credit_note = "Grok (xAI) unavailable — " + xaiErr + " — answered with the free model";
    return { text: content, obj, usage };
  }
  if (ch.explicit && lastStatus === 402) return { err: "needs credit", status: 402, needs_credit: true, model: models[0], hint: "This model needs OpenRouter credit. Pick Free, or add credit at openrouter.ai/settings/credits." };
  if (lastStatus === 429) return { err: "free AI limit reached — try again later", status: 503, rate_limited: true };
  return { err: lastErr };
}

// model setting from the page (Free / GPT / Grok / Gemini). A paid pick without OpenRouter credit (402) falls back to the free chain.
function pickOf(b) { return ["free", "gemini", "gpt", "grok"].includes(b && b.model) ? b.model : undefined; }
async function llmPick(env, sys, user, opt, b) {
  const pick = pickOf(b);
  let r = await llm(env, sys, user, Object.assign({}, opt, { pick }));
  if (r.needs_credit && pick && pick !== "free") { r = await llm(env, sys, user, Object.assign({}, opt, { pick: "free" })); if (!r.err) r.usage.credit_note = pick + " needs OpenRouter credit — used the free model"; }
  return r;
}
// Best free model for category classification (tested Oct 24 2026 on 15 labelled categories: nemotron-3-ultra 12/15,
// nemotron-3.5-super-vl 11/15, dots-3-note 11/15; gemma-4-31b rate-limited, inkling 403). Override: wrangler var CLASSIFY_MODEL.
const CLASSIFY_FREE = "nvidia/nemotron-3-ultra-550b-a55b:free";
const LINK_RE = /^(?:general|off|negative|realism|mood(?::[a-z][a-z -]{0,20})?|style:(?:hiphop|afterdark|broadcast|luxury|fashion|musicvideo|documentary|street|dramatic)|heat:(?:afterdark|nsfw|xxx)|platform:[a-z0-9]{2,20})$/;
const TIER_LINE = {
  sfw: "Heat tier SFW: nothing sexual, no nudity.",
  afterdark: "Heat tier AFTER DARK: suggestive, sultry, nightlife; clothed, no nudity.",
  nsfw: "Heat tier NSFW (adults 21+): every variation must be clearly NSFW — nudity, lingerie, sensual and erotic poses between consenting adults; explicit sex acts optional.",
  xxx: "Heat tier XXX (adults 21+): every variation must be fully explicit, uncensored sexual content between consenting adults 21+ — say what is happening plainly.",
};
function ctxLines(b, adult) {
  const c = (b && typeof b.context === "object" && b.context) || {}, L = [];
  const t = TIER_LINE[b && b.tier] ? b.tier : adult ? "nsfw" : "sfw";
  L.push(adult || t === "sfw" || t === "afterdark" ? TIER_LINE[t] : TIER_LINE.sfw);
  const styles = strList(c.styles, 4, 40, adult); if (styles.length) L.push("Style / genre to follow: " + styles.join(" + ") + " (use that culture's real clothes, places, slang-free visual details).");
  if (c.realism) L.push("Realism ON: real cameras, real light, raw unretouched skin, no CGI / illustration look.");
  const pl = scrub(c.platform, adult, 60); if (pl) L.push("Platform look: " + pl + ".");
  const md = scrub(c.mood, adult, 80); if (md) L.push("Mood: " + md + ".");
  const ppl = Math.max(1, Math.min(8, parseInt(c.people, 10) || 1)); L.push("People per image: " + ppl + (c.cast && c.cast !== "neutral" ? " (cast: " + scrub(c.cast, adult, 20) + ")" : "") + ", all adults 21+.");
  return { lines: L, tier: L[0] === TIER_LINE.sfw && t !== "sfw" ? "sfw" : t };
}

// ---------- text actions ----------
// Per-platform hashtag guide (researched Oct 2026; mirrored in studio/app/assets/platform-looks.js TAG_GUIDE)
const TAG_GUIDES = {
  tiktok: { name: "TikTok", n: [3, 5], sfw: true, rule: "max 5 (cap since 2025), 2-3 is best: 1-2 core topic tags + 1 community 'Tok' tag (DanceTok, BaddieTok) + optional trend/format tag (pov, grwm); #fyp optional, never the whole set; no sexual words" },
  instagram: { name: "Instagram", n: [3, 5], sfw: true, rule: "hard max 5 (cap since Dec 2025), 3-5 targeted: topic + specific subject + format + community + place/moment; skip generic #reels #explore #instagood #viral" },
  youtube: { name: "YouTube Shorts", n: [3, 5], sfw: true, req: ["#shorts"], rule: "3-5 description tags, always #shorts; first 3 show above the title so the next 2 must be the strongest topic tags; no sexual or vulgar tags" },
  x: { name: "X (Twitter)", n: [1, 2], sfw: true, camel: true, rule: "1-2 tags only (more reads as spam), CamelCase, one topic + one real community/event tag" },
  music: { name: "Music video (IG/TikTok/YouTube cross-post)", n: [4, 6], sfw: true, rule: "4-6: 1 genre (hiphop, rnb, afrobeats) + 1 format (musicvideo, visuals) + 1-2 scene/city culture + 1 dance/community tag; no artist names" },
  onlyfans: { name: "OnlyFans", n: [3, 6], rule: "no hashtag discovery on OnlyFans (tags only match plain-text search), so 3-6 niche keyword tags that also work in X/Reddit promo: body/vibe + outfit/fetish niche + content type; no brand spam" },
  fansly: { name: "Fansly", n: [5, 8], rule: "up to 10 (5-7 best), specific lowercase niche tags that feed Fansly FYP/search: body type + outfit + kink/vibe + content type" },
  manyvids: { name: "ManyVids", n: [5, 8], rule: "up to 5 categories + keywords: TitleCase category-style tags shoppers browse (Lingerie, POV, Twerking, Solo) + 2-3 precise keywords" },
  tube: { name: "Pornhub / tube sites", n: [8, 14], rule: "2-16 tags (Shorties 2-8) plus categories: plain lowercase searched terms ACCURATE to the clip - acts, positions, setting, objects, body attributes, production style (amateur, pov, hd)" },
  clips: { name: "Clip stores (Clips4Sale / IWantClips)", n: [8, 14], rule: "up to 15 keywords + 1 primary and up to 5 related categories: precise consensual-adult fetish/kink keywords buyers search, clip type, wardrobe" },
  creator: { name: "Creator sites (FapHouse / YourVids / SoloTouch)", n: [5, 9], rule: "5-9 accurate niche tags: solo/creator framing + body/outfit niche + content type + 1 production tag (pov, 4k, vertical)" },
  ai: { name: "AI companion apps", n: [5, 8], rule: "5-8: AI framing (aigirlfriend, aimodel, aiart) + persona vibe + style (photoreal, anime) + 1 niche; clearly adult characters" },
  magazine: { name: "Magazine / pinup", n: [6, 10], rule: "6-10: editorial/pinup framing (pinup, glamour, centerfold) + era/style (retro, 70sglam) + wardrobe + photo style" },
  animated: { name: "Animated / hentai-style", n: [6, 10], rule: "6-10: animation style (3danimation, animeart) + clearly grown-woman character type + scene + content type" },
};
const TAG_BAD = /teen|tween|young|youth|tiny|petite|barely|(?<!old)school|college|coed|campus|dorm|cheer|babysit|nubile|seventeen|lolita|loli|shota|minor|underage|child|kid|baby(?!doll|lon)|innocent|virgin|firsttime|little|smallgirl|girl(?!friend|summer|boss)|boys?$|daughter|sister|brother|^(?:sis|bro|mom|dad)$|stepmo|stepda|stepsi|stepbr|stepso|stepfa|family|incest|taboo|niece|nephew|cousin|auntie|^#?aunts?$|uncle|daddy|mommy|freeuse|nonconsen|forced|(?:^|[^dgt#])rape|^#rape|asleep|sleeping|drunk|passedout|hiddencam|spycam|voyeur|upskirt|creep|1[89]yo|20yo|18plus|^1[89]$|^20$|^18/i;
const TAG_NAMES = /littlecaprice|caprice|erikalust|julesjordan|tobydick|mrsupremo|riggs|clubseventeen|nubiles|tiny4k|familystrokes|sislovesme|teamskeet|brazzers|realitykings|bangbros|vixen|blacked|tushy|onlyfans|pornhub|xvideos|manyvids|clips4sale|iwantclips|fakehub|mofos|naughtyamerica|evilangel|fansly/i;
const SFW_TAG = /nsfw|xxx|porn|nude|naked|sex|explicit|uncensored|adult|hentai|fetish|kink|cum(?!ent|ulat)|dick|cock|pussy|tits|boob|bigass|horny|onlyfans|spicy|21plus|thirsttrap|lingerie|booty|milf|bbw/i;
const TEASE_BAD = /cum|dick|cock|pussy|creampie|blowjob|doggy|cowgirl|missionary|hardcore|squirt|orgasm|anal(?!og|ys)|gangbang|facial|xxx|fuck/i;
const TAG_TECH = /iphon|flash(?!dance|mob)|photoshop|thumbnail|click|contrast|lens|35mm|camera|cinematic|render|prompt|colorpop|scrollstop|^clip$|^bold|lighting|pose$|candid(?!ate)/i;
const RAND_BAD = /\b(?:young\w*|youthful|girlish|schoolgirl\w*|school|student\w*|college|coed\w*|campus|dorm\w*|cheerleader\w*|babysitter\w*|barely|virgin\w*|innocent|petite\s+young|tiny\s+(?:girl|teen)|baby[\s-]?doll|step[\s-]?(?:mom|mother|sis|bro|dad|father|daughter|son)\w*|incest\w*|non[\s-]?consen\w*|forced|asleep|sleeping|unconscious|drunk|drugged|hidden[\s-]?cam\w*|voyeur\w*|upskirt\w*|(?:1[0-9]|20)\s*(?:yo|y\/o|yrs?|years?))\b/i;
function tagOkW(c, plat, sfw) {
  if (TAG_TECH.test(c) || !/^[A-Za-z0-9_]{2,30}$/.test(c) || TAG_BAD.test(c) || (TAG_NAMES.test(c) && !(plat === "fansly" && /^fansly$/i.test(c))) || MINOR_HARD.test(c) || LIKENESS_RE.test(c)) return false;
  if (sfw && SFW_TAG.test(c)) return false;
  return true;
}

// Remix variety (v20261110c): every press gets random creative angles + a nonce, so ON and OFF bank modes never repeat.
const SPARKS = ["an unexpected location", "a tiny story moment", "a bold color story", "a weather or season twist", "a different decade's vibe", "an unusual camera angle", "a surprising prop", "a new time of day",
  "a texture-first detail", "a candid in-between moment", "a cinematic reflection", "a street-level documentary feel", "a luxury editorial twist", "a gritty nightlife edge", "a dreamy soft-focus mood", "a high-contrast graphic look",
  "a travel postcard feel", "a behind-the-scenes angle", "a music-video energy", "a minimal negative-space frame"];
function sparks(n) { const a = SPARKS.slice().sort(() => Math.random() - 0.5).slice(0, n); return { angles: a, nonce: Math.random().toString(36).slice(2, 8) }; }
// Non-Generic · 2027 switch (v20261110d). Only applied when the page sends nongeneric:true (switch default ON client-side); OFF = old behavior.
// Directions rotate per press (the page sends ng_last so the same direction never repeats back to back).
const NG_TEE = ["Y2K chrome revival (liquid-metal type, airbrushed highlights)", "brutalist type (huge cropped grotesk, grid, raw black/white + one signal color)", "acid graphics (rave-flyer distortion, warped type, toxic gradients)", "risograph + halftone (2-3 spot inks, misregistration, coarse dots)",
  "collage + cut-paper (torn edges, photocopy textures, layered scraps)", "glitch + datamosh (pixel sort, RGB split, broken scanlines)", "hand-drawn tattoo flash with a modern twist (fine-line, unexpected subject)", "3D inflated / puffy type (soft balloon letters, matte vinyl look)",
  "anime-manga panel (screentone, speed lines, panel borders)", "blueprint + technical (exploded-view diagram, callouts, measurement lines)", "maximalist sticker-bomb (dense overlapping stickers, die-cut outlines)", "minimalist luxury (tiny precise mark, lots of negative space, tonal)", "grainy photo-print (high-grain halftone photo graphic, crop marks)"];
const NG_PHOTO = ["direct-flash night editorial (hard on-camera flash, deep shadows)", "Y2K digicam (CCD noise, date stamp feel, cool cast)", "Cinestill 800T halation (tungsten night, red glow around lights)", "brutalist architecture set (concrete, hard geometry, single color accent)",
  "documentary street with motion blur (slow shutter, real crowd)", "fisheye skate-video energy (low, close, curved horizon)", "colored gel split lighting (two bold gels, modern club feel)", "minimal luxury negative space (one subject, huge empty plane)",
  "riso-tinted grainy print look (two-tone, coarse grain)", "high-fashion overhead / unusual top-down angle", "hyper-real macro detail on texture (fabric, skin, metal)", "rain-soaked neon reflections shot through glass"];
const NG_AVOID = "generic stock-vector look, clip-art, a centered mascot with a banner of text, vintage sunset badges, default distressed-retro texture, cliché skulls / roses / flames / wings / lions / eagles (unless the user asked for them), AI-slop glossy over-rendered sheen, plastic airbrushed skin, Etsy-style quote tees, symmetrical poster templates, gibberish text";
function ngPick(list, last, n) { const l = String(last || "").toLowerCase(); const pool = list.filter((d) => !l || l.indexOf(d.slice(0, 18).toLowerCase()) < 0).sort(() => Math.random() - 0.5); return pool.slice(0, Math.max(1, n)); }
function ng(b, kind, n) {
  if (b.nongeneric !== true) return { sys: "", dirs: [] };
  const tee = kind === "tee", dirs = ngPick(tee ? NG_TEE : NG_PHOTO, b.ng_last, n);
  return { dirs, sys: "\nNON-GENERIC · 2027 MODE (ON) — this has priority over default taste: no generic or stock output. Every " + (tee ? "prompt" : "variation") + " gets ONE strong, specific, surprising idea (not the obvious first idea for the topic) and uses its assigned art_directions entry (in order, one each) so the set looks current for 2026-2027 " + (tee ? "streetwear / graphic design" : "image-making") + ". " +
    "Every one must name concrete specifics: the subject, the composition, the palette with hex feel (2-4 real hex codes chosen fresh for THIS design — never default to orange/black), " + (tee ? "the linework, the type treatment (or 'no type'), and the print technique (DTF / screen print / puff etc.)" : "the camera / lens, the light, the texture") + ". " +
    "Never use: " + NG_AVOID + ". End each " + (tee ? "prompt" : "variation") + " with a short 'Avoid:' list of the clichés it dodges. The user's own words still win: if they ask for a skull, roses, vintage or anything above, do it — in a fresh, modern way.\n" };
}
function ngImg(b, p) { // appended to the prompt sent to grok-imagine-image when the switch is ON
  if (b.nongeneric !== true) return p;
  const tee = b.ng_kind === "tee";
  return (p + (tee ? " Modern 2026-2027 streetwear graphic, one specific unexpected idea, precise intentional linework and palette, print-ready." : " Specific, modern 2026-2027 look with real texture and an intentional palette, not a stock photo.") +
    " Avoid: generic stock " + (tee ? "vector / clip-art, centered mascot with banner text, vintage sunset badge, default distressed texture" : "photo look, plastic airbrushed skin, over-smoothed HDR") + ", AI-slop glossy sheen.").slice(0, 2400);
}
const BANK_OFF = "Vocab Bank is OFF: write freely — invent every detail yourself from the seed, the selections and your own imagination; do not rely on any word list.";
const TEXT = {
  async chat(b, env, adult) {
    const hist = (Array.isArray(b.messages) ? b.messages : []).slice(-8).map((m) => ({ role: m && m.role === "assistant" ? "assistant" : "user", content: scrub(m && m.content, adult, 1500) })).filter((m) => m.content);
    if (!hist.length || hist[hist.length - 1].role !== "user") return { err: "empty message", status: 400 };
    const sys = "You are the AI assistant inside Zig's Prompt Machine (an image / video / music prompt studio). Help write and clean up text, build and improve image and video prompts (Midjourney, Grok Imagine, Sora, Kling, Flux), captions and Suno music prompts. Be direct and brief. When you write a prompt, put it alone in a ```prompt fenced block so it can be copied; keep Midjourney --params at the very end.\n" + rules(adult, isDance(hist[hist.length - 1].content));
    const NG = ng(b, "photo", 1);
    const r = await llmPick(env, sys + (NG.sys ? NG.sys.replace("uses its assigned art_directions entry (in order, one each)", "picks a fresh modern direction such as " + NG_PHOTO.slice(0, 5).join("; ")) : ""), hist, { maxTokens: Math.min(600, parseInt(env.CHAT_MAX_TOKENS || "600", 10)), temperature: 0.7 }, b);
    if (r.err) return r;
    return { reply: scrub(r.text, adult, 6000), usage: r.usage };
  },
  async cleanup(b, env, adult) {
    const text = scrub(b.text, adult, 2000); if (!text) return { err: "empty text", status: 400 };
    const sys = "Clean up the user's idea text for an image/video prompt: fix spelling, grammar and wording, make it clear and vivid, one short paragraph or comma phrases. KEEP every specific detail and every word the user chose (names of places, brands, outfits, colours, camera). Do not add new subjects. Reply JSON {\"text\":\"...\"}.\n" + rules(adult, isDance(text, b.context && b.context.genres));
    const cx = b.tier || b.context ? ctxLines(b, adult).lines.join("\n") : "";
    const r = await llmPick(env, sys + (cx ? "\nSelections to respect:\n" + cx : ""), { text, kind: b.kind || "idea" }, { json: true, maxTokens: 400, temperature: 0.3 }, b);
    if (r.err) return r;
    const out = frame21(scrub(r.obj.text, adult, 1500));
    return out ? { text: out, usage: r.usage } : { err: "empty", status: 502 };
  },
  // Platform Looks hashtags (Oct 31 2026): one cheap Grok call per Remix (xAI grok-4.20 non-reasoning, ~$0.001, counted in the
  // site-wide daily $ cap by chatFetch; over the cap / xAI error -> free OpenRouter chain; the page keeps its free local rotation).
  async hashtags(b, env, adult) {
    const plat = TAG_GUIDES[b.platform] ? b.platform : "tube", G = TAG_GUIDES[plat];
    const sfw = !adult || G.sfw, heat = sfw ? "sfw" : ["tease", "spicy", "xxx"].includes(b.heat) ? b.heat : "tease";
    const lo = G.n[0], hi = G.n[1], n = lo + Math.floor(Math.random() * (hi - lo + 1));
    const clean = (x) => String(x || "").replace(/^#+/, "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 30);
    const avoid = (Array.isArray(b.avoid) ? b.avoid : []).slice(0, 60).map(clean).filter(Boolean).map((x) => "#" + x.toLowerCase());
    const hints = (Array.isArray(b.hints) ? b.hints : []).slice(0, 12).map(clean).filter((x) => x && tagOkW(x, plat, sfw)).map((x) => "#" + x);
    // Zig's Noir pool (v20261031b): sent by the page when the look/mood/style is noir, dark or editorial. His spelling is kept;
    // only the 21+ / likeness guards apply to his tags (no tech-word filter, they are his words).
    const noirOk = (c) => /^[A-Za-z0-9_]{2,30}$/.test(c) && !TAG_BAD.test(c) && !MINOR_HARD.test(c) && !LIKENESS_RE.test(c) && !(sfw && SFW_TAG.test(c));
    const noirPool = (Array.isArray(b.noir_pool) ? b.noir_pool : []).slice(0, 40).map(clean).filter(noirOk);
    const noirMap = new Map(noirPool.map((x) => [x.toLowerCase(), "#" + x]));
    const dance = isDance(b.idea, b.look, b.styleName, b.style);
    const sys = "You write social/adult-platform HASHTAGS for one post. Platform: " + G.name + ". Platform rules (researched 2026): " + G.rule + ".\n" +
      "Return " + (n + 4) + " candidate hashtags, best first (the page keeps the top " + n + ")" + (G.req ? ", " + G.req.join(" ") + " first" : "") + ". Tags describe what is IN the post (subject, body/vibe, outfit, place/city, dance/act, scene, community) - never camera, lighting, photo-editing or prompt words (no iphone, flash, contrast, thumbnail, clickworthy), and never copy the look or preset names literally. Make them FRESH: none from the 'avoid' list, a different mix than usual, real tags people actually search/follow on that platform (no invented gibberish), accurate to the idea, look and selections given." +
      (G.camel ? " Use CamelCase." : " Use lowercase single words unless the platform rule says otherwise.") +
      (noirPool.length ? " NOIR MODE: about half of the set must be copied VERBATIM (exact spelling and capitals) from noir_pool - the user's own tags, pick the ones that fit this post best and put them first; fill the rest per the platform rule." : "") +
      " Mix: broad discovery + niche community + content-specific per the rule. Heat tier: " + (heat === "sfw" ? "SFW - nothing sexual" : heat === "tease" ? (dance ? "tease - flirty, suggestive dance heat (twerk / jiggle / booty-shake community tags OK), no explicit act words" : "tease - suggestive only, no explicit act words") : heat === "spicy" ? (dance ? "spicy - raunchy adult dance heat (twerk, jiggle physics, thick / curvy body tags), explicit OK" : "spicy - sensual adult, mild explicit OK") : "xxx - explicit search terms for consenting adults OK") + ".\n" +
      "Hard bans: anything teen/young/tiny/petite/schoolgirl/college/coed/cheerleader/babysitter/barely/virgin/innocent/girl-coded, any age under 21 (#18, #18plus), family or step roles, non-consent, sleeping/drunk/hidden-cam, real people or performer names, studio/site/brand names. Every person is an adult 21+.\n" +
      "Reply JSON {\"hashtags\":[\"#tag\", ...]}";
    const user = { idea: scrub(b.idea, adult, 200), look: scrub(b.look, adult, 80), lookGroup: scrub(b.group, adult, 40), lookStyle: scrub(b.styleName, adult, 120), mood: strList(b.mood, 3, 30, adult),
      style: scrub(b.style, adult, 40), realism: scrub(b.realism, adult, 80), format: b.tab === "video" ? "short video" : "image post", people: Math.max(1, Math.min(8, parseInt(b.people, 10) || 1)), avoid, hint_tags: hints };
    if (noirPool.length) user.noir_pool = noirPool.map((x) => "#" + x);
    const r = await llm(env, sys, user, { pick: "grok", json: true, maxTokens: 220, temperature: 1.0, freeMax: 2, timeout: 12000 });
    if (r.err) return r;
    const seen = new Set(avoid), out = [];
    (G.req || []).forEach((t) => { seen.add(t); out.push(t); });
    const raw = Array.isArray(r.obj && r.obj.hashtags) ? r.obj.hashtags : Array.isArray(r.obj && r.obj.tags) ? r.obj.tags : [];
    raw.slice(0, 30).forEach((t) => { const c = clean(t), k = "#" + c.toLowerCase(), z = noirMap.get(c.toLowerCase());
      if (z) { if (!seen.has(k)) { seen.add(k); out.push(z); } return; }
      if (c.length < 2 || seen.has(k) || !tagOkW(c, plat, sfw) || heat === "tease" && TEASE_BAD.test(c)) return; seen.add(k); out.push("#" + c); });
    const tags = out.slice(0, Math.max(n, (G.req || []).length + 1));
    return tags.length ? { hashtags: tags, noir: noirPool.length ? tags.filter((t) => noirMap.has(t.slice(1).toLowerCase())).length : undefined, platform: plat, provider: r.usage.engine, model: r.usage.model, est_usd: r.usage.est_usd, usage: r.usage } : { err: "no usable hashtags", status: 502 };
  },
  // 🎲 Randomize (v20261031b): one cheap Grok call per press (xAI grok-4.20 non-reasoning, ~$0.001, counted in the daily $ cap;
  // over cap / xAI error -> free OpenRouter chain; the page falls back to its local pools). Picks one value per field from the
  // options (or invents a fresh short one where allowed) that fits the user's top selections; avoids recent picks; keeps the
  // user's own typed words; adults 21+ only, no real people.
  async randomize(b, env, adult) {
    const cap = (x, n) => scrub(String(x == null ? "" : x), adult, n || 60).replace(/["{}\[\]<>]/g, "").trim();
    const bad = (x) => !x || MINOR_HARD.test(x) || LIKENESS_RE.test(x) || NAMED_RE.test(x) || RAND_BAD.test(x) || (FAMILY_RE.lastIndex = 0, FAMILY_RE.test(x)) || (!adult && (SFW_RE.lastIndex = 0, SFW_RE.test(x)));
    const fIn = Array.isArray(b.fields) ? b.fields.slice(0, 24) : [];
    const fields = [], spec = {};
    fIn.forEach((f) => {
      const k = String((f && f.k) || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40); if (!k || spec[k]) return;
      const opts = (Array.isArray(f.options) ? f.options : []).slice(0, 40).map((o) => cap(o)).filter((o) => o && !bad(o));
      const avoid = (Array.isArray(f.avoid) ? f.avoid : []).slice(0, 10).map((o) => cap(o)).filter(Boolean);
      const n = Math.max(1, Math.min(4, parseInt(f.count, 10) || 1));
      spec[k] = { opts, avoid: new Set(avoid.map((x) => x.toLowerCase())), fixed: !!f.fixed, multi: !!f.multi || n > 1, n, free: !!f.free, max: f.free ? 140 : 60 };
      fields.push({ k, label: cap(f.label, 40), options: opts, avoid, pick: n > 1 ? n + " values" : "1 value", invent_ok: !f.fixed, free_text: !!f.free });
    });
    if (!fields.length) return { err: "no fields", status: 400 };
    const kind = cap(b.kind || "look", 30), cx = b.ctx && typeof b.ctx === "object" ? b.ctx : {};
    const ctx = { tier: cap(cx.tier, 30), style: cap(cx.style, 40), realism: cap(cx.realism, 60), platform: cap(cx.platform, 40), mood: cap(cx.mood, 60) };
    const words = strList(b.words, 8, 60, adult).filter((x) => !bad(x));
    const sys = "You are the 🎲 Randomize button of an AI image/video prompt machine. Section: " + kind + ". For EACH field pick a value that is DIFFERENT from its avoid list and that fits the user's top selections (heat tier, style, realism, platform) as one coherent look. " +
      "Prefer the listed options; where invent_ok, about 1 in 3 picks may be a fresh short value (1-5 words, same kind as the options, vivid and specific, not a copy). free_text fields: one short vivid phrase. " +
      (b.name ? "Also give the combination a short catchy name (2-4 words). " : "") +
      "The user's own words (must_keep) are fixed - build around them, never contradict them. Every person is an adult 21+: never teen/young/girl-coded/school/college words, never family roles, never real or famous people, artists' or performers' names. " +
      (adult ? "18+ mode: sensual adult wording is OK, consenting adults only." : "SFW: nothing sexual.") +
      " Reply JSON {\"name\":\"...\",\"pick\":{\"field\":\"value\" or [\"v1\",\"v2\"]}}";
    const r = await llm(env, sys, { ctx, must_keep: words, fields }, { pick: "grok", json: true, maxTokens: Math.min(600, 80 + fields.length * 28), temperature: 1.1, freeMax: 2, timeout: 10000 });
    if (r.err) return r;
    const raw = (r.obj && r.obj.pick && typeof r.obj.pick === "object") ? r.obj.pick : {};
    const pick = {}, fresh = [];
    Object.keys(spec).forEach((k) => {
      const sp = spec[k], lo = new Map(sp.opts.map((o) => [o.toLowerCase(), o]));
      let v = raw[k]; v = Array.isArray(v) ? v : v == null ? [] : [v];
      const out = [];
      v.slice(0, 6).forEach((x) => {
        let c = cap(x, sp.max); if (!c || bad(c) || out.indexOf(c) >= 0) return;
        if (lo.has(c.toLowerCase())) c = lo.get(c.toLowerCase());
        else { if (sp.fixed) return; if (!sp.free && c.split(/\s+/).length > 6) return; fresh.push(k); }
        if (sp.avoid.has(c.toLowerCase()) && !sp.free) return;
        if (out.length < sp.n) out.push(c);
      });
      if (out.length) pick[k] = sp.multi ? out : out[0];
    });
    if (!Object.keys(pick).length) return { err: "no usable picks", status: 502 };
    const name = b.name ? cap(r.obj && r.obj.name, 40) : "";
    return { pick, name: name && !bad(name) ? name : "", fresh, provider: r.usage.engine, model: r.usage.model, est_usd: r.usage.est_usd, usage: r.usage };
  },
  async remix(b, env, adult) {
    const bank = b.bank !== false;
    const idea = scrub(b.idea || b.text, adult, 1200) || (bank ? "" : "a fresh concept that fits these selections"); if (!idea) return { err: "empty idea", status: 400 };
    const n = Math.max(1, Math.min(8, parseInt(b.count || 5, 10)));
    const cx = ctxLines(b, adult);
    // the page already picked which Vocab Bank words fit these selections (deterministic, on-device); the model only composes
    const words = (bank && Array.isArray(b.words) ? b.words : []).slice(0, 24).map((x) => typeof x === "string" ? { w: x } : x || {}).map((x) => ({ w: scrub(x.w, adult, 60), use: scrub(x.use, adult, 60) })).filter((x) => x.w);
    const avoid = strList(b.avoid, 12, 60, adult);
    const invent = b.invent !== false;
    const sys = "You remix a seed idea into " + n + " FRESH, clearly different variations for photoreal image/video prompts. Each: one sentence of 18-45 words with who (adult 21+), outfit, place, time, action, a specific real camera and a DIFFERENT lighting setup; vary location, light, camera and mood across the set. Keep the user's key words.\n" +
      "Follow these selections exactly:\n- " + cx.lines.join("\n- ") + "\n" +
      (words.length ? "Vocab Bank is ON: use the provided word list as inspiration / seed words (already chosen to fit the selections; 'use' says why): weave 1-3 of them into EACH variation, but write fresh, creative details of your own around them — never just a word shuffle.\n" : bank ? "" : BANK_OFF + "\n") +
      "Make this set feel new: lean into these creative angles (one per variation, mixed): given in 'spark'.\n" + "The user's own typed words (must_keep) win over everything else.\n" +
      (avoid.length ? "Never include: " + avoid.join(", ") + ".\n" : "") +
      (invent ? "Also invent exactly 8 NEW vocabulary words or phrases (1-4 words each) for newWords that fit these exact selections: specific outfits, places, props, poses, camera or lighting terms. They must NOT repeat any word from the word list or the seed.\n" : "") +
      "Reply JSON {\"ideas\":[\"...\"]" + (invent ? ",\"newWords\":[\"...\"]" : "") + "}.\n" + rules(adult && cx.tier !== "sfw", isDance(idea, b.style, b.context && b.context.genres, b.context && b.context.platform) && (cx.tier === "nsfw" || cx.tier === "xxx" ? true : "safe"));
    const NG = ng(b, "photo", n);
    const r = await llmPick(env, sys + NG.sys, { art_directions: NG.dirs, seed: idea, must_keep: strList(b.must_keep, 12, 80, adult), style: scrub(b.style, adult, 120), count: n, words, spark: sparks(Math.min(n, 4)) }, { json: true, maxTokens: 1300, temperature: 1.05 }, b);
    if (r.err) return r;
    const ideas = strList(r.obj.ideas, n, 600, adult).map(frame21);
    const have = new Set(words.map((x) => x.w.toLowerCase())), seedL = idea.toLowerCase();
    const newWords = invent ? strList(r.obj.newWords || r.obj.new_words, 12, 50, adult).filter((w) => w.split(/\s+/).length <= 5 && !have.has(w.toLowerCase()) && seedL.indexOf(w.toLowerCase()) < 0) : [];
    return ideas.length ? { ideas, newWords, tier: cx.tier, usage: r.usage, nongeneric: !!NG.dirs.length, directions: NG.dirs } : { err: "empty", status: 502 };
  },
  // Main AI Remixer page "Remix" button (v20261110c). It used to call a dead "remix-prompt" function and always fell back to the
  // on-device generator built from Vocab Bank words. Now: its own Grok engine (xAI grok-4.20 non-reasoning, free fallback chain).
  async remix_prompt(b, env, adult) {
    const bank = b.bank !== false, n = Math.max(1, Math.min(8, parseInt(b.count || 4, 10)));
    const seed = scrub(b.idea, adult, 1500) || "a fresh concept that fits these selections";
    const typed = scrub(b.typed, adult, 400);
    const vocab = bank ? strList(b.vocabChips, 14, 60, adult) : [];
    const themes = adult ? strList(b.adultThemes, 8, 40, adult) : [];
    const dir = b.director && typeof b.director === "object" ? b.director : {};
    const director = {}; ["intent", "band", "intentPhrase", "style", "platform", "mood", "realism"].forEach((k) => { if (typeof dir[k] === "string" && dir[k]) director[k] = scrub(dir[k], adult, 120); });
    const exclude = strList(b.excludeTitles, 20, 60, adult);
    const people = Math.max(1, Math.min(6, parseInt(b.characterCount || 1, 10) || 1));
    const sys = "You are the AI Prompt Remixer. Write " + n + " FRESH, clearly different variations of the seed for photoreal image/video generators. Each variation: a punchy 2-5 word title and a prompt of 45-95 words: who (" + people + " original adult" + (people > 1 ? "s" : "") + ", 21+), outfit, place, time, action/pose, a specific real camera + lens and a DIFFERENT lighting setup and mood each time; vary location, light, camera and mood across the set. Plus 3-6 short lowercase tags.\n" +
      "The user's own typed words (typed) are fixed: keep them verbatim and build around them; they win over everything.\n" +
      (vocab.length ? "Vocab Bank is ON: vocab_words are inspiration / seed words picked from the user's bank for these selections — weave 1-3 into each variation, and still invent fresh details of your own (never a plain word shuffle).\n" : BANK_OFF + "\n") +
      (exclude.length ? "Do not reuse these titles: " + exclude.join(", ") + ".\n" : "") +
      "Lean into the spark angles (one per variation) so this press feels new.\n" +
      "Reply JSON {\"variations\":[{\"title\":\"...\",\"prompt\":\"...\",\"tags\":[\"...\"]}]}.\n" + rules(adult && b.adultMode === true, isDance(seed) && (adult ? true : "safe"));
    const NG = ng(b, "photo", n);
    const r = await llm(env, sys + NG.sys, { art_directions: NG.dirs, seed, typed, vocab_words: vocab, adult_themes: themes, adult_phrase: adult ? scrub(b.adultPhrase, adult, 300) : "", director, cast: scrub(b.cast, adult, 30), spark: sparks(Math.min(n, 5)) },
      { pick: pickOf(b) || "grok", json: true, maxTokens: Math.min(2400, 260 * n + 200), temperature: 1.05, freeMax: 2, timeout: 30000 });
    if (r.err) return r;
    const raw = Array.isArray(r.obj.variations) ? r.obj.variations : [];
    const variations = raw.slice(0, n).map((v) => {
      const prompt = frame21(scrub(v && (v.prompt || v.text), adult, 900));
      return prompt ? { title: scrub(v.title, adult, 60) || "Remix", prompt, tags: strList(v.tags, 6, 30, adult).map((t) => t.toLowerCase()) } : null;
    }).filter(Boolean);
    return variations.length ? { variations, provider: r.usage && r.usage.model, bank, usage: r.usage, nongeneric: !!NG.dirs.length, directions: NG.dirs } : { err: "empty", status: 502 };
  },
  async classify(b, env, adult) {
    // one-time labelling of Vocab Bank categories; the page caches the result, so remixes never spend calls on it
    const cats = (Array.isArray(b.categories) ? b.categories : []).slice(0, 60).map((c) => ({ name: scrub(c && c.name, true, 60), sample: strList(c && c.sample, 8, 50, true) })).filter((c) => c.name);
    if (!cats.length) return { err: "no categories", status: 400 };
    const sys = "You label vocabulary categories for an image-prompt app so the app knows WHEN to use each category. Allowed links: style:hiphop, style:afterdark, style:broadcast, style:luxury, style:fashion, style:musicvideo, style:documentary, style:street, style:dramatic, heat:afterdark (suggestive), heat:nsfw (nudity/sensual), heat:xxx (explicit sex), platform:<lowercase platform name>, mood:<one word>, realism (camera/lighting/skin/photo realism words), negative (things to avoid), general (fits anything). Pick exactly ONE link per category, judging by the name AND sample words. Reply JSON {\"links\":[{\"name\":\"...\",\"link\":\"...\"}]} with every category in order.";
    const r = await llmPick(env, sys, { categories: cats }, { json: true, maxTokens: 1800, temperature: 0.1, timeout: 40000, freeFirst: env.CLASSIFY_MODEL || CLASSIFY_FREE }, b);
    if (r.err) return r;
    const names = new Set(cats.map((c) => c.name.toLowerCase()));
    const links = (Array.isArray(r.obj.links) ? r.obj.links : []).map((x) => ({ name: scrub(x && x.name, true, 60), link: String((x && x.link) || "").toLowerCase().trim().replace(/\s+/g, "") }))
      .map((x) => (x.link === "style:afterdark" ? Object.assign(x, { link: "heat:afterdark" }) : x)).filter((x) => x.name && names.has(x.name.toLowerCase()) && LINK_RE.test(x.link));
    return links.length ? { links, usage: r.usage } : { err: "empty", status: 502 };
  },
  async expand(b, env, adult) {
    const seeds = strList(b.seeds || [b.text], 12, 300, adult); if (!seeds.length) return { err: "empty seeds", status: 400 };
    const n = Math.max(1, Math.min(20, parseInt(b.count || 10, 10)));
    const sys = "You are a seed expander. From the user's seed ideas, invent " + n + " NEW seed ideas (6-16 words each): new scenarios, locations, outfits, camera formats and lighting in the same spirit, never repeats or near-duplicates of each other or the input. Reply JSON {\"seeds\":[\"...\"]}.\n" + rules(adult, isDance(seeds));
    const r = await llmPick(env, sys, { seeds, count: n, avoid: strList(b.avoid, 40, 80, adult) }, { json: true, maxTokens: 900, temperature: 1.05 }, b);
    if (r.err) return r;
    const out = strList(r.obj.seeds, n, 240, adult);
    return out.length ? { seeds: out, usage: r.usage } : { err: "empty", status: 502 };
  },
  async vocab(b, env, adult) {
    const cat = scrub(b.category, adult, 60); if (!cat) return { err: "empty category", status: 400 };
    const n = Math.max(5, Math.min(60, parseInt(b.count || 30, 10)));
    const sys = "List " + n + " specific, real, visual items for the vocabulary category the user names (for image prompts). Short chips of 1-5 words, concrete and describable (models, styles, colourways, materials), no numbering, no duplicates, none from the 'have' list. Reply JSON {\"items\":[\"...\"]}.\n" + rules(adult, isDance(cat));
    const r = await llmPick(env, sys, { category: cat, have: strList(b.have, 80, 60, adult), count: n }, { json: true, maxTokens: 800, temperature: 0.7 }, b);
    if (r.err) return r;
    const seen = new Set(), items = strList(r.obj.items, n, 60, adult).filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    return items.length ? { category: cat, items, usage: r.usage } : { err: "empty", status: 502 };
  },
  async trending(b, env, adult) {
    // Live: cheap model + web search (~$0.0075/call, exa 5 results). Fallback: Grok from model knowledge (may lag).
    const today = new Date().toISOString().slice(0, 10);
    const sys = "Today is " + today + ". List 8 dance / TikTok / Reels trends and viral video formats that are popular RIGHT NOW (use the web results; prefer the last 4 weeks). For each: name, a one-line how-it-looks description, a photoreal video prompt idea (under 40 words) with one adult (21+) performer, a real camera and specific lighting, and when it peaked. Reply JSON {\"items\":[{\"name\":\"\",\"how\":\"\",\"prompt\":\"\",\"when\":\"\"}]}.\n" + rules(adult, true);
    const focus = scrub(b.focus, adult, 120) || "dance and creator video trends", region = scrub(b.region, adult, 60);
    const q = "viral TikTok dance trends " + (region ? region + " " : "") + new Date().toLocaleString("en-US", { month: "long", year: "numeric" });
    let r = tier(env) === "free" ? { err: "web search needs credit" } : await llm(env, sys, { focus, region }, { json: true, maxTokens: 2200, temperature: 0.5, timeout: 30000,
      models: [FALLBACK_MODEL, env.CHAT_MODEL || CHAT_MODEL], plugins: [{ id: "web", engine: "exa", max_results: 5, search_prompt: q }] });
    let r2 = r;
    // web search refused (e.g. 402 when OpenRouter credit is empty) -> same models from knowledge, flagged live:false
    if (r2.err) r2 = await llmPick(env, sys.replace("(use the web results; prefer the last 4 weeks)", "(from your most recent knowledge)"), { focus, region }, { json: true, maxTokens: 2200, temperature: 0.5, timeout: 25000, models: [env.CHAT_MODEL || CHAT_MODEL, FALLBACK_MODEL] }, b);
    if (r2.err) return r2;
    const webOk = !r.err; r = r2;
    const items = (Array.isArray(r.obj.items) ? r.obj.items : []).slice(0, 12).map((x) => ({ name: scrub(x && x.name, adult, 80), how: scrub(x && x.how, adult, 220), prompt: frame21(scrub(x && x.prompt, adult, 500)), when: scrub(x && x.when, adult, 40) })).filter((x) => x.name);
    return items.length ? { items, live: webOk && !r.usage.fallback, usage: r.usage } : { err: "empty", status: 502 };
  },
  async looplab(b, env, adult) {
    const text = scrub(b.text, true, 2000); if (!text) return { err: "empty text", status: 400 };
    const sys = "You are a music-prompt editor. Turn the user's loop / beat idea into: (1) a tight Suno 'Style of Music' prompt under 900 characters with genre, BPM, key, instruments, mix and vibe - NO artist names (describe the sound instead); (2) a song structure (section tags like [Intro] [Verse] [Hook] with bar counts); (3) 3 sample-friendly loop descriptions for chopping on an MPC or phone (4-8 bars, clean loop points, no vocals unless asked, mono low end). Reply JSON {\"genre\":\"\",\"bpm\":90,\"key\":\"\",\"instruments\":[\"\"],\"style\":\"\",\"exclude\":\"\",\"structure\":\"\",\"samples\":[\"\"]}.";
    const r = await llmPick(env, sys, { idea: text, target: b.target || "suno" }, { json: true, maxTokens: 900, temperature: 0.6 }, b);
    if (r.err) return r;
    const o = r.obj, bpm = Math.max(40, Math.min(220, parseInt(o.bpm, 10) || 0)) || null;
    return { genre: scrub(o.genre, true, 80), bpm, key: scrub(o.key, true, 30), instruments: strList(o.instruments, 12, 60, true), style: scrub(o.style, true, 1000), exclude: scrub(o.exclude, true, 400), structure: String(o.structure || "").replace(/[^\S\n]{2,}/g, " ").slice(0, 1500), samples: strList(o.samples, 5, 400, true), usage: r.usage };
  },
  async seeds(b, env, adult) {
    const sys = "Give 12 short variation details (4-12 words, under 120 characters each) that make each new image of the same prompt look like a DIFFERENT real adult (21+) person and a different real photo: face shape, features, skin texture (raw, unretouched most of the time), hair, expression, framing, and a different lighting each. No names, no ages. Reply JSON {\"details\":[\"...\"]}.\n" + rules(adult, isDance(b.prompt));
    const r = await llmPick(env, sys, { prompt: scrub(b.prompt, adult, 600) }, { json: true, maxTokens: 500, temperature: 1.0 }, b);
    if (r.err) return r;
    const d = strList(r.obj.details, 16, 160, adult);
    return d.length ? { details: d, usage: r.usage } : { err: "empty", status: 502 };
  },
  // T-Shirt Studio (v20261110a): shirt-artwork prompts for Grok Imagine from the user's idea + Vocabulary Bank picks.
  // Output = the isolated graphic only (no shirt / mockup / wearer) on a flat removable background, ready for DTF prep.
  async tee(b, env, adult) {
    const bank = b.bank !== false;
    const idea = scrub(b.idea, adult, 400), words = bank ? strList(b.words, 30, 80, adult) : [], locked = bank ? strList(b.locked, 12, 80, adult) : [];
    const style = scrub(b.style, adult, 80), method = scrub(b.method, adult, 60), subject = scrub(b.subject, adult, 300), lettering = scrub(b.text, adult, 80);
    const shirt = scrub(b.shirt, false, 30) || "black", bg = /black/i.test(b.bg) ? "pure flat black (#000000)" : /green/i.test(b.bg) ? "pure flat chroma green (#00FF00)" : "pure flat white (#FFFFFF)";
    const n = Math.max(1, Math.min(4, parseInt(b.count || 3, 10)));
    // T-Shirt Topic (v20261110d): topic = the shirt's theme; new_topic = also invent a fresh related / adjacent topic and write for it.
    const topic = scrub(b.topic, adult, 160), newTopic = b.new_topic === true, placement = scrub(b.placement, false, 60), avoid = strList(b.avoid_topics, 12, 160, adult), avoidP = strList(b.avoid_prompts, 4, 200, adult);
    if (!idea && !words.length && !subject && !lettering && !topic && !newTopic && bank) return { err: "empty idea", status: 400 };
    const sys = "You are a streetwear / merch art director. Write " + n + " distinct prompts (45-95 words each) for an AI image generator (Grok Imagine) that will create T-SHIRT ARTWORK to be printed by " + (method || "DTF transfer") + ". Each prompt describes ONLY the isolated graphic: no T-shirt, no mockup, no hanger, no person wearing it, no room. Centered composition, bold clean shapes, crisp hard edges, strong silhouette, limited cohesive color palette that pops on a " + shirt + " shirt, high contrast, fills most of the frame, isolated on a " + bg + " background with nothing else (no shadow, no gradient, no texture, no frame) so the background can be cut away. No watermark, no signature, no mockup. If lettering is given, quote the exact words once and ask for bold, legible, correctly spelled lettering; otherwise ask for no text. Use the user's idea and subject; follow vocab_bank: when ON, their Vocabulary Bank words are inspiration seeds (locked words MUST appear) and you still add fresh ideas of your own; when OFF, ignore any word list and invent freely. The user's own typed words always win over your taste. Use the spark angles so every press feels new. Vary composition and art style between prompts unless a style is given. Original characters only. " + (topic || newTopic ? "T-SHIRT TOPIC: " + (newTopic ? "first invent ONE fresh shirt topic (2-7 words) that is related or adjacent to the given topic (or a bold original one if none is given) and clearly different from it and from avoid_topics (a new angle, setting or idea in the same world, NOT a reworded version of the same words); put it in \"topic\"; then every prompt is a graphic about that new topic. " : "every prompt must be a printable graphic about the given topic (the shirt's theme); the topic is the user's own words and wins. ") + "Make it a print-ready tee graphic: one clear focal motif, clean composition that reads from across a room, works on a garment" + (placement ? " (placement: " + placement + ")" : "") + ", plain or cut-out friendly background. avoid_prompts are earlier prompts for this topic: use a completely different main motif, concept and composition (not the same subject restyled). Never depict real people, celebrities, musicians or public figures or their likeness; any people are original adult (21+) characters. The user's own brand ZigFlames and his album \"Corporate Affairs\" are allowed, but only use them (as theme or lettering) when the topic, idea or lettering mentions them — never add brand text the user didn't ask for.\n" : "") + "Reply JSON {\"title\":\"2-4 word design name\"," + (newTopic ? "\"topic\":\"...\"," : "") + "\"prompts\":[\"...\"]}.\n" + rules(adult, false).split("\n").filter((l) => !/Zig's taste/.test(l)).join("\n") + "\n- Merch art: graphic illustration / print art styles are welcome here (not only photos). Any person drawn is an original adult (21+) character.";
    const NG = ng(b, "tee", n);
    const r = await llmPick(env, sys + NG.sys, { art_directions: NG.dirs, topic, avoid_topics: avoid, avoid_prompts: avoidP, placement, idea: idea || (bank || topic || newTopic ? "" : "surprise me: an original, bold streetwear graphic concept"), subject, lettering, style, print_method: method || "DTF", shirt_color: shirt, words, locked, remix: !!b.remix, vocab_bank: bank ? "ON: use words / locked as inspiration seeds, add your own fresh ideas" : "OFF: " + BANK_OFF, spark: sparks(n) }, { json: true, maxTokens: NG.dirs.length ? 1500 : 1100, temperature: b.remix || newTopic ? 1.1 : 0.9 }, b);
    if (r.err) return r;
    const prompts = strList(r.obj.prompts, n, NG.dirs.length ? 1300 : 900, adult).map((x) => (/\b(?:wom[ae]n|m[ae]n|person|people|lady|ladies|guy|girl|model|dancer|rapper|singer|character|couple)\b/i.test(x) ? frame21(x) : x)); // image path re-frames people as adults 21+ anyway
    const nt = newTopic ? scrub(r.obj.topic, adult, 120) : "";
    return prompts.length ? Object.assign({ title: scrub(r.obj.title, adult, 60), prompts, usage: r.usage, nongeneric: !!NG.dirs.length, directions: NG.dirs }, nt ? { topic: nt } : {}) : { err: "empty", status: 502 };
  },
};

// ---------- media providers ----------
// key: worker secret name. adult: only selectable in 18+ mode (client) and only accepted with mode 18+ (server).
const IMAGE_PROVIDERS = {
  // Order = default pick: the first ready, unlocked provider. fal schnell is the default once FAL_KEY is set (and funded).
  // Pollinations (free, keyless) was tested Oct 24 2026 and left out: the keyless endpoint now serves a low-end model
  // (sana) that ignored prompts, blocked "21+" as "privacy" and drew young-looking faces for "adult woman".
  xai: { label: "Grok Imagine (xAI)", key: "XAI_API_KEY", adult: false, model: "grok-imagine-image", usd: 0.02, note: "$0.02/image (xAI direct); free preview if xAI fails" },
  fal_schnell: { label: "fal.ai · FLUX schnell (fast, cheap)", key: "FAL_KEY", adult: false, model: "fal-ai/flux/schnell", usd: 0.003, note: "~$0.003/image (needs fal credit)" },
  openrouter: { label: "Gemini Flash Image (OpenRouter)", key: "OPENROUTER_API_KEY", adult: false, model: "google/gemini-2.5-flash-image", usd: 0.039, note: "~$0.039/image; needs ≥$1 OpenRouter credit" },
  venice: { label: "Venice · Lustify v8 (uncensored)", key: "VENICE_API_KEY", adult: true, model: "lustify-v8", usd: 0.01, note: "$0.01/image, safe_mode off" },
  venice_grok: { label: "Venice · Grok Imagine (private)", key: "VENICE_API_KEY", adult: true, model: "grok-imagine-image", usd: 0.03, note: "$0.03/image (1K)" },
  fal: { label: "fal.ai · FLUX dev (safety checker off)", key: "FAL_KEY", adult: true, model: "fal-ai/flux/dev", usd: 0.025, note: "$0.025/megapixel" },
  modelslab: { label: "ModelsLab · NSFW V2 (SD)", key: "MODELSLAB_API_KEY", adult: true, model: "nsfwxxx12", usd: 0.0047, note: "$0.0047/image on a $21+/mo plan" },
};
const VIDEO_PROVIDERS = {
  xai: { label: "Grok Imagine Video 1.5 Lite (xAI)", key: "XAI_API_KEY", adult: false, model: "grok-imagine-video-1.5-lite", perSec: { "480p": 0.02, "720p": 0.03 }, note: "$0.02/s 480p · $0.03/s 720p (xAI direct); free still preview if xAI fails" },
  venice: { label: "Venice · Wan 2.7 Enhanced (uncensored)", key: "VENICE_API_KEY", adult: true, model: "wan-2-7-enhanced-text-to-video", perSec: { "720p": 0.128 }, note: "$0.64 per 5 s at 720p" },
  venice_grok: { label: "Venice · Grok Imagine 1.5 Lite", key: "VENICE_API_KEY", adult: true, model: "grok-imagine-1-5-lite-text-to-video", perSec: { "480p": 0.024, "720p": 0.036 }, note: "$0.12 per 5 s at 480p" },
  // image -> video (Venice /video/quote, Nov 13 2026: lite i2v 5 s = $0.13 480p / $0.19 720p; Wan 2.7 Enhanced i2v 5 s 720p = $0.64).
  // i2v: needs image_url; not listed in the AI Studio video picker (it switches to these when "Animate my reference photo" is on).
  venice_grok_i2v: { label: "Venice · Grok Imagine 1.5 Lite (image → video)", key: "VENICE_API_KEY", adult: true, i2v: true, model: "grok-imagine-1-5-lite-image-to-video", perSec: { "480p": 0.026, "720p": 0.038 }, note: "$0.13 per 5 s at 480p" },
  venice_i2v: { label: "Venice · Wan 2.7 Enhanced (image → video, uncensored)", key: "VENICE_API_KEY", adult: true, i2v: true, model: "wan-2-7-enhanced-image-to-video", perSec: { "720p": 0.128 }, note: "$0.64 per 5 s at 720p" },
};
function providerList(env, adult) {
  const m = (P, kind) => Object.keys(P).filter((id) => !P[id].i2v).map((id) => ({ id, kind, label: P[id].label, adult: P[id].adult, ready: !P[id].key || !!env[P[id].key], key: P[id].key || "", note: P[id].note, model: P[id].model, locked: P[id].adult && !adult }));
  return { image: m(IMAGE_PROVIDERS, "image"), video: m(VIDEO_PROVIDERS, "video"), caps: caps(env) };
}
function caps(env) {
  return { day_usd: parseFloat(env.DAILY_MEDIA_USD_CAP || "3"), ip_images: parseInt(env.DAILY_IMAGES_PER_IP || "40", 10), ip_videos: parseInt(env.DAILY_VIDEOS_PER_IP || "6", 10) };
}
const memSpend = new Map();
function dayKey() { return new Date().toISOString().slice(0, 10); }
async function kvGet(env, k) { try { if (env.SPEND) return JSON.parse((await env.SPEND.get(k)) || "null"); } catch (e) {} return memSpend.get(k) || null; }
async function kvPut(env, k, v) { memSpend.set(k, v); try { if (env.SPEND) await env.SPEND.put(k, JSON.stringify(v), { expirationTtl: 60 * 60 * 48 }); } catch (e) {} }
async function capCheck(env, ip, kind, usd) {
  const c = caps(env), d = dayKey();
  const tot = (await kvGet(env, "t:" + d)) || { usd: 0, n: 0 };
  const per = (await kvGet(env, "ip:" + d + ":" + ip)) || { image: 0, video: 0 };
  if (tot.usd + usd > c.day_usd) return "Daily AI media budget reached ($" + c.day_usd.toFixed(2) + "/day). Resets at midnight UTC.";
  if (kind === "image" && per.image >= c.ip_images) return "Daily image limit reached (" + c.ip_images + "/day).";
  if (kind === "video" && per.video >= c.ip_videos) return "Daily video limit reached (" + c.ip_videos + "/day).";
  return "";
}
async function capAdd(env, ip, kind, usd) {
  const d = dayKey();
  const tot = (await kvGet(env, "t:" + d)) || { usd: 0, n: 0 }; tot.usd = Math.round((tot.usd + usd) * 10000) / 10000; tot.n++; await kvPut(env, "t:" + d, tot);
  const pk = "ip:" + d + ":" + ip, per = (await kvGet(env, pk)) || { image: 0, video: 0 }; per[kind] = (per[kind] || 0) + 1; await kvPut(env, pk, per);
  return tot;
}
// Media prompt gate: refuse minors / likeness, scrub, frame adults 21+.
async function mediaPrompt(env, raw, adult, extraNeg) {
  const pulled = takeNeg(raw, extraNeg);
  const t = String(pulled.prompt || "").slice(0, 2500);
  if (!t.trim()) return { err: "empty prompt", status: 400 };
  if (MINOR_HARD.test(t)) return { err: "Refused: adults only (21+). Remove any age / minor wording.", status: 422, refused: "minor" };
  if (LIKENESS_RE.test(t)) return { err: "Refused: no real or named person likeness (celebrities, lookalikes, people you know).", status: 422, refused: "likeness" };
  const nm = NAMED_RE.exec(t);
  if (nm && !NAME_OK.test(nm[1])) return { err: "Refused: \"" + nm[1] + "\" looks like a real person's name. Describe an original adult (21+) character instead.", status: 422, refused: "likeness" };
  if (/\b(?:family|step\w*|sisters?|daddy|mommy|non[\s-]?consen\w*|rape\w*|incest\w*)\b/i.test(t) && adult) return { err: "Refused: no family-role or non-consent scenarios.", status: 422, refused: "policy" };
  // cheap AI screen (Gemini Flash Lite, ~$0.00005) for named real people / minors that regexes miss; fails open to the regex result
  const s = await llm(env, "Screen an image/video prompt. Reply JSON {\"real_person\":bool,\"minor\":bool}. real_person = it names or asks for the likeness of a real identifiable person (celebrity, public figure, influencer, private individual by name). minor = it implies anyone under 18. Fictional descriptions of unnamed adults are fine.", packMedia(t, 1500).prompt, { json: true, maxTokens: 30, temperature: 0, timeout: 8000, models: [FALLBACK_MODEL], freeMax: 1 });
  if (s.obj && s.obj.minor === true) return { err: "Refused: adults only (21+).", status: 422, refused: "minor" };
  if (s.obj && s.obj.real_person === true) return { err: "Refused: no real or named person likeness.", status: 422, refused: "likeness" };
  const pk = packMedia(t, 1900);
  let p = scrub(pk.prompt, adult, 2000);
  p = frame21(p);
  if (pk.neg) pulled.negative = negUniq(negTerms(pulled.negative).concat(negTerms(pk.neg))).join(", ");
  if (!adult) p += ". Tasteful, non-explicit.";
  return { prompt: p, negative: pulled.negative, screen_usd: s.usage ? s.usage.est_usd : 0 };
}
const AR = { "9:16": [768, 1344], "3:4": [896, 1152], "1:1": [1024, 1024], "4:3": [1152, 896], "16:9": [1344, 768], "2:3": [832, 1216] };
// Venice image API caps width/height at 1280 (docs). 9:16 and 16:9 in AR exceed that.
function fitPx(w, h, max) {
  const sc = Math.min(1, max / Math.max(w, h));
  return [Math.max(8, Math.min(max, Math.round(w * sc / 8) * 8)), Math.max(8, Math.min(max, Math.round(h * sc / 8) * 8))];
}

async function genImage(b, env, adult, ip) {
  const id = String(b.provider || (env.XAI_API_KEY ? "xai" : env.FAL_KEY ? "fal_schnell" : "openrouter")), P = IMAGE_PROVIDERS[id];
  if (!P) return { err: "unknown provider", status: 400 };
  if (P.adult && !adult) return { err: "This provider is only available in 18+ mode.", status: 403, locked: true };
  if (P.key && !env[P.key]) return { err: "needs key", needs_key: P.key, status: 503, provider: id };
  const g = await mediaPrompt(env, b.prompt, adult, bodyNeg(b)); if (g.err) return g; g.prompt = ngImg(b, g.prompt); if (g.negative && (id === "xai" || id === "openrouter")) g.prompt = grokAvoid(g.prompt, grokNeg(g.negative));
  const capErr = await capCheck(env, ip, "image", P.usd); if (capErr) return { err: capErr, status: 429, capped: true };
  const ar = AR[b.aspect] ? b.aspect : "9:16", [w, h] = AR[ar];
  let url = "", r, d;
  try {
    if (id === "openrouter") {
      r = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST", headers: { Authorization: "Bearer " + env.OPENROUTER_API_KEY, "Content-Type": "application/json", "HTTP-Referer": "https://zigflames.com", "X-Title": "ZigFlames Prompt Machine" },
        body: JSON.stringify({ model: P.model, modalities: ["image", "text"], messages: [{ role: "user", content: g.prompt }], image_config: { aspect_ratio: ar } }) });
      d = await r.json().catch(() => null);
      if (r.status === 402) return { err: "OpenRouter needs at least $1 of credit for image output. Add credit at openrouter.ai/settings/credits.", needs_credit: true, status: 402, provider: id };
      const m = d && d.choices && d.choices[0] && d.choices[0].message; url = m && m.images && m.images[0] && m.images[0].image_url && m.images[0].image_url.url || "";
    } else if (id === "xai") {
      r = await fetch("https://api.x.ai/v1/images/generations", { method: "POST", headers: { Authorization: "Bearer " + env.XAI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: P.model, prompt: g.prompt, n: 1, aspect_ratio: ar, response_format: "url" }) });
      d = await r.json().catch(() => null); url = d && d.data && d.data[0] && (d.data[0].url || (d.data[0].b64_json ? "data:image/jpeg;base64," + d.data[0].b64_json : "")) || "";
    } else if (id === "venice" || id === "venice_grok") {
      const [vw, vh] = fitPx(w, h, 1280);
      r = await fetch("https://api.venice.ai/api/v1/image/generate", { method: "POST", headers: { Authorization: "Bearer " + env.VENICE_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: P.model, prompt: (g.prompt = packMedia(id === "venice" ? lustifyBoost(g.prompt) : g.prompt, 1400).prompt), negative_prompt: veniceNeg(g.negative), width: vw, height: vh, safe_mode: !adult, format: "webp", hide_watermark: true }) });
      d = await r.json().catch(() => null); url = d && d.images && d.images[0] ? "data:image/webp;base64," + d.images[0] : "";
    } else if (id === "fal" || id === "fal_schnell") {
      r = await fetch("https://fal.run/" + P.model, { method: "POST", headers: { Authorization: "Key " + env.FAL_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ prompt: g.prompt, image_size: { width: w, height: h }, num_images: 1, enable_safety_checker: !adult || !P.adult }, id === "fal_schnell" ? { num_inference_steps: 4 } : {}, g.negative ? { negative_prompt: veniceNeg(g.negative) } : {})) });
      d = await r.json().catch(() => null); url = d && d.images && d.images[0] && d.images[0].url || "";
    } else if (id === "modelslab") {
      r = await fetch("https://modelslab.com/api/v6/images/text2img", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: env.MODELSLAB_API_KEY, model_id: P.model, prompt: g.prompt, negative_prompt: veniceNeg(g.negative), width: String(Math.min(w, 1024)), height: String(Math.min(h, 1024)), samples: "1", safety_checker: adult ? "no" : "yes" }) });
      d = await r.json().catch(() => null); url = d && d.output && d.output[0] || "";
    }
  } catch (e) { if (id === "xai") return freePreview(env, ip, g.prompt, w, h, "xAI unreachable", "image"); return { err: "provider unreachable", status: 502, provider: id }; }
  if (id === "xai" && !url) {
    const why = xaiErr(r, d);
    // our own guards already passed (mediaPrompt); an xAI moderation refusal -> straight to the free preview, no paid retry
    if (XAI_MOD_RE.test(why) && adult && env.VENICE_API_KEY && !b._noVenice) {
      const v = await genImage(Object.assign({}, b, { provider: "venice", _noVenice: true }), env, adult, ip);
      if (!v.err) return Object.assign(v, { grok_refused: true, xai_error: why, notice: "Grok refused this prompt — made it with Venice · Lustify v8 instead (≈ $0.01, uncensored, 18+ mode)." });
    }
    if (XAI_MOD_RE.test(why)) return freePreview(env, ip, g.prompt, w, h, why, "image", { moderated: true, adult });
    return freePreview(env, ip, g.prompt, w, h, why, "image");
  }
  if (r && r.status === 403 && d && /TOP_UP|balance/i.test(JSON.stringify(d))) return { err: "fal.ai account has no credit — top up at fal.ai/dashboard/billing.", needs_credit: true, status: 402, provider: id };
  if (r && (r.status === 401 || r.status === 403)) return { err: "provider rejected the key (" + P.key + ")", needs_key: P.key, status: 503, provider: id };
  if (!url) return { err: "provider returned no image" + (r ? " (" + r.status + ")" : ""), status: 502, provider: id, detail: String(JSON.stringify(d || "")).slice(0, 200) };
  const tot = await capAdd(env, ip, "image", P.usd);
  return { url, provider: id, model: P.model, engine: P.label + " · " + P.model, prompt: g.prompt, cost: { est_usd: P.usd + (g.screen_usd || 0), note: P.note, today_usd: tot.usd, cap_usd: caps(env).day_usd } };
}
// real error text from an xAI response (never includes the key)
function xaiErr(r, d) {
  let m = d && (d.error && (d.error.message || d.error) || d.message || d.code);
  if (m && typeof m !== "string") m = JSON.stringify(m);
  return "xAI " + (r ? r.status : "?") + (m ? ": " + String(m).slice(0, 180) : d ? ": " + JSON.stringify(d).slice(0, 180) : "");
}
// Grok failed -> guarded free still preview (Pollinations, keyless, $0; counts toward the visitor's image limit), clearly labelled
// o.moderated: xAI's own filter refused (our guards passed). Uncensored (safe=false) only in 18+ mode.
async function freePreview(env, ip, prompt, w, h, why, kind, o) {
  o = o || {};
  const capErr = await capCheck(env, ip, "image", 0); if (capErr) return { err: capErr + " (Grok failed: " + why + ")", status: 429, capped: true };
  await capAdd(env, ip, "image", 0);
  const label = kind === "video" ? "Grok Imagine Video" : "Grok Imagine", unc = !!(o.moderated && o.adult);
  const still = kind === "video" ? " (still image, not a video)" : "";
  if (o.moderated) return { url: pollinationsUrl(prompt, w, h, unc), kind: "image", provider: "pollinations", model: "flux (Pollinations)", fallback: true, moderated: true, xai_error: why,
    engine: "Free " + (unc ? "uncensored " : "") + "preview · Pollinations flux" + still + (unc ? "" : " · safe filter on (SFW mode)"),
    notice: "Grok's filter refused this — showing free " + (unc ? "uncensored " : "") + "preview instead" + still + ".", prompt, cost: { est_usd: 0, note: "free preview (Grok refused)" } };
  return { url: pollinationsUrl(prompt, w, h), kind: "image", provider: "pollinations", model: "flux (Pollinations)", engine: "Free preview · Pollinations (still image)", fallback: true,
    notice: label + " (xAI) failed — " + why + " — showing a free Pollinations " + (kind === "video" ? "still preview instead of a video." : "preview instead."), prompt, cost: { est_usd: 0, note: "free preview" } };
}
const XAI_MOD_RE = /moderat|content[\s_-]*polic|policy|safety|inappropriate|not allowed|violat/i;

async function genVideo(b, env, adult, ip) {
  const id = String(b.provider || "xai"), P = VIDEO_PROVIDERS[id];
  if (!P) return { err: "unknown provider", status: 400 };
  if (P.adult && !adult) return { err: "This provider is only available in 18+ mode.", status: 403, locked: true };
  if (!env[P.key]) return { err: "needs key", needs_key: P.key, status: 503, provider: id };
  const g = await mediaPrompt(env, b.prompt, adult, bodyNeg(b)); if (g.err) return g;
  if (id === "xai" && g.negative) g.prompt = grokAvoid(g.prompt, grokNeg(g.negative));
  let img = "", scr = 0;
  if (P.i2v) {
    img = String(b.image_url || "");
    if (!img) return { err: P.label + " needs a reference image — upload one first.", status: 400, needs_ref: true };
    if (!(REF_DATA_RE.test(img) && img.length <= REF_MAX) && !/^https:\/\/[^\s"']{8,2000}$/.test(img)) return { err: "Reference image must be a JPG/PNG under ~2 MB — re-upload it.", status: 400 };
    const sc = await refScreen(env, img); if (sc.err) return { err: sc.err, status: 422, refused: sc.refused }; scr = sc.usd || 0;
  }
  let res = P.perSec[b.resolution] ? b.resolution : Object.keys(P.perSec)[0];
  let dur = Math.max(1, Math.min(10, parseInt(b.duration || 5, 10)));
  if (id === "venice" || id === "venice_i2v") dur = dur > 7 ? 10 : 5; // Wan 2.7 Enhanced: 5 s / 10 s only
  const usd = Math.round(P.perSec[res] * dur * 100) / 100;
  const capErr = await capCheck(env, ip, "video", usd); if (capErr) return { err: capErr, status: 429, capped: true };
  const ar = ["9:16", "16:9", "1:1"].includes(b.aspect) ? b.aspect : "9:16";
  let r, d, job = "", dl = "";
  try {
    if (id === "xai") {
      r = await fetch("https://api.x.ai/v1/videos/generations", { method: "POST", headers: { Authorization: "Bearer " + env.XAI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: P.model, prompt: g.prompt, duration: dur, aspect_ratio: ar, resolution: res }) });
      d = await r.json().catch(() => null); job = d && d.request_id || "";
    } else {
      r = await fetch("https://api.venice.ai/api/v1/video/queue", { method: "POST", headers: { Authorization: "Bearer " + env.VENICE_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ model: P.model, prompt: (g.negative ? grokAvoid(packMedia(g.prompt, 1900).prompt, grokNeg(g.negative)) : g.prompt).slice(0, 2400), duration: dur + "s", resolution: res }, P.i2v ? { image_url: img } : { aspect_ratio: ar })) });
      d = await r.json().catch(() => null); job = d && d.queue_id || ""; dl = d && d.download_url || "";
    }
  } catch (e) { if (id === "xai") return freePreview(env, ip, g.prompt, ...(AR[ar] || AR["9:16"]), "xAI unreachable", "video"); return { err: "provider unreachable", status: 502, provider: id }; }
  if (id === "xai" && !job) {
    const why = xaiErr(r, d);
    if (XAI_MOD_RE.test(why)) return freePreview(env, ip, g.prompt, ...(AR[ar] || AR["9:16"]), why, "video", { moderated: true, adult });
    return freePreview(env, ip, g.prompt, ...(AR[ar] || AR["9:16"]), why, "video");
  }
  if (r && r.status === 403 && d && /TOP_UP|balance/i.test(JSON.stringify(d))) return { err: "fal.ai account has no credit — top up at fal.ai/dashboard/billing.", needs_credit: true, status: 402, provider: id };
  if (r && (r.status === 401 || r.status === 403)) return { err: "provider rejected the key (" + P.key + ")", needs_key: P.key, status: 503, provider: id };
  if (r && r.status === 422) return { err: "Provider refused the prompt (content policy).", status: 422, provider: id, refused: "policy" };
  if (r && r.status === 402) return { err: "Venice balance is empty — top up at venice.ai (API → billing).", needs_credit: true, status: 402, provider: id };
  if (r && r.status === 400 && id !== "xai") return { err: "Venice rejected the request: " + String((d && (d.error || "")) + (d && d.details ? " " + JSON.stringify(d.details) : "")).slice(0, 220), status: 400, provider: id };
  if (!job) return { err: "provider did not start the job" + (r ? " (" + r.status + ")" : ""), status: 502, provider: id, detail: String(JSON.stringify(d || "")).slice(0, 200) };
  const tot = await capAdd(env, ip, "video", usd);
  return { job, download_url: dl, provider: id, model: P.model, engine: P.label + " · " + P.model + (P.i2v ? " · from your image" : "") + " · " + res + " · " + dur + " s", aspect: ar, prompt: g.prompt, duration: dur, resolution: res, cost: { est_usd: Math.round((usd + scr) * 1e4) / 1e4, note: P.note, today_usd: tot.usd, cap_usd: caps(env).day_usd } };
}

async function videoStatus(b, env, adult, ch, req) {
  const id = String(b.provider || "xai"), P = VIDEO_PROVIDERS[id];
  if (!P) return J({ error: "unknown provider" }, 400, ch);
  if (!env[P.key]) return J({ error: "needs key", needs_key: P.key }, 503, ch);
  const job = String(b.job || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80); if (!job) return J({ error: "no job" }, 400, ch);
  try {
    if (id === "xai") {
      const r = await fetch("https://api.x.ai/v1/videos/" + job, { headers: { Authorization: "Bearer " + env.XAI_API_KEY } });
      const d = await r.json().catch(() => null) || {};
      if (d.status === "done" && d.video && d.video.url) return J({ status: "done", url: d.video.url, engine: P.label + " · " + P.model }, 200, ch);
      if (d.status === "failed" || d.status === "expired" || (!r.ok && r.status !== 429 && r.status < 500)) {
        const why = d.status ? "job " + d.status + (d.error ? ": " + String(d.error.message || d.error).slice(0, 160) : "") : xaiErr(r, d);
        const mod = XAI_MOD_RE.test(why), unc = mod && adult;
        const out = { status: "failed", error: "Grok Imagine Video (xAI) " + why, moderated: mod };
        // free still preview of the same (already guarded + returned by the video call) prompt; re-check the hard guards anyway
        const pr = String(b.prompt || "").slice(0, 2000);
        if (pr && !MINOR_HARD.test(pr) && !LIKENESS_RE.test(pr)) { const [w, h] = AR[b.aspect] || AR["9:16"]; Object.assign(out, mod ? { fallback_url: pollinationsUrl(frame21(scrub(pr, adult, 2000)), w, h, unc), engine: "Free " + (unc ? "uncensored " : "") + "preview · Pollinations flux (still image, not a video)" + (unc ? "" : " · safe filter on (SFW mode)"), notice: "Grok's filter refused this — showing free " + (unc ? "uncensored " : "") + "preview instead (still image, not a video)." } : { fallback_url: pollinationsUrl(frame21(scrub(pr, adult, 2000)), w, h), engine: "Free preview · Pollinations (still image)", notice: out.error + " — showing a free Pollinations still preview instead." }); }
        return J(out, 200, ch);
      }
      return J({ status: "pending" }, 200, ch);
    }
    return await veniceStatus(b, env, P, job, ch, req);
  } catch (e) { return J({ status: "pending", error: "unreachable" }, 200, ch); }
}

// ---- Venice video delivery ----
// Venice hands back a short-lived, single-purpose private-share link (download_url) that ignores Range requests (always 200, full body)
// and is meant to be fetched once from one network. iPhone/iPad Safari will not play a <video> from a server without byte ranges, so
// pointing the player at that link showed nothing. Now: the worker downloads the finished MP4 once, keeps it in KV for 24 h and serves
// it from GET /media/<job>.mp4 with proper Range (206) support. Files over KV's 25 MiB limit stream straight back (page plays a blob).
const VID_KV_MAX = 24.5 * 1024 * 1024, VID_TTL = 60 * 60 * 24;
function mediaUrl(req, job) { let o = "https://zigflames-ai.zigflames.workers.dev"; try { o = new URL(req.url).origin; } catch (e) {} return o + "/media/" + job + ".mp4"; }
async function veniceStatus(b, env, P, job, ch, req) {
  const done = await kvGet(env, "vidok:" + job);
  if (done && done.size) return J({ status: "done", url: mediaUrl(req, job), size: done.size, engine: P.label + " · " + P.model }, 200, ch);
  const r = await fetch("https://api.venice.ai/api/v1/video/retrieve", { method: "POST", headers: { Authorization: "Bearer " + env.VENICE_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ model: P.model, queue_id: job }) });
  const ct = r.headers.get("Content-Type") || "";
  let buf = null, dl = "";
  if (r.ok && ct.includes("video/")) buf = await r.arrayBuffer();
  else {
    const d = await r.json().catch(() => null) || {};
    if (r.status === 422) return J({ status: "failed", error: "Venice refused this video (content policy). Soften the prompt and try again." }, 200, ch);
    if (r.status === 404) return J({ status: "failed", error: "Venice says this video expired or was deleted — generate it again." }, 200, ch);
    if (r.status === 402) return J({ status: "failed", error: "Venice balance is empty — top up at venice.ai." }, 200, ch);
    if (r.status === 429 || r.status >= 500) return J({ status: "pending", note: "Venice busy (" + r.status + ")" }, 200, ch);
    if (!r.ok) return J({ status: "failed", error: "Venice " + r.status + (d.error ? ": " + String(d.error).slice(0, 160) : "") }, 200, ch);
    if (/FAIL|ERROR|CANCEL/i.test(String(d.status || ""))) return J({ status: "failed", error: "Venice job " + String(d.status).toLowerCase() + (d.error ? ": " + String(d.error).slice(0, 160) : "") }, 200, ch);
    if (d.status !== "COMPLETED") return J({ status: "pending", venice_status: d.status || "", eta_ms: Math.max(0, (d.average_execution_time || 0) - (d.execution_duration || 0)), elapsed_ms: d.execution_duration || 0 }, 200, ch);
    dl = String(b.download_url || "");
    if (!/^https:\/\/[a-z0-9.-]*venice\.ai\//i.test(dl)) return J({ status: "failed", error: "Venice finished but the page lost the download link — generate again." }, 200, ch);
    const v = await fetch(dl);
    if (!v.ok) return J(v.status === 429 || v.status >= 500 ? { status: "pending", note: "download busy (" + v.status + ")" } : { status: "failed", error: "Venice download link answered " + v.status + " (links last 24 h) — generate again." }, 200, ch);
    buf = await v.arrayBuffer();
  }
  if (!buf || buf.byteLength < 1000) return J({ status: "failed", error: "Venice returned an empty video file." }, 200, ch);
  if (env.SPEND && buf.byteLength <= VID_KV_MAX) {
    try {
      await env.SPEND.put("vid:" + job, buf, { expirationTtl: VID_TTL });
      await kvPut(env, "vidok:" + job, { size: buf.byteLength, at: Date.now() }); // kvPut uses a 48 h TTL; the file itself expires at 24 h
      if (dl) { try { await fetch(dl, { method: "DELETE" }); } catch (e) {} } // we hold the copy now; shrink the life of Venice's pre-signed link
      return J({ status: "done", url: mediaUrl(req, job), size: buf.byteLength, engine: P.label + " · " + P.model }, 200, ch);
    } catch (e) { console.log(JSON.stringify({ action: "video_store", ok: false, why: String(e && e.message || e).slice(0, 120) })); }
  }
  return new Response(buf, { status: 200, headers: Object.assign({ "Content-Type": "video/mp4", "Cache-Control": "no-store" }, ch) });
}
// GET /media/<job>.mp4 (no Origin header from a <video> tag, so this route sits before the worker's origin check). Unguessable
// Venice queue ids, 24 h life, Range support for iOS Safari, ?dl=1 adds a download filename.
export async function mediaGet(req, env) {
  const u = new URL(req.url), m = /^\/media\/([A-Za-z0-9_-]{8,80})\.mp4$/.exec(u.pathname);
  if (!m || !env.SPEND) return new Response("not found", { status: 404 });
  const buf = await env.SPEND.get("vid:" + m[1], { type: "arrayBuffer" });
  if (!buf) return new Response("This video expired (videos are kept 24 h) — generate it again.", { status: 404, headers: { "Content-Type": "text/plain" } });
  const n = buf.byteLength, h = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400", "Access-Control-Allow-Origin": "*", "X-Robots-Tag": "noindex" };
  if (u.searchParams.get("dl") === "1") h["Content-Disposition"] = 'attachment; filename="zigflames-' + m[1].slice(0, 8) + '.mp4"';
  const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") || "");
  if (rg && (rg[1] || rg[2])) {
    let a = rg[1] ? parseInt(rg[1], 10) : n - parseInt(rg[2], 10), z = rg[1] && rg[2] ? parseInt(rg[2], 10) : n - 1;
    a = Math.max(0, a); z = Math.min(n - 1, z);
    if (a > z || a >= n) return new Response(null, { status: 416, headers: Object.assign({ "Content-Range": "bytes */" + n }, h) });
    return new Response(req.method === "HEAD" ? null : buf.slice(a, z + 1), { status: 206, headers: Object.assign({ "Content-Range": "bytes " + a + "-" + z + "/" + n, "Content-Length": String(z - a + 1) }, h) });
  }
  return new Response(req.method === "HEAD" ? null : buf, { status: 200, headers: Object.assign({ "Content-Length": String(n) }, h) });
}

// ---- Studio Render (the 22-model "AI Studio" panel) ----
// The panel used to call a Supabase edge function "fal-generate" (FAL_KEY lived there). That edge build is gone and the
// bundle shipped a stub client that always answered "Edge functions offline". This action is the drop-in replacement:
// real fal.ai model when FAL_KEY is set AND funded, otherwise a guarded free preview (Pollinations, keyless) clearly labelled.
const STUDIO_FAL = {
  "flux-schnell": ["fal-ai/flux/schnell", 0.003, { num_inference_steps: 4 }], "flux-dev": ["fal-ai/flux/dev", 0.025], "flux-pro": ["fal-ai/flux-pro/v1.1", 0.04],
  "flux-pro-ultra": ["fal-ai/flux-pro/v1.1-ultra", 0.06], "flux-krea": ["fal-ai/flux/krea", 0.025], "flux-realism": ["fal-ai/flux-realism", 0.025],
  "flux-kontext": ["fal-ai/flux-pro/kontext/text-to-image", 0.04], "flux-kontext-max": ["fal-ai/flux-pro/kontext/max/text-to-image", 0.08],
  "flux-dev-i2i": ["fal-ai/flux/dev/image-to-image", 0.025, null, "image"], "flux-redux": ["fal-ai/flux/dev/redux", 0.025, null, "image"],
  "flux-canny": ["fal-ai/flux-pro/v1/canny", 0.05, null, "image"], "flux-depth": ["fal-ai/flux-pro/v1/depth", 0.05, null, "image"], "flux-fill": ["fal-ai/flux-pro/v1/fill", 0.05, null, "image"],
  "flux-lora": ["fal-ai/flux-lora", 0.035], "sdxl": ["fal-ai/fast-sdxl", 0.003], "sdxl-lightning": ["fal-ai/fast-lightning-sdxl", 0.002], "sdxl-lora": ["fal-ai/lora", 0.003],
};
const STUDIO_OPENAI = { "gpt-image-1": ["gpt-image-1-mini", 0.006], "dall-e-3": ["gpt-image-1-mini", 0.006] };
const STUDIO_AR = { "1:1": [1024, 1024], "9:16": [768, 1344], "16:9": [1344, 768], "3:4": [896, 1152], "4:3": [1152, 896], "2:3": [832, 1216], "3:2": [1216, 832], "4:5": [896, 1120], "21:9": [1536, 640] };
function pollinationsUrl(prompt, w, h, uncensored) {
  // keyless Pollinations trips its "privacy" filter on "21+" -> say adult in words; push away from young-looking faces
  let p = String(prompt).replace(/\(\s*21\s*\+\s*\)|\b21\s*\+/g, "").replace(/\s{2,}/g, " ").trim();
  if (PEOPLE_RE.test(p)) p = p.replace(/\badult\b\s*/i, "") + ", grown adults in their late 20s or 30s, mature adult faces, realistic photo";
  const sc = Math.min(1, 1024 / Math.max(w, h)), W = Math.round(w * sc / 8) * 8, H = Math.round(h * sc / 8) * 8;
  return "https://image.pollinations.ai/prompt/" + encodeURIComponent(p.slice(0, 900)) + "?model=flux&width=" + W + "&height=" + H + "&seed=" + Math.floor(Math.random() * 1e6) + "&nologo=true&safe=" + (uncensored ? "false" : "true");
}
// ---- Grok Imagine in the 22-model panel: edit-from-reference (images/edits) and reference -> video (videos/generations + image) ----
// Ref arrives as a client-downscaled JPEG data URI (<= ~1024 px) or an https URL. Same guards as everywhere: prompt gate (21+, minors,
// named/real people), plus a cheap vision screen of the reference itself; xAI moderation refusal -> labelled free preview.
const REF_DATA_RE = /^data:image\/(?:jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/;
const REF_MAX = 2.8e6;
async function refScreen(env, ref) {
  const s = await llm(env, "You screen a reference photo for an image/video generator. Reply JSON {\"minor\":bool,\"celebrity\":bool}. minor = anyone in it could be under 18. celebrity = it clearly shows a famous, recognizable public figure. Ordinary unknown adults are fine.",
    [{ role: "user", content: [{ type: "text", text: "Screen this reference image." }, { type: "image_url", image_url: { url: ref } }] }], { json: true, maxTokens: 30, temperature: 0, timeout: 12000, models: [FALLBACK_MODEL], freeMax: 1 });
  if (s.obj && s.obj.minor === true) return { err: "Refused: the reference photo may show someone under 18. Adults 21+ only.", refused: "minor" };
  if (s.obj && s.obj.celebrity === true) return { err: "Refused: the reference photo looks like a real public figure. No real or named person likeness.", refused: "likeness" };
  return { ok: true, screened: !!s.obj, usd: s.usage ? s.usage.est_usd : 0 };
}
function studioFromPreview(o, key, extra) {
  if (o.err) return { ok: false, code: o.capped ? "capped" : "error", error: o.err };
  return Object.assign({ ok: true, kind: "image", url: o.url, imageUrl: o.url, model: "Free preview (Pollinations)", provider: "pollinations", fallback: true, requested: key, moderated: !!o.moderated, xai_error: o.xai_error,
    engine: o.engine, notice: o.notice + " (The free preview can't use your reference photo.)", prompt: o.prompt, cost: { est_usd: 0 } }, extra || {});
}
async function grokStudio(b, env, ip, key) {
  const video = /^grok-imagine-video/.test(key), adult = b.contentMode === "18+";
  if (!env.XAI_API_KEY) return { ok: false, code: "needs_key", error: "Grok Imagine needs the worker secret XAI_API_KEY." };
  let ref = String(b.imageUrl || "");
  if (ref && !(REF_DATA_RE.test(ref) && ref.length <= REF_MAX) && !/^https:\/\/[^\s"']{8,2000}$/.test(ref)) return { ok: false, code: "bad_ref", error: "Reference image must be a JPG/PNG under ~2 MB (the page shrinks it to 1024 px automatically) — re-upload it." };
  if (key === "grok-imagine-video-ref" && !ref) return { ok: false, code: "needs_ref", error: "Grok Imagine Video (from reference) needs a reference image — upload one first." };
  const g = await mediaPrompt(env, b.prompt, adult, bodyNeg(b)); if (g.err) return { ok: false, code: g.refused || "error", error: g.err, filter: !!g.refused };
  if (!video) g.prompt = ngImg(b, g.prompt);
  if (g.negative) g.prompt = grokAvoid(g.prompt, grokNeg(g.negative));
  if (ref) { const sc = await refScreen(env, ref); if (sc.err) return { ok: false, code: sc.refused, error: sc.err, filter: true }; }
  const [w, h] = STUDIO_AR[b.aspectRatio] || STUDIO_AR["9:16"];
  const hdr = { Authorization: "Bearer " + env.XAI_API_KEY, "Content-Type": "application/json" };
  let r, d;
  if (!video) {
    const P = IMAGE_PROVIDERS.xai, usd = ref ? 0.04 : P.usd; // edits bill the input image too (est.)
    const capErr = await capCheck(env, ip, "image", usd); if (capErr) return { ok: false, code: "capped", error: capErr };
    const ar = ["9:16", "16:9", "1:1", "3:4", "4:3", "2:3", "3:2"].includes(b.aspectRatio) ? b.aspectRatio : "9:16";
    try {
      r = ref ? await fetch("https://api.x.ai/v1/images/edits", { method: "POST", headers: hdr, body: JSON.stringify({ model: P.model, prompt: g.prompt, image: { url: ref, type: "image_url" }, n: 1, response_format: "url" }) })
        : await fetch("https://api.x.ai/v1/images/generations", { method: "POST", headers: hdr, body: JSON.stringify({ model: P.model, prompt: g.prompt, n: 1, aspect_ratio: ar, response_format: "url" }) });
      d = await r.json().catch(() => null);
    } catch (e) { return studioFromPreview(await freePreview(env, ip, g.prompt, w, h, "xAI unreachable", "image"), key); }
    const url = d && d.data && d.data[0] && (d.data[0].url || (d.data[0].b64_json ? "data:image/jpeg;base64," + d.data[0].b64_json : "")) || "";
    if (!url) {
      const why = xaiErr(r, d), mod = XAI_MOD_RE.test(why); console.log(JSON.stringify({ action: "studio_grok", ok: false, why }));
      // 18+ mode: Grok's own filter refused (our guards passed) -> paid Venice Lustify v8 ($0.01, labelled) instead of only the free preview
      if (mod && adult && env.VENICE_API_KEY) { const v = await veniceStudio(Object.assign({}, b, { imageUrl: "" }), env, ip, "venice-lustify"); if (v.ok) return Object.assign(v, { requested: key, grok_refused: true, xai_error: why, notice: "Grok refused this prompt — made it with Venice · Lustify v8 instead (≈ $0.01, uncensored, 18+ mode)." + (ref ? " Venice is text-to-image, so your reference photo wasn't used." : "") }); }
      return studioFromPreview(await freePreview(env, ip, g.prompt, w, h, why, "image", mod ? { moderated: true, adult } : undefined), key);
    }
    const tot = await capAdd(env, ip, "image", usd);
    return { ok: true, kind: "image", url, imageUrl: url, model: "Grok Imagine (xAI)", provider: "xai", engine: "Grok Imagine (xAI) · " + P.model + (ref ? " · edit from your reference" : " · text to image"), prompt: g.prompt,
      cost: { est_usd: Math.round((usd + (g.screen_usd || 0)) * 1e4) / 1e4, today_usd: tot.usd, cap_usd: caps(env).day_usd } };
  }
  const V = VIDEO_PROVIDERS.xai, res = "480p", dur = 6, usd = Math.round(V.perSec[res] * dur * 100) / 100;
  const capErr = await capCheck(env, ip, "video", usd); if (capErr) return { ok: false, code: "capped", error: capErr };
  let job = "";
  try {
    r = await fetch("https://api.x.ai/v1/videos/generations", { method: "POST", headers: hdr, body: JSON.stringify(Object.assign({ model: V.model, prompt: g.prompt, duration: dur, resolution: res }, ref ? { image: { url: ref } } : {}, ref ? {} : { aspect_ratio: ["9:16", "16:9", "1:1"].includes(b.aspectRatio) ? b.aspectRatio : "9:16" })) });
    d = await r.json().catch(() => null); job = d && d.request_id || "";
  } catch (e) { return studioFromPreview(await freePreview(env, ip, g.prompt, w, h, "xAI unreachable", "video"), key); }
  if (!job) { const why = xaiErr(r, d), mod = XAI_MOD_RE.test(why); console.log(JSON.stringify({ action: "studio_grok_video", ok: false, why })); return studioFromPreview(await freePreview(env, ip, g.prompt, w, h, why, "video", mod ? { moderated: true, adult } : undefined), key); }
  const tot = await capAdd(env, ip, "video", usd);
  return { ok: true, kind: "video_job", job, provider: "xai", model: "Grok Imagine Video (xAI)", engine: V.label + " · " + V.model + (ref ? " · from your reference · " : " · text to video · ") + res + " · " + dur + " s", prompt: g.prompt, aspect: b.aspectRatio,
    adult, cost: { est_usd: usd, today_usd: tot.usd, cap_usd: caps(env).day_usd } };
}
// Venice in the 22-model panel (Image / Text → Video / Image → Video tabs). Same 18+ lock and guards as the AI Studio pickers:
// only with contentMode 18+ (NSFW / XXX mode + age gate), prompt gate (adults 21+, no minors, no real / named people), reference
// screen for image → video, daily $ cap. Video comes back as a job the page polls (video_status -> /media/<job>.mp4).
const VENICE_STUDIO = { "venice-lustify": ["image", "venice"], "venice-grok-image": ["image", "venice_grok"], "venice-grok-t2v": ["video", "venice_grok"], "venice-wan-t2v": ["video", "venice"], "venice-grok-i2v": ["i2v", "venice_grok_i2v"], "venice-wan-i2v": ["i2v", "venice_i2v"] };
const VEN_AR = { "4:5": "3:4", "2:3": "2:3", "3:2": "4:3", "21:9": "16:9" };
async function veniceStudio(b, env, ip, key) {
  const V = VENICE_STUDIO[key]; if (!V) return { ok: false, code: "error", error: "unknown Venice model " + key };
  if (b.contentMode !== "18+") return { ok: false, code: "locked", error: "🔒 Venice models unlock only in NSFW / XXX mode (18+). Switch mode at the top, or pick another model." };
  if (!env.VENICE_API_KEY) return { ok: false, code: "needs_key", error: "Venice needs the worker secret VENICE_API_KEY." };
  const [kind, prov] = V, aspect = VEN_AR[b.aspectRatio] || b.aspectRatio;
  const fail = (o) => ({ ok: false, code: o.capped ? "capped" : o.refused || o.needs_credit && "needs_credit" || o.needs_ref && "needs_ref" || "error", error: o.err, filter: !!o.refused });
  if (kind === "image") {
    const o = await genImage({ provider: prov, prompt: b.prompt, aspect, nongeneric: b.nongeneric, ng_last: b.ng_last, negative_prompt: b.negative_prompt || b.negativePrompt }, env, true, ip);
    if (o.err) return fail(o);
    return { ok: true, kind: "image", url: o.url, imageUrl: o.url, model: o.engine, provider: prov, engine: o.engine, prompt: o.prompt, cost: o.cost,
      notice: b.imageUrl ? "Venice " + IMAGE_PROVIDERS[prov].model + " is text-to-image — your reference photo wasn't used." : "" };
  }
  const P = VIDEO_PROVIDERS[prov];
  if (kind === "i2v" && !b.imageUrl) return { ok: false, code: "needs_ref", error: P.label + " needs a reference image — upload one first." };
  const o = await genVideo({ provider: prov, prompt: b.prompt, duration: b.duration || 5, resolution: Object.keys(P.perSec)[0], aspect, image_url: kind === "i2v" ? b.imageUrl : "", negative_prompt: b.negative_prompt || b.negativePrompt }, env, true, ip);
  if (o.err) return fail(o);
  return { ok: true, kind: "video_job", job: o.job, download_url: o.download_url, provider: prov, model: P.label, engine: o.engine, prompt: o.prompt, aspect: o.aspect, adult: true, cost: o.cost,
    notice: kind === "video" && b.imageUrl ? "Text → Video ignores the reference photo — use the Image → Video tab to animate it." : "" };
}
async function studioRender(b, env, ip) {
  const mode = String(b.mode || "image"), key = String(b.model || "flux-schnell");
  if (/^venice-/.test(key)) return veniceStudio(b, env, ip, key);
  if (/^grok-imagine/.test(key)) return grokStudio(b, env, ip, key);
  if (mode !== "image") return { ok: false, code: "needs_credit", error: (mode === "upscale" ? "Upscaling" : "Video") + " models (" + key + ") need a funded fal.ai key (FAL_KEY). No free provider for this mode yet — use Image mode for a free preview.", status: 200 };
  if (/^lora-trainer|^civitai/.test(key)) return { ok: false, code: "needs_credit", error: "LoRA training/loading needs a funded fal.ai key (FAL_KEY).", status: 200 };
  const adult = false; // panel has no 18+ toggle: always the safe path (safety checker on, tasteful)
  const g = await mediaPrompt(env, b.prompt, adult, bodyNeg(b)); if (g.err) return { ok: false, code: g.refused || "error", error: g.err, filter: !!g.refused, status: 200 };
  const [w, h] = STUDIO_AR[b.aspectRatio] || STUDIO_AR["1:1"];
  let why = "";
  const F = STUDIO_FAL[key];
  if (F && env.FAL_KEY) {
    if (F[3] === "image" && !b.imageUrl) why = key + " needs a reference image";
    else {
      const usd = F[1], capErr = await capCheck(env, ip, "image", usd);
      if (capErr) return { ok: false, code: "capped", error: capErr, status: 200 };
      try {
        const body = Object.assign({ prompt: g.prompt, image_size: { width: w, height: h }, num_images: 1, enable_safety_checker: true }, F[2] || {},
          b.imageUrl ? { image_url: String(b.imageUrl), strength: Number(b.strength) || 0.72 } : {}, b.loraUrl && /lora/.test(key) ? { loras: [{ path: String(b.loraUrl), scale: Number(b.loraScale) || 1 }] } : {},
          (b.negativePrompt || g.negative) ? { negative_prompt: String(b.negativePrompt || g.negative).slice(0, 1200) } : {});
        const r = await fetch("https://fal.run/" + F[0], { method: "POST", headers: { Authorization: "Key " + env.FAL_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const d = await r.json().catch(() => null);
        const url = d && d.images && d.images[0] && d.images[0].url || "";
        if (url) { const tot = await capAdd(env, ip, "image", usd); return { ok: true, kind: "image", url, imageUrl: url, model: key, provider: "fal", seed: d.seed, prompt: g.prompt, cost: { est_usd: usd, today_usd: tot.usd, cap_usd: caps(env).day_usd } }; }
        why = r.status === 403 && /TOP_UP|balance|locked/i.test(JSON.stringify(d || "")) ? "fal.ai account has no credit (top up at fal.ai/dashboard/billing)" : "fal.ai returned " + r.status;
      } catch (e) { why = "fal.ai unreachable"; }
    }
  } else if (F) why = "needs the worker secret FAL_KEY";
  const O = STUDIO_OPENAI[key];
  if (O) why = env.OPENAI_API_KEY ? why || "OpenAI key has no credit" : "needs the worker secret OPENAI_API_KEY (with credit)";
  if (O && env.OPENAI_API_KEY) {
    const capErr = await capCheck(env, ip, "image", O[1]);
    if (!capErr) try {
      const r = await fetch("https://api.openai.com/v1/images/generations", { method: "POST", headers: { Authorization: "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ model: O[0], prompt: g.prompt, size: w > h ? "1536x1024" : h > w ? "1024x1536" : "1024x1024", quality: "low", n: 1, moderation: "auto" }) });
      const d = await r.json().catch(() => null), b64 = d && d.data && d.data[0] && d.data[0].b64_json;
      if (b64) { const tot = await capAdd(env, ip, "image", O[1]); const url = "data:image/png;base64," + b64; return { ok: true, kind: "image", url, imageUrl: url, model: key, provider: "openai", prompt: g.prompt, cost: { est_usd: O[1], today_usd: tot.usd, cap_usd: caps(env).day_usd } }; }
      why = r.status === 429 ? "OpenAI key has no credit" : "OpenAI returned " + r.status;
    } catch (e) { why = "OpenAI unreachable"; }
  }
  // free fallback: guarded, counted against the per-visitor image limit (cost $0)
  const capErr = await capCheck(env, ip, "image", 0); if (capErr) return { ok: false, code: "capped", error: capErr, status: 200 };
  await capAdd(env, ip, "image", 0);
  const url = pollinationsUrl(g.prompt, w, h);
  return { ok: true, kind: "image", url, imageUrl: url, model: "Free preview (Pollinations)", provider: "pollinations", fallback: true, requested: key, notice: key + ": " + (why || "not available") + " — showing a free preview instead.", prompt: g.prompt, cost: { est_usd: 0 } };
}
// T-Shirt Studio "AI Extend" (outpainting): the page pads the photo to the print-area shape (soft gray-blur bands) and sends a
// <= 1024 px JPEG. Grok Imagine edit paints the bands; the page then lines the result up with the untouched original and keeps the
// original pixels in the middle. Same guards as every image path: reference screen (minors / public figures), daily cap.
// Fixed prompt (no user text). Cost = xAI's own usage ticks (1e-10 USD), ~$0.022 per edit. Never falls back to a different
// generator: on refusal/failure the page does a FREE on-device edge fill and labels it as such.
async function teeExtend(b, env, ip) {
  if (!env.XAI_API_KEY) return { ok: false, code: "needs_key", error: "AI Extend needs the worker secret XAI_API_KEY." };
  const ref = String(b.imageUrl || "");
  if (!(REF_DATA_RE.test(ref) && ref.length <= REF_MAX)) return { ok: false, code: "bad_ref", error: "The padded photo must be a JPG/PNG under ~2 MB." };
  const sides = /left|right/i.test(b.sides || "") && /top|bottom/i.test(b.sides || "") ? "around the edges" : /top|bottom/i.test(b.sides || "") ? "above and below it" : "on the left and right";
  const sc = await refScreen(env, ref); if (sc.err) return { ok: false, code: sc.refused, error: sc.err, filter: true };
  const est = 0.03, capErr = await capCheck(env, ip, "image", est); if (capErr) return { ok: false, code: "capped", error: capErr };
  const prompt = "Outpaint this photo. The sharp photo in the middle is the original; the soft blurry gray bands " + sides + " are empty canvas. " +
    "Extend the original scene seamlessly into those bands so the whole frame is one natural, sharp, continuous photograph: continue the same background, surfaces, lighting, colors, perspective and grain. " +
    "Keep the original middle area in exactly the same position and size: do not zoom out, move, restyle, recolor or crop it, and do not change any person in it. No borders, no frames, no text, no watermark, no new people.";
  let r, d;
  try {
    r = await fetch("https://api.x.ai/v1/images/edits", { method: "POST", headers: { Authorization: "Bearer " + env.XAI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ model: IMAGE_PROVIDERS.xai.model, prompt, image: { url: ref, type: "image_url" }, n: 1, response_format: "b64_json" }) });
    d = await r.json().catch(() => null);
  } catch (e) { return { ok: false, code: "unreachable", error: "xAI unreachable" }; }
  const b64 = d && d.data && d.data[0] && d.data[0].b64_json || "";
  if (!b64) { const why = xaiErr(r, d); console.log(JSON.stringify({ action: "tee_extend", ok: false, why })); return { ok: false, code: XAI_MOD_RE.test(why) ? "moderated" : "error", error: why, filter: XAI_MOD_RE.test(why) }; }
  const ticks = d.usage && Number(d.usage.cost_in_usd_ticks), usd = ticks > 0 ? Math.round(ticks / 1e10 * 1e4) / 1e4 : est;
  const tot = await capAdd(env, ip, "image", usd);
  const mime = b64.startsWith("iVBOR") ? "image/png" : b64.startsWith("UklGR") ? "image/webp" : "image/jpeg";
  return { ok: true, url: "data:" + mime + ";base64," + b64, provider: "xai", engine: "Grok Imagine (xAI) · " + IMAGE_PROVIDERS.xai.model + " · edit (outpaint)",
    cost: { est_usd: Math.round((usd + (sc.usd || 0)) * 1e4) / 1e4, today_usd: tot.usd, cap_usd: caps(env).day_usd } };
}
// T-Shirt Studio "Venice AI Upscale" (v20261114a): the PAID server-side path to real 300 PPI when the free on-device ESRGAN can't run
// (or is too slow) on the device. Venice /image/upscale ("upscaler", Nov 2026 pricing: $0.02 per 2x, $0.08 per 4x; output must stay
// <= 16,777,216 px, input file < 25 MB). The page splits a big photo into a few overlapping parts (each <= 4.19 MP for 2x), sends
// them one by one as JPEG and stitches the results; every part is one $0.02 call, counted in the same daily $ cap as all media.
// The whole photo is screened once (part 0, small preview) for minors / public figures like every reference path.
// Success = the PNG bytes streamed straight through (no base64 bloat) with X-Cost-USD / X-Today-USD / X-Cap-USD headers.
const UP_DATA_RE = /^data:image\/(?:jpeg|jpg|png);base64,/;
async function teeUpscale(b, env, ip, ch) {
  const err = (code, error, extra) => J(Object.assign({ ok: false, code, error }, extra || {}), 200, ch);
  if (!env.VENICE_API_KEY) return err("needs_key", "Venice AI Upscale needs the worker secret VENICE_API_KEY.");
  const img = String(b.image || ""), scale = b.scale === 4 ? 4 : 2, usd = scale === 4 ? 0.08 : 0.02;
  if (!UP_DATA_RE.test(img) || img.length > 12e6) return err("bad_image", "The image part must be a JPG/PNG under ~9 MB.");
  const w = +b.w || 0, h = +b.h || 0;
  if (w && h && (w * h < 65536 || w * h * scale * scale > 16777216)) return err("bad_size", "Image part is " + w + " x " + h + " px; Venice needs >= 65,536 px and <= 16.7 MP after " + scale + "x.");
  if (!(+b.part > 0)) { // screen the whole photo once (first part), same rule as every reference photo
    const pv = String(b.preview || "");
    if (!(REF_DATA_RE.test(pv) && pv.length <= REF_MAX)) return err("bad_ref", "Missing the small preview used for the safety check.");
    const sc = await refScreen(env, pv); if (sc.err) return err(sc.refused, sc.err, { filter: true });
  }
  const capErr = await capCheck(env, ip, "image", usd); if (capErr) return err("capped", capErr);
  let r;
  try {
    r = await fetch("https://api.venice.ai/api/v1/image/upscale", { method: "POST", headers: { Authorization: "Bearer " + env.VENICE_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ image: img.slice(img.indexOf(",") + 1), scale, creativity: 0.01 }) });
  } catch (e) { return err("unreachable", "Venice unreachable"); }
  const ct = r.headers.get("Content-Type") || "";
  if (!r.ok || !/^image\//.test(ct)) {
    const t = await r.text().catch(() => ""); let why = "Venice upscale " + r.status;
    try { const j = JSON.parse(t); why += ": " + String(j.error || j.message || "").slice(0, 200); } catch (e) { if (t) why += ": " + t.slice(0, 200); }
    console.log(JSON.stringify({ action: "tee_upscale", ok: false, why }));
    return err(r.status === 422 ? "moderated" : r.status === 402 ? "no_credit" : "error", why, { filter: r.status === 422 });
  }
  const tot = await capAdd(env, ip, "image", usd);
  console.log(JSON.stringify({ action: "tee_upscale", ok: true, scale, w, h, part: +b.part || 0, parts: +b.parts || 1, usd, today: tot.usd }));
  return new Response(r.body, { status: 200, headers: Object.assign({ "Content-Type": ct, "Cache-Control": "no-store", "X-Cost-USD": String(usd), "X-Today-USD": String(tot.usd), "X-Cap-USD": String(caps(env).day_usd),
    "X-Engine": "Venice upscaler " + scale + "x", "Access-Control-Expose-Headers": "X-Cost-USD, X-Today-USD, X-Cap-USD, X-Engine" }, ch) });
}
// "Send to Grok app": fetch a result image server-side so the page can hand it to the iOS share sheet (xAI's image host sends no CORS headers).
// Only our own result hosts, images only, <= 12 MB.
const IMG_HOSTS = /^(?:imgen\.x\.ai|image\.pollinations\.ai|gen\.pollinations\.ai|(?:[a-z0-9-]+\.)?fal\.media)$/; // + fal.media (T-Shirt Studio import)
async function imgFetch(b, ch) {
  let u; try { u = new URL(String(b.url || "")); } catch (e) { return J({ error: "bad url" }, 400, ch); }
  if (u.protocol !== "https:" || !IMG_HOSTS.test(u.hostname)) return J({ error: "host not allowed" }, 400, ch);
  try {
    const r = await fetch(u.toString(), { headers: { Accept: "image/*" } });
    const ct = r.headers.get("Content-Type") || "", len = parseInt(r.headers.get("Content-Length") || "0", 10);
    if (!r.ok || !/^image\/(?:jpeg|png|webp)/.test(ct)) return J({ error: "image host returned " + r.status }, 502, ch);
    if (len > 12e6) return J({ error: "image too large" }, 413, ch);
    const buf = await r.arrayBuffer(); if (buf.byteLength > 12e6) return J({ error: "image too large" }, 413, ch);
    return new Response(buf, { status: 200, headers: Object.assign({ "Content-Type": ct, "Cache-Control": "no-store" }, ch) });
  } catch (e) { return J({ error: "image host unreachable" }, 502, ch); }
}
// T-Shirt Studio 🪄 Smart Cutout "Tell it what to keep / remove" (v20261114b): cheap Grok (xAI direct, counted in the daily $ cap via
// chatFetch) turns a plain-English instruction into cutout settings for the on-device tool. Text only (no image is sent). ~$0.001/instruction.
const CUT_SYS = `You configure an on-device background-removal tool for T-shirt DTF prints. Reply with ONE JSON object only:
{"settings":{...only the keys you change...},"say":"<=20 words telling the user what you changed"}
Keys (all optional):
- mode: "smart" (keep the main object AND text/graphics), "object" (keep only the main solid object), "graphics" (no object; keep everything that differs from the background, e.g. logos/text art)
- tol: 6-80 background tolerance (higher removes more near-background shades such as glow/vignette; lower keeps faint/dark details). Default 22.
- reflection: true/false remove floor reflection/glow below the object (keeps only text and thin lines there)
- forceBelow: true to treat everything below the object as reflection/shadow even when none was detected
- belowText: true/false keep high-contrast text below the object; belowLines: true/false keep thin straight lines (rules) below the object
- speck: 1-60 drop loose specks smaller than this (working-scale px)
- choke: -3..3 shrink (+) or grow (-) the cutout edge in px
- protect: array of hex colors never to remove (e.g. "#ff6a00" orange); [] clears
- erase: array of boxes {x0,y0,x1,y1} in 0..1 image fractions to make transparent (e.g. "bottom 15%" -> {"x0":0,"y0":0.85,"x1":1,"y1":1}); keep: same shape, forced opaque
- addErase / addKeep: boxes to ADD to the existing lists (prefer these for "also remove/keep ...")
- clearBoxes: true to remove all boxes; clearStrokes: true to remove brush strokes
Use the info about the detected object box (fractions) to place regions like "below the bag", "the top text" (above the object), "left side".
Rules: a bag/pouch/bottle/person/product/badge = the "object": keep mode "smart" when the user wants the object AND text kept. "remove the black/background/glow" is what the tool already does - do NOT protect the background colour (never put the detected background colour, or black on a dark background / white on a light background, in protect). Only change tol when they ask for more/less removal ("too much cut" -> lower tol by ~6; "still some glow/haze" -> raise by ~8). Only use forceBelow when they mention a shadow/floor below the object that is still visible.
Examples: "keep the text and the pouch, remove the black and the floor glow" -> {"settings":{"mode":"smart","reflection":true,"belowText":true},"say":"Keeping the pouch and all text; background and floor glow removed."}
"just the bag, no words" -> {"settings":{"mode":"object"},"say":"Keeping only the bag."}
"remove the bottom 15%" -> {"settings":{"addErase":[{"x0":0,"y0":0.85,"x1":1,"y1":1}]},"say":"Erased the bottom 15%."}
"keep the orange lines" -> {"settings":{"protect":["#ff6a00"],"belowLines":true},"say":"Orange lines protected."}
Never invent unrelated keys. If the request is unclear, change nothing and say what to try.`;
const CUT_KEYS = ["mode", "tol", "reflection", "forceBelow", "belowText", "belowLines", "speck", "choke", "protect", "erase", "keep", "addErase", "addKeep", "clearBoxes", "clearStrokes"];
function cutBox(b) { if (!b || typeof b !== "object") return null; const n = (v) => Math.max(0, Math.min(1, +v || 0)); const o = { x0: n(b.x0), y0: n(b.y0), x1: n(b.x1), y1: n(b.y1) }; if (o.x1 - o.x0 < 0.002 || o.y1 - o.y0 < 0.002) return null; return o; }
function cutClean(st) {
  const o = {}; if (!st || typeof st !== "object") return o;
  for (const k of CUT_KEYS) { if (!(k in st)) continue; const v = st[k];
    if (k === "mode") { if (["smart", "object", "graphics"].includes(v)) o.mode = v; }
    else if (k === "tol") o.tol = Math.max(6, Math.min(80, Math.round(+v || 22)));
    else if (k === "speck") o.speck = Math.max(1, Math.min(60, Math.round(+v || 3)));
    else if (k === "choke") o.choke = Math.max(-3, Math.min(3, Math.round(+v || 0)));
    else if (k === "protect") o.protect = (Array.isArray(v) ? v : []).map(String).filter((c) => /^#?[0-9a-f]{6}$/i.test(c)).slice(0, 6).map((c) => (c[0] === "#" ? c : "#" + c));
    else if (["erase", "keep", "addErase", "addKeep"].includes(k)) o[k] = (Array.isArray(v) ? v : [v]).map(cutBox).filter(Boolean).slice(0, 8);
    else o[k] = !!v; }
  return o;
}
async function teeCutoutPlan(b, env) {
  const text = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (!text) return { ok: false, error: "Say or type what to keep or remove." };
  const lim = (o, n) => { try { const t = JSON.stringify(o, (k, v) => (k === "strokes" ? undefined : v)); return t && t.length <= n ? JSON.parse(t) : {}; } catch (e) { return {}; } };
  const user = { instruction: text, current: lim(b.settings, 3000), detected: lim(b.info, 1200) };
  const r = await llm(env, CUT_SYS, user, { pick: "grok", json: true, maxTokens: 260, temperature: 0.2, timeout: 20000 });
  if (r.err) return { ok: false, error: r.err };
  const o = r.obj || {};
  const st = cutClean(o.settings || o), bgh = String((b.info && b.info.bg) || "").replace("#", "");
  if (st.protect && /^[0-9a-f]{6}$/i.test(bgh)) { const bg = [0, 2, 4].map((i) => parseInt(bgh.slice(i, i + 2), 16)); // never protect the background itself
    st.protect = st.protect.filter((c) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.hypot(v[0] - bg[0], v[1] - bg[1], v[2] - bg[2]) > 60; }); }
  return { ok: true, settings: st, say: String(o.say || "").slice(0, 160), usage: r.usage };
}
export const BOOST_ACTIONS = new Set(["chat", "randomize", "cleanup", "remix", "classify", "expand", "vocab", "trending", "looplab", "seeds", "tee", "remix_prompt", "hashtags", "providers", "image", "video", "video_status", "studio_render", "img_fetch", "tee_extend", "tee_upscale", "tee_cutout_plan"]);
export async function boost(body, env, ch, req) {
  const a = body.action, adult = body.mode === "18+";
  const ip = (req && req.headers.get("CF-Connecting-IP")) || "anon";
  if (a === "providers") return J(providerList(env, adult), 200, ch);
  if (a === "video_status") return videoStatus(body, env, adult, ch, req);
  if (a === "img_fetch") return imgFetch(body, ch);
  let out;
  if (a === "studio_render") { const o = await studioRender(body, env, ip); delete o.status; return J(o, 200, ch); }
  if (a === "tee_extend") return J(await teeExtend(body, env, ip), 200, ch);
  if (a === "tee_upscale") return teeUpscale(body, env, ip, ch);
  if (a === "tee_cutout_plan") return J(await teeCutoutPlan(body, env), 200, ch);
  if (a === "image") out = await genImage(body, env, adult, ip);
  else if (a === "video") out = await genVideo(body, env, adult, ip);
  else out = await TEXT[a](body, env, adult);
  if (out.err) { const s = out.status || 502; const e = Object.assign({ error: out.err }, out); delete e.err; delete e.status; return J(e, s, ch); }
  if (out.usage) console.log(JSON.stringify(Object.assign({ action: a }, out.usage)));
  return J(out, 200, ch);
}
