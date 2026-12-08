// "Check the spelling": a strip cut from the deceased's MCCD / BO showing the name as written,
// shown next to the name plate (name plate editor, Name Plates, 2nd Note and check-out).
// Found once per case (Claude marks where the name is), cut from the real scan, then saved.
import React, { useEffect, useState } from "react";

const SUPABASE_URL = "https://qhazwfbhbelpcfwczjdb.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFoYXp3ZmJoYmVscGNmd2N6amRiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4ODQ1MTEsImV4cCI6MjA5NjQ2MDUxMX0.2xg7Kj56r7n_x2nZxbttqZU6Rly6ZSSnpuequpyihBo";
const BUCKET = "Case-documents";
const H = { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY };
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/";
const pub = p => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${p.split("/").map(encodeURIComponent).join("/")}`;

// The death certificate for a case: MCCD first, then the Coroner's BO (LE and VOD are only interim, so not used)
const ORDER = [["MCCD", /(^|_)MCCD(_|\.)/i], ["Coroners BO", /Coroners_BO/i]];
export async function findDeathDoc(caseId) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${BUCKET}`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ prefix: `${caseId}/`, limit: 100 }) });
  const files = r.ok ? (await r.json()) || [] : [];
  for (const [label, re] of ORDER) {
    const f = files.find(x => re.test(x.name) && /\.(pdf|jpe?g|png|webp)$/i.test(x.name));
    if (f) return { label, path: `${caseId}/${f.name}`, isPdf: /\.pdf$/i.test(f.name) };
  }
  return null;
}

async function pdfDoc(url) {
  const pdfjs = await import(/* @vite-ignore */ PDFJS + "pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
  return pdfjs.getDocument({ url }).promise;
}
async function pageCanvas(doc, n) {
  const page = await doc.getPage(Math.min(Math.max(1, n || 1), doc.numPages));
  const vp0 = page.getViewport({ scale: 1 }), scale = Math.min(3, 2000 / Math.max(vp0.width, vp0.height));
  const vp = page.getViewport({ scale }), cv = document.createElement("canvas");
  cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
  await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
  return cv;
}
function imgCanvas(url, max = 2000) {
  return new Promise((res, rej) => { const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement("canvas"); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); res(cv); }; img.onerror = () => rej(new Error("image")); img.src = url; });
}
const b64 = (cv, max = 1568) => { const s = Math.min(1, max / Math.max(cv.width, cv.height)); const c2 = document.createElement("canvas"); c2.width = Math.round(cv.width * s); c2.height = Math.round(cv.height * s); c2.getContext("2d").drawImage(cv, 0, 0, c2.width, c2.height); return c2.toDataURL("image/jpeg", 0.85).split(",")[1]; };

// Draw a numbered ruler (0–100 % of the page height) down the left side, so the reader can give
// exact positions instead of estimating them
function withRuler(cv, max = 1568) {
  const s = Math.min(1, max / Math.max(cv.width, cv.height)), W = Math.round(cv.width * s), Hh = Math.round(cv.height * s), M = 64;
  const out = document.createElement("canvas"); out.width = W + M; out.height = Hh;
  const g = out.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, out.width, out.height); g.drawImage(cv, M, 0, W, Hh);
  for (let p = 0; p <= 100; p += 2.5) {
    const y = Math.round(p / 100 * (Hh - 1)), major = p % 5 === 0;
    g.strokeStyle = major ? "rgba(220,0,0,0.55)" : "rgba(220,0,0,0.22)"; g.lineWidth = major ? 1.2 : 1;
    g.beginPath(); g.moveTo(major ? 0 : M - 14, y); g.lineTo(out.width, y); g.stroke();
    if (major) { g.fillStyle = "#c00"; g.font = "bold 17px Arial"; g.textBaseline = p === 0 ? "top" : p === 100 ? "bottom" : "middle"; g.fillText(String(p), 4, y); }
  }
  return out.toDataURL("image/jpeg", 0.85).split(",")[1];
}

// Cut the details section: from `top` to `bottom` (fractions of the page height)
function cutBand(cv, top, bottom, label, off = 0, grow = 0) {
  if (!(top >= 0 && bottom <= 1 && bottom > top)) throw new Error("no box");
  const t0 = Math.max(0, top - 0.02 + off - grow), b0 = Math.min(1, bottom + 0.02 + off + grow);
  const left = 0, right = label === "MCCD" ? 0.68 : 1; // MCCD: names, dates, age, sex are on the left
  const sx = 0, sy = Math.round(t0 * cv.height), sw = Math.round((right - left) * cv.width), sh = Math.max(20, Math.round((b0 - t0) * cv.height));
  const out = document.createElement("canvas"), k = Math.min(1, 1600 / sw);
  out.width = Math.round(sw * k); out.height = Math.round(sh * k);
  out.getContext("2d").drawImage(cv, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out;
}

async function loadPages(doc) {
  const url = pub(doc.path);
  if (!doc.isPdf) return [await imgCanvas(url)];
  const pdf = await pdfDoc(url), pages = [];
  for (let n = 1; n <= Math.min(3, pdf.numPages); n++) pages.push(await pageCanvas(pdf, n));
  return pages;
}
async function saveStrip(c, doc, cv, pos, extra = {}) {
  const band = cutBand(cv, pos.top, pos.bottom, doc.label, pos.off || 0, pos.grow || 0);
  const blob = await new Promise(res => band.toBlob(res, "image/jpeg", 0.9));
  const path = `name-crops/${c.id}_${Date.now()}.jpg`;
  const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, { method: "POST", headers: { ...H, "Content-Type": "image/jpeg", "x-upsert": "true" }, body: blob });
  if (!up.ok) throw new Error("upload");
  const nc = { v: CROP_V, path, label: doc.label, docPath: doc.path, isPdf: doc.isPdf, page: pos.page, top: pos.top, bottom: pos.bottom, off: pos.off || 0, grow: pos.grow || 0, ...extra, at: new Date().toISOString() };
  try {
    const r2 = await fetch(`${SUPABASE_URL}/rest/v1/cases?id=eq.${c.id}&select=prep`, { headers: H }); const prep = (await r2.json())?.[0]?.prep || {};
    await fetch(`${SUPABASE_URL}/rest/v1/cases?id=eq.${c.id}`, { method: "PATCH", headers: { ...H, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ prep: { ...prep, nameCrop: nc } }) });
  } catch (e) {}
  return nc;
}

const inflight = {};
export const CROP_V = 3; // 3 = positions read off a ruler (2 was an estimate, 1 was name only)
const fresh = nc => nc?.path && (nc.v || 1) >= CROP_V;
// Returns the saved strip — makes it if the case doesn't have one yet
export function ensureNameCrop(c) {
  if (!c?.id) return Promise.resolve(null);
  if (fresh(c.prep?.nameCrop)) return Promise.resolve(c.prep.nameCrop);
  return inflight[c.id] || (inflight[c.id] = (async () => {
    try { const r = await fetch(`${SUPABASE_URL}/rest/v1/cases?id=eq.${c.id}&select=prep`, { headers: H }); const p = (await r.json())?.[0]?.prep; if (fresh(p?.nameCrop)) return p.nameCrop; } catch (e) {}
    const doc = await findDeathDoc(c.id);
    if (!doc) return { none: true };
    const pages = await loadPages(doc);
    const r = await fetch("/api/read-document", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: doc.label, mode: "namebox", images: pages.map(cv => withRuler(cv)) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !(j.bottom > j.top)) return { docPath: doc.path, label: doc.label, failed: true };
    const page = Math.min(pages.length, Math.max(1, j.namePage || 1));
    return saveStrip(c, doc, pages[page - 1], { page, top: j.top, bottom: j.bottom }, { read: [j.givenNames, j.familyName].filter(Boolean).join(" ") });
  })().finally(() => { setTimeout(() => delete inflight[c.id], 1000); }));
}
// Staff nudge: move the strip up / down, or show more
export async function adjustNameCrop(c, nc, dOff, dGrow) {
  const doc = { path: nc.docPath, label: nc.label, isPdf: nc.isPdf ?? /\.pdf$/i.test(nc.docPath || "") };
  const pages = await loadPages(doc);
  return saveStrip(c, doc, pages[(nc.page || 1) - 1] || pages[0], { page: nc.page || 1, top: nc.top, bottom: nc.bottom, off: (nc.off || 0) + dOff, grow: Math.max(0, (nc.grow || 0) + dGrow) }, { read: nc.read || "", adjusted: true });
}

const DOC = { "MCCD": "MCCD", "Coroners BO": "Coroner's BO" };
// The strip on its own
export function DocNameStrip({ c }) {
  const [nc, setNc] = useState(fresh(c?.prep?.nameCrop) ? c.prep.nameCrop : null), [busy, setBusy] = useState(!fresh(c?.prep?.nameCrop)), [adj, setAdj] = useState(false);
  useEffect(() => { let live = true; if (!c?.id) return; if (fresh(c.prep?.nameCrop)) { setNc(c.prep.nameCrop); setBusy(false); return; }
    setBusy(true); ensureNameCrop(c).then(x => { if (live) { setNc(x); setBusy(false); } }).catch(() => { if (live) { setNc({ failed: true }); setBusy(false); } });
    return () => { live = false; }; }, [c?.id]);
  const box = "rounded-xl border-2 border-amber-400 bg-amber-50 p-3";
  const head = <div className="text-[11px] font-black uppercase tracking-widest text-amber-900 mb-2">✍️ Name &amp; dates as written on the {DOC[nc?.label] || "MCCD / BO"}</div>;
  if (busy) return <div className={box}>{head}<p className="text-sm text-amber-900 py-4 text-center">Finding the details on the death certificate…</p></div>;
  if (!nc || nc.none) return <div className={box}>{head}<p className="text-sm text-amber-900">No MCCD or BO yet (an LE or VOD isn't used). Check the spelling against the paperwork; the strip appears once the MCCD or BO is scanned.</p></div>;
  if (!nc.path) return <div className={box}>{head}<p className="text-sm text-amber-900">Couldn't find the name automatically. {nc.docPath && <a href={pub(nc.docPath)} target="_blank" rel="noreferrer" className="underline font-black">Open the {DOC[nc.label] || "document"}</a>} and check the spelling.</p></div>;
  async function nudge(dOff, dGrow) { if (adj) return; setAdj(true); try { const x = await adjustNameCrop(c, nc, dOff, dGrow); setNc(x); } catch (e) { alert("Couldn't move it — try again."); } setAdj(false); }
  const nb = "px-3 py-1.5 rounded-lg border-2 border-amber-400 bg-white text-amber-900 text-xs font-black disabled:opacity-40";
  return <div className={box}>{head}
    <a href={pub(nc.docPath || nc.path)} target="_blank" rel="noreferrer" title="Open the full document"><img src={pub(nc.path)} alt={"Name on the " + (DOC[nc.label] || "document")} className={"w-full rounded-lg border border-amber-300 bg-white " + (adj ? "opacity-40" : "")} /></a>
    <p className="text-[11px] text-amber-900 mt-1.5">Check every letter of the name, and the dates, match the name plate. Tap the picture to open the full {DOC[nc.label] || "document"}.</p>
    {nc.top != null && <div className="flex flex-wrap items-center gap-1.5 mt-2"><span className="text-[10px] font-black uppercase text-amber-900 mr-1">Not showing the name?</span>
      <button type="button" disabled={adj} onClick={() => nudge(-0.04, 0)} className={nb}>▲ Up</button>
      <button type="button" disabled={adj} onClick={() => nudge(0.04, 0)} className={nb}>▼ Down</button>
      <button type="button" disabled={adj} onClick={() => nudge(0, 0.04)} className={nb}>＋ Show more</button>
      {adj && <span className="text-[11px] text-amber-900">Moving…</span>}</div>}
  </div>;
}
// Strip and name plate side by side (stacked on a phone)
export function NameCheckPair({ c, children }) {
  return <div className="grid md:grid-cols-2 gap-3 items-start"><DocNameStrip c={c} /><div>{children}</div></div>;
}

// Prepare strips for every deceased in care that doesn't have one yet (one at a time)
let running = false;
export async function backfillNameCrops(cases, onDone, onProgress) {
  if (running) return { busy: true };
  running = true; let made = 0, failed = 0;
  const todo = (cases || []).filter(c => c && !c.checkedOut && c.status !== "part" && !fresh(c.prep?.nameCrop));
  try {
    for (let i = 0; i < todo.length; i++) {
      onProgress && onProgress(i, todo.length);
      try { const nc = await ensureNameCrop(todo[i]); if (nc?.path) { made++; onDone && onDone(todo[i], nc); } else failed++; } catch (e) { failed++; }
    }
  } finally { running = false; }
  onProgress && onProgress(todo.length, todo.length);
  return { made, failed, total: todo.length };
}
