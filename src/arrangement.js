// Reads arrangement PDFs from funeral arrangement software (FuneralBuddy "Funeral Sheet" and
// "Case Report") into one set of details. The text is read in the browser with pdf.js — no AI,
// nothing leaves the device until the FD saves.

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/";

// PDF → pages of rows; each row = [{x, s}] left to right
export async function pdfRows(file) {
  const pdfjs = await import(/* @vite-ignore */ PDFJS + "pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    pages.push(toRows(tc.items.map(it => ({ x: it.transform[4], y: it.transform[5], s: it.str }))));
  }
  return pages;
}

export function toRows(items) {
  const rows = [];
  items.filter(i => String(i.s).trim()).sort((a, b) => b.y - a.y || a.x - b.x).forEach(i => {
    const r = rows.find(r => Math.abs(r.y - i.y) <= 2);
    if (r) r.cells.push({ x: i.x, s: String(i.s).trim() }); else rows.push({ y: i.y, cells: [{ x: i.x, s: String(i.s).trim() }] });
  });
  return rows.map(r => r.cells.sort((a, b) => a.x - b.x));
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function isoDate(s) {
  const m = String(s || "").match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/);
  if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${String(MON[m[2].toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = String(s || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (d) return `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
  const i = String(s || "").match(/(\d{4})-(\d{2})-(\d{2})/);
  return i ? i[0] : "";
}
export function time24(s) {
  const m = String(s || "").match(/(\d{1,2})[:.](\d{2})\s*(am|pm)?/i);
  if (!m) return "";
  let h = +m[1]; const ap = (m[3] || "").toLowerCase();
  if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}
const blank = v => !v || /^[-—–]$/.test(String(v).trim());
// "247 Jamboree Avenue, Denham Court, NSW, 2565, Australia" → "247 Jamboree Avenue, Denham Court NSW 2565"; "MINCHINBURY" → "Minchinbury"
export function tidyAddr(s) {
  let p = String(s || "").replace(/,\s*Australia$/i, "").split(/\s*,\s*/).filter(Boolean);
  const st = /^(NSW|QLD|VIC|ACT|SA|WA|TAS|NT)$/i;
  const out = []; for (let i = 0; i < p.length; i++) {
    if (st.test(p[i]) && out.length) { out[out.length - 1] += " " + p[i].toUpperCase(); continue; }
    if (/^\d{4}$/.test(p[i]) && out.length) { out[out.length - 1] += " " + p[i]; continue; }
    out.push(p[i] === p[i].toUpperCase() && /[A-Z]{3}/.test(p[i]) ? cap(p[i]) : p[i]);
  }
  return out.join(", ");
}
const cap = s => String(s || "").toLowerCase().replace(/(^|[\s'-])\S/g, c => c.toUpperCase());

// Grid labels (Case Report): a row of CAPITAL labels with the values on the row below
const GRID = {
  "CASE NUMBER": "caseNumber", "DISPOSAL METHOD": "disposition", "SERVICE DATE": "serviceDate", "SERVICE TIME": "serviceTime",
  "SERVICE LOCATION": "serviceLocation", "ARRANGER": "arranger", "FIRST NAME": "first", "MIDDLE NAME": "middle", "LAST NAME": "lastName",
  "PREFERRED NAME": "preferredName", "SEX": "sex", "DATE OF BIRTH": "dob", "DATE OF DEATH": "dod", "AGE": "age", "RELIGION": "religion",
  "OCCUPATION": "occupation", "MARITAL STATUS": "maritalStatus", "PLACE OF BIRTH": "placeOfBirth", "COUNTRY OF BIRTH": "countryOfBirth",
  "ADDRESS": "address", "PARENT 1": "parent1", "PARENT 2": "parent2", "PLACE OF DEATH": "placeOfDeath", "HOSPITAL / FACILITY": "facility",
  "SUBURB": "deathSuburb", "CAUSE OF DEATH": "causeOfDeath", "MCCD ISSUED": "mccdIssued", "DOCTOR NAME": "doctorName",
  "DOCTOR PHONE": "doctorPhone", "CORONER CASE": "coroner", "TRANSFER FROM": "transferFrom", "TRANSFER DATE": "transferDate",
};
// Side-by-side labels (Funeral Sheet): "Label  value" on one row
const PAIRS = {
  "Full name": "fullName", "Sex": "sex", "Date of birth": "dob", "Date of death": "dod", "Place of death": "placeOfDeath",
  "Mode of disposal": "disposition", "Facility": "disposalFacility", "Facility address": "disposalAddress", "Date": "disposalDate",
  "Name": "nokName", "Relationship": "nokRel", "Phone": "nokPhone", "Email": "nokEmail",
};

export function parseArrangement(pages) {
  const out = { products: [] }, put = (k, v) => { if (!blank(v) && !out[k]) out[k] = String(v).trim(); };
  const all = pages.flat();
  const text = all.map(r => r.map(c => c.s).join(" ")).join("\n");
  if (/FuneralBuddy/i.test(text) || /Funeral Sheet ·/.test(text)) out.software = "FuneralBuddy";
  const caseNo = text.match(/\bCase\s+([A-Z]{2,}[\w-]*-\d{4}-\d+)/) || text.match(/\b([A-Z]{2,}_?-\d{4}-\d{3,})\b/);
  if (caseNo) out.caseNumber = caseNo[1];
  const home = all[0]?.[0]?.s; if (/Funeral|Co\.|Pty/i.test(home || "")) out.funeralHome = home;

  for (let i = 0; i < all.length; i++) {
    const row = all[i], next = all[i + 1] || [];
    // Case Report grid
    if (row.some(c => GRID[c.s]) && row.every(c => /[A-Z]/.test(c.s) && c.s === c.s.toUpperCase())) {
      row.forEach(c => { const v = next.find(n => Math.abs(n.x - c.x) < 25); if (v) put(GRID[c.s], v.s); });
      continue;
    }
    // Funeral Sheet label/value pairs
    for (let j = 0; j < row.length - 1; j++) if (PAIRS[row[j].s] && !PAIRS[row[j + 1].s]) put(PAIRS[row[j].s], row[j + 1].s);
    // Coffin: the line under the "Coffin" heading (left column)
    const cof = row.find(c => c.s === "Coffin");
    if (cof) { const v = next.find(n => Math.abs(n.x - cof.x) < 10); if (v && !PAIRS[v.s]) put("coffin", v.s); }
    // Products
    row.forEach((c, j) => { if (/^Flowers \/ other$|^Other products?$/i.test(c.s) && row[j + 1]) out.products.push(row[j + 1].s); });
    // Services table: TYPE | DATE · TIME | VENUE | CELEBRANT
    if (row.some(c => c.s === "TYPE") && row.some(c => /^VENUE$/.test(c.s))) {
      const col = n => row.find(c => c.s.startsWith(n))?.x;
      const xs = { type: col("TYPE"), when: col("DATE"), venue: col("VENUE"), cel: col("CELEBRANT") };
      for (let k = i + 1; k < all.length; k++) {
        const r = all[k]; if (r.length < 2 || !isoDate(r.map(c => c.s).join(" "))) break;
        const at = x => r.find(c => x != null && Math.abs(c.x - x) < 25)?.s || "";
        (out.services = out.services || []).push({ type: at(xs.type), date: isoDate(at(xs.when)), time: time24(at(xs.when).split("·")[1] || ""), venue: at(xs.venue), celebrant: blank(at(xs.cel)) ? "" : at(xs.cel) });
      }
    }
    // Case Report contacts: "Mrs Maha Awadallah [PRIMARY / INFORMANT / NOK]" then relationship, Phone:, Email:, Address:
    if (row.length === 1 && /\[[^\]]*(PRIMARY|NOK|INFORMANT)[^\]]*\]/.test(row[0].s) && !out.nokName2) {
      out.nokName2 = row[0].s.replace(/\s*\[.*$/, "").replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, "").trim();
      if (next.length === 1 && !/:$/.test(next[0].s)) put("nokRel", next[0].s);
      for (let k = i + 1; k < Math.min(all.length, i + 7); k++) {
        const lab = all[k][0]?.s, v = all[k][1]?.s;
        if (lab === "Phone:") put("nokPhone", v); if (lab === "Email:") put("nokEmail", v); if (lab === "Address:") put("nokAddress", v);
      }
    }
  }
  put("nokName", out.nokName2); delete out.nokName2;

  // Tidy into the shape Lumière uses
  const r = { ...out };
  if (out.first || out.middle) r.firstName = [out.first, out.middle].filter(x => !blank(x)).join(" ");
  else if (out.fullName) { const p = out.fullName.trim().split(/\s+/); r.lastName = r.lastName || p.pop(); r.firstName = p.join(" "); }
  delete r.first; delete r.middle; delete r.fullName;
  if (r.sex) r.sex = /^m/i.test(r.sex) ? "Male" : /^f/i.test(r.sex) ? "Female" : "";
  ["dob", "dod", "disposalDate", "serviceDate", "transferDate"].forEach(k => { if (r[k]) r[k] = isoDate(r[k]); });
  if (r.serviceTime) r.serviceTime = time24(r.serviceTime);
  if (r.disposition) r.disposition = /crem/i.test(r.disposition) ? "Cremation" : /buri/i.test(r.disposition) ? "Burial" : /repat/i.test(r.disposition) ? "Repat" : cap(r.disposition);
  if (r.disposalFacility) r.disposalLocation = [r.disposalFacility, tidyAddr(r.disposalAddress).replace(/\s+\d{4}$/, "")].filter(Boolean).join(", ");
  if (r.coffin) { const [style, colour, size] = r.coffin.split(/\s+-\s+/); r.coffinType = style || ""; r.coffinColour = colour || ""; r.coffinSize = size || ""; }
  const svc = (r.services || []).find(s => !/^(burial|cremation)$/i.test(s.type)) || (r.services || [])[0];
  if (svc) { r.serviceDate = r.serviceDate || svc.date; r.serviceTime = r.serviceTime || svc.time; r.serviceLocation = r.serviceLocation || svc.venue; r.serviceType = svc.type; if (svc.celebrant) r.celebrant = svc.celebrant; }
  ["address", "nokAddress", "serviceLocation"].forEach(k => { if (r[k]) r[k] = tidyAddr(r[k]); });
  if (r.age && !/^\d+$/.test(r.age)) delete r.age;
  ["mccdIssued", "coroner"].forEach(k => { if (r[k]) r[k] = /^y/i.test(r[k]) ? "Yes" : /^n/i.test(r[k]) ? "No" : r[k]; });
  if (!r.products.length) delete r.products;
  return r;
}

// Merge a newer read into an existing record: only fills blanks, never overwrites what's there
export function mergeArrangement(old, add) {
  const m = { ...(old || {}) };
  Object.entries(add || {}).forEach(([k, v]) => {
    if (k === "products") m.products = [...new Set([...(m.products || []), ...v])];
    else if (blank(m[k]) && !blank(v)) m[k] = v;
  });
  return m;
}

// How Lumière fills the check-in from it
export function placeType(place) {
  const p = String(place || "");
  if (!p) return "";
  if (/hospital|medical cent|health/i.test(p)) return "Hospital";
  if (/nursing|aged|care|lodge|village|manor|opal|bupa|uniting|anglicare|baptistcare|arcare|regis|estia|hammondcare|thompson health/i.test(p)) return "Nursing Home";
  if (/home|residence|^\d+\s/i.test(p)) return "Home";
  return "Other";
}

// What goes into the 2nd Note (only into empty answers)
export function arrangementToNote(r) {
  const a = {};
  if (r.disposition) a.disposition = r.disposition;
  if (r.disposalLocation) a.disposalLocation = r.disposalLocation;
  if (r.serviceDate) a.funeralDate = r.serviceDate; else if (r.disposalDate && r.disposition === "Burial") a.funeralDate = r.disposalDate;
  if (r.serviceTime) a.funeralTime = r.serviceTime;
  if (r.serviceLocation) a.funeralLocation = r.serviceLocation;
  if (r.coffinType) a.coffinType = r.coffinType;
  const col = ["Maple", "Teak", "Rosewood", "White", "Black", "Timber", "Cardboard"].find(c => new RegExp(c, "i").test(r.coffinColour || ""));
  if (col) a.coffinColour = col;
  const size = ["Under", "Std", "OS1", "OS2", "OS3", "OS4", "OS5", "Baby"].find(s => s.toLowerCase() === String(r.coffinSize || "").toLowerCase());
  if (size) a.coffinSize = size;
  const prod = (r.products || []).join(" | ");
  if (/full embalm/i.test(prod)) a.prep = "Full Embalm"; else if (/viewing|embalm/i.test(prod)) a.prep = "Viewing Embalm (TP)"; else if (/basic prep/i.test(prod)) a.prep = "Basic Prep";
  const fl = (r.products || []).find(p => /flower/i.test(p)); if (fl) a.flowerType = fl.replace(/^[A-Z]?\d+\s*-\s*/, "");
  if (r.arranger) a.arrangedBy = r.arranger;
  if (r.address) a._drAddr = r.address;
  const extra = (r.products || []).filter(p => !/flower|basic prep|embalm|service fee/i.test(p));
  if (extra.length) a.comments = "From arrangement: " + extra.join(", ");
  return a;
}
