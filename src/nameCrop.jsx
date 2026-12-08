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

// The death document for a case: MCCD first, then Coroner's BO, Life Extinct, VOD
const ORDER = [["MCCD", /(^|_)MCCD(_|\.)/i], ["Coroners BO", /Coroners_BO/i], ["LE", /(^|_)LE(_|\.)/], ["VOD", /(^|_)VOD(_|\.)/]];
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

// Cut a full-width band around the name (generous padding, so slightly-off positions still show it)
function cutBand(cv, box) {
  let [x0, y0, x1, y1] = (box || []).map(Number);
  if (![x0, y0, x1, y1].every(v => v >= 0 && v <= 1) || y1 <= y0) throw new Error("no box");
  const pad = Math.max(0.035, (y1 - y0) * 0.6);
  const top = Math.max(0, y0 - pad), bot = Math.min(1, y1 + pad);
  const left = Math.max(0, Math.min(x0 - 0.08, 0.02)), right = 1;
  const sx = Math.round(left * cv.width), sy = Math.round(top * cv.height), sw = Math.round((right - left) * cv.width), sh = Math.max(20, Math.round((bot - top) * cv.height));
  const out = document.createElement("canvas"), k = Math.min(1, 1400 / sw);
  out.width = Math.round(sw * k); out.height = Math.round(sh * k);
  out.getContext("2d").drawImage(cv, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out;
}

const inflight = {};
// Returns { path, label, docPath } — makes and saves the strip if the case doesn't have one yet
export function ensureNameCrop(c) {
  if (!c?.id) return Promise.resolve(null);
  if (c.prep?.nameCrop?.path) return Promise.resolve(c.prep.nameCrop);
  return inflight[c.id] || (inflight[c.id] = (async () => {
    // Someone else may have made it since this screen loaded
    try { const r = await fetch(`${SUPABASE_URL}/rest/v1/cases?id=eq.${c.id}&select=prep`, { headers: H }); const p = (await r.json())?.[0]?.prep; if (p?.nameCrop?.path) return p.nameCrop; } catch (e) {}
    const doc = await findDeathDoc(c.id);
    if (!doc) return { none: true };
    const url = pub(doc.path);
    let pdf = null, cv = null, body;
    if (doc.isPdf) { body = { label: doc.label, mode: "namebox", pdfUrl: url }; }
    else { cv = await imgCanvas(url); body = { label: doc.label, mode: "namebox", images: [b64(cv)] }; }
    const r = await fetch("/api/read-document", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.nameBox) return { docPath: doc.path, label: doc.label, failed: true };
    if (doc.isPdf) { pdf = await pdfDoc(url); cv = await pageCanvas(pdf, j.namePage || 1); }
    const band = cutBand(cv, j.nameBox);
    const blob = await new Promise(res => band.toBlob(res, "image/jpeg", 0.9));
    const path = `name-crops/${c.id}_${Date.now()}.jpg`;
    const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, { method: "POST", headers: { ...H, "Content-Type": "image/jpeg", "x-upsert": "true" }, body: blob });
    if (!up.ok) return { docPath: doc.path, label: doc.label, failed: true };
    const nc = { path, label: doc.label, docPath: doc.path, read: [j.givenNames, j.familyName].filter(Boolean).join(" "), at: new Date().toISOString() };
    try {
      const r2 = await fetch(`${SUPABASE_URL}/rest/v1/cases?id=eq.${c.id}&select=prep`, { headers: H }); const prep = (await r2.json())?.[0]?.prep || {};
      await fetch(`${SUPABASE_URL}/rest/v1/cases?id=eq.${c.id}`, { method: "PATCH", headers: { ...H, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ prep: { ...prep, nameCrop: nc } }) });
    } catch (e) {}
    return nc;
  })().finally(() => { setTimeout(() => delete inflight[c.id], 1000); }));
}

const DOC = { "MCCD": "MCCD", "Coroners BO": "Coroner's BO", "LE": "Life Extinct", "VOD": "VOD" };
// The strip on its own
export function DocNameStrip({ c }) {
  const [nc, setNc] = useState(c?.prep?.nameCrop || null), [busy, setBusy] = useState(!c?.prep?.nameCrop?.path);
  useEffect(() => { let live = true; if (!c?.id) return; if (c.prep?.nameCrop?.path) { setNc(c.prep.nameCrop); setBusy(false); return; }
    setBusy(true); ensureNameCrop(c).then(x => { if (live) { setNc(x); setBusy(false); } }).catch(() => { if (live) { setNc({ failed: true }); setBusy(false); } });
    return () => { live = false; }; }, [c?.id]);
  const box = "rounded-xl border-2 border-amber-400 bg-amber-50 p-3";
  const head = <div className="text-[11px] font-black uppercase tracking-widest text-amber-900 mb-2">✍️ Name as written on the {DOC[nc?.label] || "MCCD / BO"}</div>;
  if (busy) return <div className={box}>{head}<p className="text-sm text-amber-900 py-4 text-center">Finding the name on the death certificate…</p></div>;
  if (!nc || nc.none) return <div className={box}>{head}<p className="text-sm text-amber-900">No MCCD or BO has been scanned for this deceased. Check the spelling against the paperwork.</p></div>;
  if (!nc.path) return <div className={box}>{head}<p className="text-sm text-amber-900">Couldn't find the name automatically. {nc.docPath && <a href={pub(nc.docPath)} target="_blank" rel="noreferrer" className="underline font-black">Open the {DOC[nc.label] || "document"}</a>} and check the spelling.</p></div>;
  return <div className={box}>{head}
    <a href={pub(nc.docPath || nc.path)} target="_blank" rel="noreferrer" title="Open the full document"><img src={pub(nc.path)} alt={"Name on the " + (DOC[nc.label] || "document")} className="w-full rounded-lg border border-amber-300 bg-white" /></a>
    <p className="text-[11px] text-amber-900 mt-1.5">Check every letter matches the name plate. Tap the picture to open the full {DOC[nc.label] || "document"}.</p>
  </div>;
}
// Strip and name plate side by side (stacked on a phone)
export function NameCheckPair({ c, children }) {
  return <div className="grid md:grid-cols-2 gap-3 items-start"><DocNameStrip c={c} /><div>{children}</div></div>;
}
