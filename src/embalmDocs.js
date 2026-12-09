// Embalming & Bioseal documents for Repatriations and Vaults.
// Recreated from MSS's own paper forms. Five separate documents:
//   Repatriation: Certificate of Embalming (NSW, 2 pages) · Bioseal Repatriation Certificate
//   Vault:        Embalming Report · Certificate of Embalming · Bioseal Vault Certificate
// The old pre-printed certificate numbers are replaced by the Lumière case number.
const PDFLIB = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js";

export const MSS = {
  name: "Mortuary Support Services Pty Ltd",
  street: "50/5 Inglewood Place", suburb: "Baulkham Hills NSW", country: "Australia 2153",
  oneLine: "50/5 Inglewood Place, Baulkham Hills, NSW, 2153, Australia",
  email: "info@mortuarysupport.com.au", phone: "612 8814 5500",
};
export const EMBALMER = { short: "Stephen J Lambert", signName: "Stephen Lambert", full: "Stephen John Lambert", qualification: "IPAMS030AUS", institute: "AIE", membershipNo: "262" };

export const DOCS = {
  certNSW:   { group: "repat", label: "Certificate of Embalming (Repatriation)", file: "Certificate_of_Embalming_Repat" },
  bioRepat:  { group: "repat", label: "Bioseal Repatriation Certificate", file: "Bioseal_Repatriation_Certificate" },
  report:    { group: "vault", label: "Embalming Report (Vault)", file: "Embalming_Report_Vault" },
  certVault: { group: "vault", label: "Certificate of Embalming (Vault)", file: "Certificate_of_Embalming_Vault" },
  bioVault:  { group: "vault", label: "Bioseal Vault Certificate", file: "Bioseal_Vault_Certificate" },
};
export const GROUP_DOCS = { repat: ["certNSW", "bioRepat"], vault: ["report", "certVault", "bioVault"] };

export const CHEMICALS = [
  ["disinfectant", "Disinfectant"], ["cauterant", "Cauterant"], ["water", "Water Corrective"], ["preinjection", "Pre-Injection"], ["coinjection", "Co-Injection"],
  ["arterial", "Arterial Fluid"], ["modifier", "Modifier / Humectant"], ["tinctorial", "Tinctorial Agent"], ["cavity", "Cavity Chemical"], ["other", "Other Chemicals"],
];
export const ARTERIES = [["carotid", "Common Carotid"], ["femoral", "Femoral"], ["axillary", "Axillary"], ["brachial", "Brachial"], ["iliac", "In/Ext Iliac"], ["radial", "Radial"], ["ulnar", "Ulnar"], ["subclavian", "Subclavian"]];
export const VEINS = [["jugular", "Internal Jugular"], ["femoral", "Femoral"]];
export const DRAINAGE = ["Copious", "Coagulated", "Exsanguinated", "Difficult to establish"];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const longDate = ymd => { const [y, m, d] = String(ymd || "").slice(0, 10).split("-").map(Number); return y ? `${d} ${MONTHS[m - 1]} ${y}` : ""; };
export const arteriesText = d => {
  const parts = ARTERIES.map(([k, l]) => { const a = d.arteries?.[k] || {}; const s = [a.R && "R", a.L && "L"].filter(Boolean); return s.length ? `${l} (${s.join(" & ")})` : null; }).filter(Boolean);
  if ((d.arteriesOther || "").trim()) parts.push(d.arteriesOther.trim());
  return parts.join(", ");
};

const dataBytes = u => { const b = atob(String(u).split(",")[1] || ""); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
let cachedAssets = null;
async function loadAssets() {
  if (cachedAssets) return cachedAssets;
  const get = p => fetch(p).then(r => { if (!r.ok) throw new Error("Missing " + p); return r.arrayBuffer(); });
  const [wm, logo] = await Promise.all([get("/forms/mss/crest_wm.jpg"), get("/forms/mss/crest_logo.jpg")]);
  return (cachedAssets = { wm, logo });
}

/**
 * Make the chosen documents.
 * d: form data (see Embalming.jsx), keys: list of DOCS keys
 * opts.lib / opts.assets: only for testing outside the browser
 * returns { [key]: Uint8Array }
 */
export async function makeEmbalmDocs(d, keys, opts = {}) {
  const lib = opts.lib || await import(/* @vite-ignore */ PDFLIB);
  const A = opts.assets || await loadAssets();
  const out = {};
  for (const k of keys) out[k] = await BUILD[k](lib, A, d);
  return out;
}

// ── shared drawing kit (y measured from the TOP of the page) ──
async function kit(lib, A, d, size) {
  const { PDFDocument, StandardFonts, rgb, LineCapStyle } = lib;
  const pdf = await PDFDocument.create();
  pdf.setTitle("Mortuary Support Services"); pdf.setCreator("Mortuary Support | Lumière");
  const E = async f => pdf.embedFont(StandardFonts[f]);
  const F = { h: await E("Helvetica"), hb: await E("HelveticaBold"), hi: await E("HelveticaOblique"), hbi: await E("HelveticaBoldOblique"),
    t: await E("TimesRoman"), tb: await E("TimesRomanBold"), ti: await E("TimesRomanItalic"), tbi: await E("TimesRomanBoldItalic") };
  const imgs = { wm: await pdf.embedJpg(A.wm), logo: await pdf.embedJpg(A.logo) };
  const K = rgb(0.08, 0.08, 0.08), INK = rgb(0.05, 0.1, 0.35);
  let page, W, H;
  const addPage = () => { page = pdf.addPage(size); [W, H] = size; return page; };
  addPage();
  const tw = (t, f, s) => f.widthOfTextAtSize(String(t ?? ""), s);
  const clean = t => String(t ?? "").replace(/[\r\n\t]+/g, " ").replace(/[^\x20-\x7E -ÿ–—‘’“”•…]/g, "");
  const text = (t, x, y, f = F.h, s = 10, color = K) => { t = clean(t); if (t) page.drawText(t, { x, y: H - y, size: s, font: f, color }); return tw(t, f, s); };
  const center = (t, y, f, s, color = K, cx = W / 2) => text(t, cx - tw(clean(t), f, s) / 2, y, f, s, color);
  // fit a value into a width: shrink the font down to minS, then cut with an ellipsis
  const fit = (t, x, y, w, f = F.h, s = 10, color = INK, minS = 6.5) => { t = clean(t); if (!t) return; let z = s; while (z > minS && tw(t, f, z) > w) z -= 0.25;
    while (tw(t, f, z) > w && t.length > 1) t = t.slice(0, -2) + "…"; text(t, x, y, f, z, color); };
  const fitC = (t, cx, y, w, f = F.h, s = 10, color = INK) => { t = clean(t); if (!t) return; let z = s; while (z > 6.5 && tw(t, f, z) > w) z -= 0.25; text(t, cx - tw(t, f, z) / 2, y, f, z, color); };
  const wrap = (t, f, s, w) => { const out = []; for (const para of String(t ?? "").split(/\n/)) { let line = ""; for (const word of clean(para).split(" ")) { const tryL = line ? line + " " + word : word; if (tw(tryL, f, s) > w && line) { out.push(line); line = word; } else line = tryL; } out.push(line); } return out.filter((l, i, a) => l || i < a.length - 1); };
  const para = (t, x, y, w, f, s, lh, color = K, maxLines = 99) => { const ls = wrap(t, f, s, w).slice(0, maxLines); ls.forEach((l, i) => text(l, x, y + i * lh, f, s, color)); return ls.length; };
  const line = (x1, y, x2, th = 0.6, color = K) => page.drawLine({ start: { x: x1, y: H - y }, end: { x: x2, y: H - y }, thickness: th, color });
  const dots = (x1, y, x2, color = K) => page.drawLine({ start: { x: x1, y: H - y }, end: { x: x2, y: H - y }, thickness: 0.8, color, dashArray: [0.01, 2.2], lineCap: LineCapStyle.Round });
  const rect = (x, y, w, h, th = 0.6, color = K) => page.drawRectangle({ x, y: H - y - h, width: w, height: h, borderWidth: th, borderColor: color });
  const ring = (x, y, w, s = 10) => page.drawEllipse({ x: x + w / 2, y: H - y + s * 0.33, xScale: w / 2 + 3, yScale: s * 0.72, borderWidth: 1.1, borderColor: rgb(0.8, 0.1, 0.1) });
  const tick = (x, y, s = 9) => text("X", x, y, F.hb, s, rgb(0.8, 0.1, 0.1));
  const sig = async (u, x, yTop, w, h) => { if (!u) return; try { const img = await pdf.embedPng(dataBytes(u)); const sc = Math.min(w / img.width, h / img.height);
    page.drawImage(img, { x: x + (w - img.width * sc) / 2, y: H - yTop - h + (h - img.height * sc) / 2, width: img.width * sc, height: img.height * sc }); } catch (e) { /* bad signature image */ } };
  const poly = (pts, color) => { const [p0, ...rest] = pts; page.drawSvgPath(`M ${p0[0]} ${p0[1]} ` + rest.map(p => `L ${p[0]} ${p[1]}`).join(" ") + " Z", { x: 0, y: H, color, borderWidth: 0 }); };
  const footer = (label, inset = 14, color = rgb(0.45, 0.45, 0.45)) => { const t = `Lumière case ${d.caseRef || "—"} · ${label}`; text(t, W - 40 - tw(t, F.h, 6.5), H - inset, F.h, 6.5, color); };
  const border = () => { const R = rgb(0.69, 0.25, 0.28); const m = 18; page.drawRectangle({ x: m, y: m, width: W - 2 * m, height: H - 2 * m, borderWidth: 1.6, borderColor: R });
    page.drawRectangle({ x: m + 4, y: m + 4, width: W - 2 * m - 8, height: H - 2 * m - 8, borderWidth: 0.7, borderColor: R }); };
  const watermark = (cx, cy, w, opacity = 0.75) => { const h = w * imgs.wm.height / imgs.wm.width; page.drawImage(imgs.wm, { x: cx - w / 2, y: H - cy - h / 2, width: w, height: h, opacity }); };
  return { lib, pdf, F, K, INK, rgb, imgs, get page() { return page; }, get W() { return W; }, get H() { return H; }, addPage, tw, text, center, fit, fitC, wrap, para, line, dots, rect, ring, tick, sig, poly, footer, border, watermark };
}
const yn = v => String(v || "").toUpperCase();

// ════════════ 1. CERTIFICATE OF EMBALMING — REPATRIATION (NSW form, 2 pages) ════════════
async function certNSW(lib, A, d) {
  const k = await kit(lib, A, d, [595.28, 841.89]);
  const { F, K, INK, rgb, text, center, fit, para, line, ring, sig, tw } = k;
  const BLUE = rgb(0.0, 0.44, 0.75), L = 72, R = 540;
  const head = title => { const z = Math.min(25, (466 - L) / tw(title, F.t, 1)); text(title, L, 84, F.t, z, BLUE); k.line(L, 88, L + tw(title, F.t, z), 0.9, BLUE);
    const lw = 64, lh = lw * k.imgs.logo.height / k.imgs.logo.width; k.page.drawImage(k.imgs.logo, { x: 478, y: k.H - 24 - lh, width: lw, height: lh }); };
  const cap = (t, cx, y) => center(t, y, F.h, 6.5, K, cx);
  const lbl = (t, x, y, f = F.h, s = 9.5) => text(t, x, y, f, s);
  // circle one word out of "YES / NO" style choices
  const choice = (opts, x, y, val, s = 9.5, f = F.h) => { let cx = x; opts.forEach((o, i) => { const w = tw(o, f, s); text(o, cx, y, f, s); if (val && o === val) ring(cx, y, w, s); cx += w; if (i < opts.length - 1) { text(" / ", cx, y, f, s); cx += tw(" / ", f, s); } }); return cx; };

  head("CERTIFICATE OF EMBALMING");
  para("This form should be completed by an Embalmer who is qualified in accordance with Section 82 (1) of the", L, 110, R - L, F.h, 9.5, 13);
  text("Public Health Regulation 2022 (NSW).", L, 123, F.hi, 9.5);
  lbl("I", L, 146); line(80, 147, 250); fit(d.embalmer || "Stephen J Lambert", 95, 145, 150, F.hb, 10, K); cap("NAME OF EMBALMER", 165, 158);
  lbl(", Embalmer, hereby declare that on", 252, 146); line(410, 147, 540); fit(longDate(d.embalmDate), 414, 145, 124); cap("DATE", 475, 158);
  lbl("at", L, 183); center("MORTUARY SUPPORT SERVICES P/L", 183, F.hb, 9.5, K, 312); line(312 - tw("MORTUARY SUPPORT SERVICES P/L", F.hb, 9.5) / 2, 185, 312 + tw("MORTUARY SUPPORT SERVICES P/L", F.hb, 9.5) / 2);
  const ad = "50/5 INGLEWOOD PLACE, BAULKHAM HILLS, NEW SOUTH WALES, AUSTRALIA, 2153"; center(ad, 196, F.hb, 9.5, K, 312); line(312 - tw(ad, F.hb, 9.5) / 2, 198, 312 + tw(ad, F.hb, 9.5) / 2);
  cap("REGISTERED MORTUARY NAME AND ADDRESS", 312, 208);
  center("A mortuary registered with NSW Department of Health.", 233, F.h, 9.5, K, 312);
  lbl("I have embalmed the body of the Late", L, 256); line(240, 257, R); fit(d.name, 246, 255, 290); cap("NAME OF DECEASED", 386, 268);
  lbl("Aged", L, 293); line(98, 294, 170); fit(d.age, 104, 292, 62); cap("AGE", 135, 305);
  lbl("years, who died at", 172, 293); line(258, 294, R); fit(d.placeOfDeath, 262, 292, 274); cap("PLACE OF DEATH", 386, 305);
  lbl("of", L, 339); line(80, 340, R); fit(d.causeOfDeath, 86, 338, 450); cap("CAUSE OF DEATH", 296, 351);
  lbl("I declare that I have no reason to believe that the body of the Late", L, 386); line(367, 387, R); fit(d.name, 371, 385, 166); cap("NAME OF DECEASED", 440, 397);
  let x = L + lbl("Was infected with a prescribed infectious disease as listed in Section 79 ", L, 410); text("Public Health Regulation 2022", x, 410, F.hi, 9.5);
  para("I further declare that the embalming procedure was in accordance with the provisions of Section 83 of the", L, 433, R - L, F.h, 9.5, 13);
  text("Public Health Regulation 2022", L, 446, F.hi, 9.5);
  x = L + lbl("An autopsy had been conducted by the Coroner  ", L, 469); choice(["YES", "NO"], x, 469, yn(d.autopsy));
  lbl("Pre-embalming analysis", L, 493); line(L, 495, L + tw("Pre-embalming analysis", F.h, 9.5));
  lbl("What is the post-mortem interval (in hours) before the start of embalming?", L, 516); line(400, 517, R); fit(d.pmInterval ? `${d.pmInterval} hours` : "", 404, 515, 132);
  lbl("Describe the condition of the body", L, 539); line(223, 540, R); line(L, 567, R);
  { const ls = k.wrap(d.condition || "", F.h, 9.5, 310); fit(ls[0] || "", 227, 538, 310); fit(ls.slice(1).join(" "), L + 2, 566, R - L - 4); }
  x = L + lbl("Is arterial embalming able to proceed  ", L, 585); choice(["YES", "NO"], x, 585, yn(d.arterialProceed));
  lbl("If NO – describe process of body preservation used", L, 609); line(300, 610, R); line(L, 637, R);
  { const ls = k.wrap(d.nonArterial || "", F.h, 9.5, 236); fit(ls[0] || "", 304, 608, 236); fit(ls.slice(1).join(" "), L + 2, 636, R - L - 4); }
  const it = "I have accurately completed the detail of chemicals used and embalming process on the back of this form.";
  text(it, L, 655, F.hi, 9.2); line(L, 657, L + tw(it, F.hi, 9.2));
  para("I hereby certify that all the particulars stated above are true and accurate, and to the best of my knowledge and belief no particular material has been omitted.", L, 669, R - L, F.h, 9.5, 13);
  lbl("Signed", L, 729); line(112, 730, 290); await sig(d.sigEmb, 116, 695, 170, 33);
  const inst = { AIE: "AUSTRALIAN", BIE: "BRITISH", NZEA: "NEW ZEALAND" }[d.institute] || "";
  x = 292 + lbl("a member of the ", 292, 729); choice(["AUSTRALIAN", "BRITISH", "NEW ZEALAND"], x, 729, inst);
  lbl("Institute of Embalming, or holder of another qualification which has been approved by the Secretary, NSW", L, 742);
  x = L + lbl("Ministry of Health Please specify ", L, 755); choice(["AIE", "BIE", "NZEA"], x, 755, d.institute);
  lbl("Membership number:", L, 778); line(170, 779, 400); fit(d.membershipNo, 174, 777, 222);
  k.footer("Certificate of Embalming (Repatriation) · page 1 of 2");

  // ── page 2: description of the embalming process ──
  k.addPage(); head("DESCRIPTION OF EMBALMING PROCESS");
  lbl("The following chemicals were used in the embalming of the body:", L, 143);
  const cols = [45, 109, 237, 293, 396, 492, 545], rows = [163, 199, 222, 246, 292, 338, 361];
  k.rect(45, 163, 500, 198);
  cols.slice(1, -1).forEach(cx => k.page.drawLine({ start: { x: cx, y: k.H - 163 }, end: { x: cx, y: k.H - 361 }, thickness: 0.6, color: K }));
  rows.slice(1, -1).forEach(ry => line(45, ry, 545));
  const hd = (t, cx, y) => t.split("\n").forEach((l, i) => text(l, cx + 4, y + i * 11, F.h, 9));
  hd("Chemical\nType", 45, 174); hd("Name of Product", 109, 174); hd("Volume\nused\n(mls)", 237, 174); hd("Chemical", 293, 174); hd("Name of Product", 396, 174); hd("Volume\nused\n(mls)", 492, 174);
  const leftC = ["disinfectant", "cauterant", "water", "preinjection", "coinjection"], rightC = ["arterial", "modifier", "tinctorial", "cavity", "other"];
  const nm = { disinfectant: "Disinfectant", cauterant: "Cauterant", water: "Water\nCorrective", preinjection: "Pre-\ninjection", coinjection: "Co Injection", arterial: "Arterial fluid", modifier: "Modifier/Humectant", tinctorial: "Tinctorial Agent", cavity: "Cavity Chemical", other: "Other Chemicals" };
  for (let i = 0; i < 5; i++) {
    const top = rows[i + 1], mid = top + 14;
    [[leftC[i], 45, 109, 237], [rightC[i], 293, 396, 492]].forEach(([key, x0, x1, x2]) => { const c = d.chem?.[key] || {};
      nm[key].split("\n").forEach((l, j) => text(l, x0 + 4, mid + j * 11, F.h, 9)); fit(c.p, x1 + 4, mid, x2 - x1 - 8, F.h, 9.5); fit(c.v, x2 + 4, mid, (x2 === 237 ? 293 : 545) - x2 - 8, F.h, 9.5); });
  }
  lbl("Arteries injected:  (circle appropriate bracket (Right) or (Left) to indicate vessels used.)", L, 390);
  k.rect(45, 408, 504, 83); line(45, 432, 549); line(45, 455, 549);
  [164, 282, 400].forEach(cx => k.page.drawLine({ start: { x: cx, y: k.H - 408 }, end: { x: cx, y: k.H - 455 }, thickness: 0.6, color: K }));
  const rl = (label, x, y, v = {}) => { let cx = x + text(label + " ", x, y, F.h, 9.5); const wR = tw("(R)", F.h, 9.5); text("(R)", cx, y, F.h, 9.5); if (v.R) ring(cx, y, wR, 9.5); cx += wR + tw(" ", F.h, 9.5); text("(L)", cx, y, F.h, 9.5); if (v.L) ring(cx, y, tw("(L)", F.h, 9.5), 9.5); };
  const ax = [49, 168, 286, 404];
  ARTERIES.forEach(([key, l], i) => rl(l, ax[i % 4], i < 4 ? 423 : 447, d.arteries?.[key]));
  text("Other: (please describe)", 49, 467, F.h, 9.5); k.para(d.arteriesOther || "", 160, 467, 384, F.h, 9.5, 11, INK, 2);
  lbl("Total quantity of solution injected arterially", L, 519); line(330, 520, 395); fit(d.totalArterial ? `${d.totalArterial} litres` : "", 333, 518, 60);
  lbl("Index", 397, 519); line(424, 520, R); fit(d.index ? `${d.index}%` : "", 428, 518, 108);
  lbl("Injector used", L, 543); line(136, 544, R); fit(d.injector, 140, 542, 396);
  lbl("Veins drained: (circle appropriate bracket (Right) or (Left) to indicate vessels used.)", L, 589);
  k.rect(45, 607, 495, 23); [174, 286].forEach(cx => k.page.drawLine({ start: { x: cx, y: k.H - 607 }, end: { x: cx, y: k.H - 630 }, thickness: 0.6, color: K }));
  rl("Internal Jugular", 49, 622, d.veins?.jugular); rl("Femoral", 178, 622, d.veins?.femoral);
  text("Other (please describe)", 290, 621, F.h, 9.5); fit(d.veinsOther, 290 + tw("Other (please describe) ", F.h, 9.5), 621, 250 - tw("Other (please describe) ", F.h, 9.5) + 0, F.h, 9);
  lbl("Quantity/quality of drainage: (please circle as appropriate)", L, 660);
  k.rect(45, 677, 495, 59); line(45, 701, 540); [174, 286, 400].forEach(cx => k.page.drawLine({ start: { x: cx, y: k.H - 677 }, end: { x: cx, y: k.H - 701 }, thickness: 0.6, color: K }));
  const dr = d.drainage || [];
  DRAINAGE.forEach((t, i) => { const x0 = [49, 178, 290, 404][i]; text(t, x0, 692, F.h, 9.5); if (dr.includes(t)) ring(x0, 692, tw(t, F.h, 9.5), 9.5); });
  text("Other: (please describe)", 49, 713, F.h, 9.5); k.para(d.drainageOther || "", 160, 713, 376, F.h, 9.5, 11, INK, 2);
  k.footer("Certificate of Embalming (Repatriation) · page 2 of 2");
  return k.pdf.save();
}

// ════════════ Bioseal certificates — shared wording, separate documents ════════════
const BIO_TEXT = {
  bioseal: [
    "Approved by The Director General, NSW Health Department, as a material that can be used to contain a body for placing in a vault.",
    "Weld Sealed to Meet Biosafety Level 4 Standards System5® is made of a flexible metal material that is welded together with the Hand-Held Thermosealer. When used as directed, this creates a fully hermetic seal that meets Biosafety Level 4 (BSL-4) containment standard set by the CDC. Used World Wide for International Human Remains Repatriations BioSeal System5® has been approved and meets IATA guidelines for primary containment of human remains for air transport and repatriations.",
  ],
  compliance: [
    "Approval has been granted by the Director-General of Health NSW pursuant to:",
    "A. Clause 13 (1)(a) of the Public Health (Disposal of Bodies) Regulation 2002 that material “BioSeal” can be used for the purpose of a body bag for repatriation of human remains.",
    "B. Clause 23 (1)(a) of the Public Health (Disposal of Bodies) Regulation 2002 that material “BioSeal” can be used as a material to contain a body for placement in a vault.",
  ],
};
async function bioseal(lib, A, d, { title, art }) {
  const k = await kit(lib, A, d, [841.89, 595.28]);
  const { F, K, INK, rgb, text, fit, fitC, para, dots, sig, poly, tw, W, H } = k;
  const GREEN = rgb(0.07, 0.29, 0.22), GOLD = rgb(0.66, 0.55, 0.33), RED = rgb(0.72, 0.12, 0.12);
  art(poly, GREEN, GOLD);
  text(title[0], 24, 52, F.hb, 28, rgb(1, 1, 1)); text("CERTIFICATE", 24, 84, F.hb, 28, rgb(1, 1, 1));
  text("BIOSEAL SYSTEM 5", 24, 106, F.h, 12, rgb(1, 1, 1));
  // statement
  const X0 = 22, X1 = W - 22, s1 = 12.6;
  let x = X0 + text("I", X0, 245, F.h, s1); const fdEnd = 340; dots(x + 4, 246, fdEnd); fitC(d.fdName, (x + fdEnd) / 2, 243, fdEnd - x - 8, F.h, 11.5);
  x = fdEnd + 6 + text("Funeral Director of", fdEnd + 6, 245, F.h, s1);
  const hereby = ", hereby", hw = tw(hereby, F.h, s1); dots(x + 4, 246, X1 - hw - 2); fitC(d.fhName, (x + X1 - hw) / 2, 243, X1 - hw - x - 10, F.h, 11.5); text(hereby, X1 - hw, 245, F.h, s1);
  x = X0 + text("certify the remains of the late", X0, 264, F.h, s1); const tail = "have been Arterially Embalmed in accordance with", tl = tw(tail, F.h, s1);
  dots(x + 4, 265, X1 - tl - 6); fitC(d.name, (x + X1 - tl) / 2, 262, X1 - tl - x - 14, F.hb, 11.5); text(tail, X1 - tl, 264, F.h, s1);
  { const t = "the universally accepted requirements, placed in a Bioseal ® liner that has been sealed by myself, using a hand held weld thermosealer."; let z = s1; while (tw(t, F.hb, z) > X1 - X0) z -= 0.2; text(t, X0, 283, F.hb, z); }
  text("Bioseal ®", X0, 300, F.hb, 10);
  let y = 312; BIO_TEXT.bioseal.forEach(p => { y += para(p, X0, y, X1 - X0, F.t, 8.6, 10.6) * 10.6; });
  text("Australian Compliance: Vaults & International Repatriations", X0, y + 6, F.hb, 10); y += 18;
  BIO_TEXT.compliance.forEach(p => { y += para(p, X0, y, X1 - X0, F.t, 8.6, 10.6) * 10.6; });
  // signatures
  const row = async (yy, nameV, sigV, dateV, sigLabel) => {
    dots(X0, yy, 330); dots(352, yy, 652); dots(676, yy, X1);
    fit(nameV, X0 + 2, yy - 4, 300, F.h, 11); await sig(sigV, 380, yy - 38, 240, 36); fit(dateV, 680, yy - 4, X1 - 684, F.h, 11);
    text("Name", X0, yy + 12, F.h, 8.5); text(sigLabel, 355, yy + 12, F.h, 8.5); text("Date", 679, yy + 12, F.h, 8.5);
  };
  await row(452, d.fdName, d.sigFd, d.sigFd ? longDate(d.bioDate) : "", "Signature");
  await row(500, d.arrangerName, d.sigArr, d.sigArr ? longDate(d.bioDate) : "", "Witness Signature");
  // case number replaces the old certificate number
  const cn = d.caseRef || ""; const lw = tw("CASE NO:", F.h, 13); text("CASE NO:", W - 40 - tw(cn, F.h, 17) - 16 - lw, 562, F.h, 13); text(cn, W - 40 - tw(cn, F.h, 17), 563, F.h, 17, RED);
  text(`Issued by ${MSS.name} · ${MSS.oneLine}`, 270, 584, F.h, 6.5, rgb(0.4, 0.4, 0.4));
  return k.pdf.save();
}
// Repatriation: tall green title panel top-left, deep panel top-right
const bioRepat = (lib, A, d) => bioseal(lib, A, d, { title: ["BIOSEAL® REPATRIATION"], art: (poly, G, Au) => {
  poly([[0, 0], [600, 0], [0, 228]], Au); poly([[0, 0], [574, 0], [0, 218]], G);
  poly([[548, 0], [842, 0], [842, 212]], Au); poly([[562, 0], [842, 0], [842, 202]], G);
  poly([[0, 548], [0, 595], [252, 595]], Au); poly([[0, 560], [0, 595], [220, 595]], G);
} });
// Vault: shallower title panel, right panel cut to a point lower down
const bioVault = (lib, A, d) => bioseal(lib, A, d, { title: ["BIOSEAL® VAULT"], art: (poly, G, Au) => {
  poly([[0, 0], [560, 0], [560, 66], [0, 226]], Au); poly([[0, 0], [560, 0], [560, 56], [0, 214]], G);
  poly([[462, 0], [842, 0], [842, 112], [744, 206]], Au); poly([[476, 0], [842, 0], [842, 104], [748, 196]], G);
  poly([[0, 516], [0, 595], [262, 595]], Au); poly([[0, 530], [0, 595], [232, 595]], G);
} });

// ════════════ 3. EMBALMING REPORT — VAULT ════════════
async function report(lib, A, d) {
  const k = await kit(lib, A, d, [595.28, 841.89]);
  const { F, K, rgb, text, center, fit, dots, sig, tw, ring } = k;
  const NAVY = rgb(0.13, 0.25, 0.45), INK = rgb(0.05, 0.1, 0.35), L = 72, R = 516, s = 9.6;
  k.border(); k.watermark(297, 460, 380, 0.85);
  center("EMBALMING REPORT", 66, F.t, 32, rgb(0.17, 0.32, 0.55));
  center("This form is to be completed by an Embalmer who is qualified according to the Public Health Regulation 2022.", 94, F.h, 6.6, NAVY);
  const lab = (t, x, y, f = F.h, z = s) => text(t, x, y, f, z, NAVY);
  const fld = (x1, y, x2, v, f = F.h, z = 10) => { dots(x1, y + 1, x2, NAVY); fit(v, x1 + 3, y - 1, x2 - x1 - 6, f, z, INK); };
  lab("I,", L, 122); const qe = "qualified Embalmer,"; fld(L + 10, 122, R - tw(qe, F.h, s) - 2, d.embalmerFull || EMBALMER.full); lab(qe, R - tw(qe, F.h, s), 122);
  { const t = `${MSS.name},   50/5 Inglewood Place,   Baulkham Hills,   NSW,   2153,   Australia,`; let z = 10.4; while (tw(t, F.h, z) > R - L) z -= 0.2; lab(t, L, 146, F.h, z); }
  lab("Hereby declare that on", L, 171); const he = ", I have Embalmed the body"; fld(L + tw("Hereby declare that on ", F.h, s), 171, R - tw(he, F.h, s) - 2, longDate(d.embalmDate)); lab(he, R - tw(he, F.h, s), 171);
  lab("Of the Late:", L, 194); const mf = "Male / Female. Aged"; const mfx = 352; fld(L + 56, 194, mfx - 4, d.name, F.hb);
  let x = mfx + lab("Male", mfx, 194); const sx = String(d.sex || "").toLowerCase(); if (sx.startsWith("m")) ring(mfx, 194, tw("Male", F.h, s), s);
  x += lab(" / ", x, 194); if (sx.startsWith("f")) ring(x, 194, tw("Female", F.h, s), s); x += lab("Female. Aged", x, 194);
  fld(x + 3, 194, R - tw("years", F.h, s) - 2, d.age); lab("years", R - tw("years", F.h, s), 194);
  lab("Who died at", L, 217); fld(L + 54, 217, R, d.placeOfDeath);
  k.para("I further declare that the embalming procedure was in accordance with the provisions of the Public Health (Disposal of Bodies) Regulation 2002.“Indefinite Preservation”. Indefinite preservation, by internationally accepted embalming techniques is NOT possible. The length of preservation by embalming depends on a variety of “intrinsic factors” (i.e. circulatory conditions, level of body moisture, pathological processes) and “Extrinsic factors” (i.e. type, strength and volume of embalming chemicals used, climate and environment inside the burial chamber, environmental moulds, bacteria etc.)There is absolutely no way to determine the degree or length of time that preservation can be maintained.", L, 249, R - L, F.hi, 8.6, 12.2, NAVY);
  lab("The following chemicals were used in the Embalming process of the body:", L, 355);
  const pairs = [["disinfectant", "Disinfectant", "arterial", "Arterial Fluid"], ["cauterant", "Cauterant", "modifier", "Modifier, Humectant"], ["water", "Water Corrective", "tinctorial", "Tinctorial Agent"], ["preinjection", "Pre-Injection", "cavity", "Cavity Chemical"], ["coinjection", "Co-Injection", "other", "Other Chemicals"]];
  pairs.forEach(([a, al, b, bl], i) => { const y = 378 + i * 22;
    lab(al, L, y, F.h, 8.4); fld(178, y, 238, d.chem?.[a]?.v, F.h, 9.5); lab("mls", 240, y, F.h, 8.4);
    lab(bl, 336, y, F.h, 8.4); fld(450, y, 500, d.chem?.[b]?.v, F.h, 9.5); lab("mls", 502, y, F.h, 8.4); });
  lab("Quantity injected arterially:", L, 489); fld(198, 489, 262, d.totalArterial); lab("Litres", 265, 489);
  lab("Working Solution Index", 336, 489); fld(440, 489, R - 10, d.index); lab("%", R - 8, 489);
  lab("Arteries injected:", L, 529); { const ls = k.wrap(arteriesText(d), F.h, 10, R - L - 84); fld(L + 80, 529, R, ls[0]); fld(L, 551, R, ls.slice(1).join(" ")); }
  lab("Hypodermic Treatment:", L, 571); fld(L + 106, 571, 248, d.hypoLitres); lab("Litres", 250, 571); fld(280, 571, R, d.hypoText);
  lab("Cause of Death", L, 593); { const ls = k.wrap(d.causeOfDeath || "", F.h, 10, R - L - 74); fld(L + 70, 593, R, ls[0]); fld(L, 614, R, ls.slice(1).join(" ")); }
  lab("Complications effecting Embalming process:", L, 634); { const ls = k.wrap(d.complications || "", F.h, 10, R - L - 200); fld(L + 196, 634, R, ls[0]); fld(L, 655, R, ls.slice(1).join(" ")); }
  lab("Renal Impairment:", L, 676); fld(L + 82, 676, 270, d.renal); lab("Jaundice:", 272, 676); fld(318, 676, 418, d.jaundice); lab("Obesity", 420, 676); fld(456, 676, R, d.obesity);
  lab("Oedema:", L, 697); fld(L + 40, 697, 270, d.oedema); x = 272 + lab("Autopsy: ", 272, 697);
  lab("Yes", x, 697); if (yn(d.autopsy) === "YES") ring(x, 697, tw("Yes", F.h, s), s); x += tw("Yes", F.h, s); x += lab(" / ", x, 697); lab("No", x, 697); if (yn(d.autopsy) === "NO") ring(x, 697, tw("No", F.h, s), s);
  lab("Approx. Weight", 384, 697); fld(452, 697, R, d.weight);
  lab("Signed", L, 726, F.h, 10.4); dots(L + 40, 727, R, NAVY); await sig(d.sigEmb, L + 60, 694, 190, 32);
  lab("a member of the *Australian AIE, *British BIE, *New Zealand NZIE Institute of  Embalming,", L, 739, F.h, 9.8);
  lab("or holder of another qualification which has been approved by the Director-General, NSW Health,", L, 751, F.h, 9.8);
  lab("Membership number and organization:", L, 774, F.h, 10); const org = { AIE: "Australian Institute of Embalming (AIE)", BIE: "British Institute of Embalmers (BIE)", NZEA: "New Zealand Embalmers Association (NZEA)" }[d.institute] || d.institute || "";
  fld(L + 182, 774, R, [d.membershipNo, org].filter(Boolean).join(" · "));
  k.footer("Embalming Report (Vault)", 30);
  return k.pdf.save();
}

// ════════════ 4. CERTIFICATE OF EMBALMING — VAULT (landscape) ════════════
async function certVault(lib, A, d) {
  const k = await kit(lib, A, d, [841.89, 595.28]);
  const { F, rgb, text, center, fit, sig, tw, W } = k;
  const K = rgb(0.1, 0.1, 0.1), INK = rgb(0.05, 0.1, 0.35), s = 12.4;
  k.border(); k.watermark(W / 2, 310, 330, 0.8);
  center("CERTIFICATE OF EMBALMING", 114, F.t, 44, rgb(0.2, 0.3, 0.45));
  const it = (t, x, y, z = s) => text(t, x, y, F.ti, z, K);
  it(`I, ${d.embalmerSign || EMBALMER.signName},`, 70, 168);
  it("Qualified Embalmer and member of the Australian Institute of Embalming, declare that I have thoroughly embalmed the", 70, 194);
  const x = 70 + it("body of the Late:", 70, 220); fit(d.name, x + 10, 220, 420, F.tbi, 15, INK);
  it("In accordance with internationally accepted health practices, the body is in a sanitary condition consistent with existing", 70, 256);
  it("standards for overseas shipment and/or above-ground burials.", 70, 282);
  it("Signed:", 70, 350); await sig(d.sigEmb, 125, 312, 170, 52); k.line(122, 356, 330, 0.5, rgb(0.6, 0.6, 0.6));
  it("Date:", 540, 350); fit(longDate(d.embalmDate), 578, 350, 200, F.ti, s, INK); k.line(575, 356, 770, 0.5, rgb(0.6, 0.6, 0.6));
  it(`Printed: ${d.embalmerFull || EMBALMER.full}`, 70, 410, 11); it("Qualifications:", 70, 428, 11); text(d.qualification || EMBALMER.qualification, 70, 446, F.t, 9.5, K);
  [MSS.name, MSS.street, MSS.suburb, MSS.country, `Email: ${MSS.email}`, `Ph.: ${MSS.phone}`].forEach((l, i) => it(l, 540, 410 + i * 18, 11));
  k.footer("Certificate of Embalming (Vault)", 30);
  return k.pdf.save();
}

const BUILD = { certNSW, bioRepat, report, certVault, bioVault };
