// 7am weekday email to info@: check-ins, 2nd Notes and changes for the 24 hours to 7am (Sydney).
// Run by the Vercel cron at 20:00 and 21:00 UTC (7am in summer / 7am in winter); it only sends
// once per day, only Mon–Fri, and only at/after 7am Sydney time.
import { loadSummary, summaryHtml, summaryWindow, sydneyNow } from "../src/dailySummary.js";

const SUPABASE_URL = "https://qhazwfbhbelpcfwczjdb.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFoYXp3ZmJoYmVscGNmd2N6amRiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4ODQ1MTEsImV4cCI6MjA5NjQ2MDUxMX0.2xg7Kj56r7n_x2nZxbttqZU6Rly6ZSSnpuequpyihBo";
const H = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" };
const TO = "info@mortuarysupport.com.au";

export default async function handler(req, res) {
  const ua = String(req.headers["user-agent"] || ""), auth = String(req.headers.authorization || "");
  const isCron = /vercel-cron/i.test(ua) || (process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`);
  if (!isCron) return res.status(401).json({ error: "Cron only" });
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return res.status(200).json({ ok: false, error: "Email not set up" });

  const now = sydneyNow();
  if (["Sat", "Sun"].includes(now.wd)) return res.status(200).json({ ok: true, skipped: "weekend" });
  if (now.h < 7) return res.status(200).json({ ok: true, skipped: "before 7am" });
  const day = `${now.y}-${String(now.m).padStart(2, "0")}-${String(now.d).padStart(2, "0")}`, sentKey = "daily_summary_sent";
  const get = async p => { const r = await fetch(`${SUPABASE_URL}/rest/v1/${p}`, { headers: H }); return r.ok ? r.json() : []; };
  const last = (await get(`app_settings?key=eq.${sentKey}&select=value`))?.[0]?.value;
  if (last === JSON.stringify(day)) return res.status(200).json({ ok: true, skipped: "already sent today" });

  const { from: f, to } = summaryWindow(7);
  const s = await loadSummary(get, f, to);
  const subject = `Lumière daily summary – ${s.checkins.length} check-in${s.checkins.length === 1 ? "" : "s"}, ${s.notes.length} 2nd Note${s.notes.length === 1 ? "" : "s"}, ${s.changes.length} change${s.changes.length === 1 ? "" : "s"}`;
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [TO], subject, html: summaryHtml(s, { email: true }) }) });
  if (!r.ok) return res.status(502).json({ error: "Send failed", detail: (await r.text()).slice(0, 300) });
  await fetch(`${SUPABASE_URL}/rest/v1/app_settings?on_conflict=key`, { method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: sentKey, value: JSON.stringify(day), updated_at: new Date().toISOString() }) });
  return res.status(200).json({ ok: true, sent: TO, checkins: s.checkins.length, notes: s.notes.length, changes: s.changes.length });
}
