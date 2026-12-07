// Daily summary: check-ins, 2nd Notes and changes for a 24-hour window (Sydney time).
// Used by the Dashboard (print) and api/daily-summary.js (7am weekday email to info@).

const TZ = "Australia/Sydney";

// Wall-clock parts of a UTC instant in Sydney
function sydParts(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, wd: p.weekday };
}
// UTC instant for a Sydney wall-clock time
function sydTime(y, m, d, h) {
  let t = Date.UTC(y, m - 1, d, h);
  for (let i = 0; i < 2; i++) { const p = sydParts(new Date(t)); t -= (Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - Date.UTC(y, m - 1, d, h)); }
  return new Date(t);
}
// The 24 hours ending at the most recent `hour`:00 Sydney time (e.g. 8am yesterday → 8am today)
export function summaryWindow(hour = 8, now = new Date()) {
  const p = sydParts(now);
  let to = sydTime(p.y, p.m, p.d, hour);
  if (to > now) { const y = new Date(Date.UTC(p.y, p.m - 1, p.d) - 86400000); to = sydTime(y.getUTCFullYear(), y.getUTCMonth() + 1, y.getUTCDate(), hour); }
  return { from: new Date(to.getTime() - 86400000), to };
}
export function sydneyNow(now = new Date()) { return sydParts(now); }

// get(path) → JSON rows from Supabase REST (client: sb; server: fetch with the anon key)
export async function loadSummary(get, from, to) {
  const F = from.toISOString(), T = to.toISOString();
  const safe = async p => { try { const r = await get(p); return Array.isArray(r) ? r : []; } catch (e) { return []; } };
  const [checkins, notesNew, notesEdited, log, pend] = await Promise.all([
    safe(`cases?select=id,case_ref,first_name,last_name,funeral_home_name,transferred_from,transferred_by,transfer_person_name,checked_in_by,checked_in_role,checked_in_at,paperwork,valuables,status,prep,status_items&checked_in_at=gte.${F}&checked_in_at=lt.${T}&order=checked_in_at.asc&limit=500`),
    safe(`second_notes?select=id,case_id,case_ref,deceased_name,funeral_home_name,submitted_by,submitted_role,submitted_at,accepted_at,accepted_by,edited_at,edited_by,edit_count,answers&submitted_at=gte.${F}&submitted_at=lt.${T}&order=submitted_at.asc&limit=500`),
    safe(`second_notes?select=id,case_id,case_ref,deceased_name,funeral_home_name,submitted_by,submitted_role,submitted_at,accepted_at,accepted_by,edited_at,edited_by,edit_count,answers&edited_at=gte.${F}&edited_at=lt.${T}&order=edited_at.asc&limit=500`),
    safe(`activity_log?select=*&created_at=gte.${F}&created_at=lt.${T}&order=created_at.asc&limit=1500`),
    safe(`cases?select=id,case_ref,first_name,last_name,funeral_home_name,pending_changes&checked_out=eq.false&limit=2000`),
  ]);
  const seen = new Set(), notes = [];
  [...notesNew, ...notesEdited].forEach(n => { if (seen.has(n.id) || n.answers?._drOnly) return; seen.add(n.id); notes.push(n); });
  notes.sort((a, b) => new Date(a.edited_at && a.edited_at >= F ? a.edited_at : a.submitted_at) - new Date(b.edited_at && b.edited_at >= F ? b.edited_at : b.submitted_at));
  // Changes made to cases: from the case's change list (still pending) and the activity log (kept after Accept)
  const changes = [];
  pend.forEach(c => (c.pending_changes || []).forEach(ch => { if (ch.at >= F && ch.at < T) changes.push({ at: ch.at, by: ch.by, ref: c.case_ref, name: `${String(c.last_name || "").toUpperCase()}, ${c.first_name || ""}`, fh: c.funeral_home_name, items: ch.changes || [] }); }));
  log.filter(l => l.action === "MORTUARY UPDATE").forEach(l => {
    if (changes.some(c => c.ref === l.case_ref && Math.abs(new Date(c.at) - new Date(l.created_at)) < 90000)) return;
    const items = String(l.detail || "").startsWith("Updated case") ? [] : String(l.detail || "").split(" · ").filter(Boolean);
    changes.push({ at: l.created_at, by: l.user_name, ref: l.case_ref, name: "", fh: l.funeral_home_name, items });
  });
  changes.sort((a, b) => new Date(a.at) - new Date(b.at));
  const other = log.filter(l => !/^(LOGIN|LOGOUT|LOGIN FAILED|MORTUARY UPDATE)$/i.test(l.action || ""));
  return { checkins: checkins.filter(c => c.status !== "part"), notes, changes, other, from, to };
}

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tm = iso => { try { return new Date(iso).toLocaleString("en-AU", { timeZone: TZ, weekday: "short", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } };
const dt = iso => { try { return new Date(iso).toLocaleString("en-AU", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } };
const d8 = v => v ? String(v).slice(0, 10).split("-").reverse().join("/") : "";

export function summaryHtml(s, opts = {}) {
  const th = h => `<th>${h}</th>`;
  const table = (heads, rows, empty) => rows.length ? `<table><tr>${heads.map(th).join("")}</tr>${rows.join("")}</table>` : `<p class="none">${empty}</p>`;
  const ci = s.checkins.map(c => {
    const p = c.prep || {}, inf = p.infectious === "Yes" || c.status_items?.mccd === "infectious", pace = /yes/i.test(p.pacemaker || "");
    return `<tr><td class="t">${tm(c.checked_in_at)}</td><td><b>${esc(String(c.last_name || "").toUpperCase())}</b>, ${esc(c.first_name)}<div class="s">${esc(c.case_ref)}</div></td><td>${esc(c.funeral_home_name)}</td><td>${esc(c.transferred_from)}<div class="s">${esc([c.transferred_by, c.transfer_person_name].filter(Boolean).join(" · "))}</div></td><td>${esc(c.paperwork || "")}<div class="s">Valuables: ${esc(c.valuables || "NIL")}</div></td><td>${esc(c.checked_in_by || "")}${inf ? '<div class="flag r">☣ Infectious</div>' : ""}${pace ? '<div class="flag">⚠ Pacemaker</div>' : ""}</td></tr>`;
  });
  const nt = s.notes.map(n => {
    const a = n.answers || {}, F = s.from.toISOString(), upd = n.edited_at && n.edited_at >= F && (n.edit_count || 0) > 0;
    const when = upd ? n.edited_at : n.submitted_at;
    const nm = n.deceased_name || [a.firstName, a.lastName].filter(Boolean).join(" ");
    const det = [a.disposition, a.disposalLocation, a.collectionDate && "Collect " + d8(a.collectionDate) + (a.collectionTime ? " " + a.collectionTime : ""), a.funeralDate && "Funeral " + d8(a.funeralDate), a._nsna && "MSS NSNA"].filter(Boolean).join(" · ");
    return `<tr><td class="t">${tm(when)}</td><td><b>${esc(nm)}</b><div class="s">${esc(n.case_ref || "Not in care yet")}</div></td><td>${esc(n.funeral_home_name)}</td><td>${upd ? `<span class="tag o">UPDATED v${(n.edit_count || 0) + 1}</span>` : '<span class="tag">NEW</span>'}<div class="s">${esc(upd ? n.edited_by : n.submitted_by)}</div></td><td>${esc(det)}</td><td>${n.accepted_at ? `<span class="ok">✓ Accepted</span><div class="s">${esc(n.accepted_by || "")}</div>` : '<span class="warn">Not yet accepted</span>'}</td></tr>`;
  });
  const ch = s.changes.map(c => `<tr><td class="t">${tm(c.at)}</td><td><b>${esc(c.name || c.ref)}</b>${c.name ? `<div class="s">${esc(c.ref)}</div>` : ""}</td><td>${esc(c.fh || "")}</td><td>${esc(c.by || "")}</td><td>${c.items.length ? "<ul>" + c.items.slice(0, 12).map(i => `<li>${esc(i)}</li>`).join("") + "</ul>" : '<span class="s">Case updated</span>'}</td></tr>`);
  const ot = s.other.map(l => `<tr><td class="t">${tm(l.created_at)}</td><td>${esc(l.action)}</td><td>${esc(l.detail)}${l.case_ref ? ` <span class="s">${esc(l.case_ref)}</span>` : ""}</td><td>${esc(l.user_name)}</td></tr>`);
  const n2 = s.notes.filter(n => !n.accepted_at).length;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Lumière daily summary</title><style>
@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Inter,Helvetica,Arial,sans-serif;color:#111;font-size:10pt;margin:0;padding:${opts.email ? "16px" : "0"}}
h1{font-size:18pt;margin:0}h2{font-size:12pt;margin:18px 0 6px;padding-bottom:4px;border-bottom:2px solid #111;text-transform:uppercase;letter-spacing:1px}
.sub{color:#555;margin:2px 0 12px}.kpi{display:flex;gap:8px;margin:10px 0}.kpi div{flex:1;border:2px solid #111;border-radius:10px;padding:8px 10px}.kpi b{display:block;font-size:20pt;line-height:1}.kpi span{font-size:8pt;text-transform:uppercase;letter-spacing:1px;color:#555}
table{width:100%;border-collapse:collapse;font-size:9pt}th{text-align:left;background:#111;color:#fff;padding:5px 6px;font-size:8pt;text-transform:uppercase;letter-spacing:.5px}td{border-bottom:1px solid #ddd;padding:5px 6px;vertical-align:top}
td.t{white-space:nowrap;color:#444}.s{color:#666;font-size:8pt}.none{color:#888;font-style:italic}ul{margin:0;padding-left:14px}
.tag{background:#111;color:#fff;border-radius:4px;padding:1px 5px;font-size:7.5pt;font-weight:700}.tag.o{background:#ea580c}.ok{color:#15803d;font-weight:700}.warn{color:#b91c1c;font-weight:700}.flag{font-size:8pt;font-weight:700}.flag.r{color:#b91c1c}
.foot{margin-top:16px;color:#888;font-size:8pt;border-top:1px solid #ddd;padding-top:6px}
@media print{tr{page-break-inside:avoid}}
</style></head><body>
<h1>Lumière daily summary</h1>
<p class="sub">Mortuary Support Services · <b>${dt(s.from)}</b> to <b>${dt(s.to)}</b></p>
<div class="kpi"><div><b>${s.checkins.length}</b><span>Check-ins</span></div><div><b>${s.notes.length}</b><span>2nd Notes${n2 ? ` · ${n2} not accepted` : ""}</span></div><div><b>${s.changes.length}</b><span>Changes</span></div></div>
<h2>Check-ins (${s.checkins.length})</h2>${table(["Time", "Deceased", "Funeral director", "From / transfer", "Paperwork", "Checked in by"], ci, "No check-ins.")}
<h2>2nd Notes (${s.notes.length})</h2>${table(["Time", "Deceased", "Funeral director", "New / updated", "Details", "Status"], nt, "No 2nd Notes.")}
<h2>Changes to cases (${s.changes.length})</h2>${table(["Time", "Deceased", "Funeral director", "By", "What changed"], ch, "No changes.")}
${s.other.length ? `<h2>Other activity (${s.other.length})</h2>${table(["Time", "Action", "Detail", "By"], ot, "")}` : ""}
<p class="foot">Lumière · https://lumiere.mortuarysupport.com.au · generated ${dt(new Date())}</p>
${opts.print ? "<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script>" : ""}
</body></html>`;
}
