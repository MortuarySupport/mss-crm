// Vercel serverless function: emails a saved Staff Brief to the staff on it, through Resend.
// Recipients are NOT taken from the request: they're read from the saved brief (staff with an
// email address), and the request must carry the brief's own token. Each person gets their own
// confirm link so the page already knows who they are.
import { wrapHtml } from "./_emailHtml.js";

const SUPABASE_URL = "https://qhazwfbhbelpcfwczjdb.supabase.co";
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFoYXp3ZmJoYmVscGNmd2N6amRiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4ODQ1MTEsImV4cCI6MjA5NjQ2MDUxMX0.2xg7Kj56r7n_x2nZxbttqZU6Rly6ZSSnpuequpyihBo";
const H = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return res.status(501).json({ error: "Email not set up" });
  const { caseId, token, html, subject, only } = req.body || {};
  if (!/^[\w-]{1,80}$/.test(String(caseId || "")) || typeof html !== "string" || html.length > 80000 || typeof subject !== "string" || subject.length > 200)
    return res.status(400).json({ error: "Bad request" });

  const r = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.staff_brief_${caseId}&select=value`, { headers: H });
  const rows = r.ok ? await r.json() : [];
  let b = null; try { b = rows?.[0] ? JSON.parse(rows[0].value) : null; } catch (e) {}
  if (!b || !b.token || b.token !== token) return res.status(403).json({ error: "This brief has changed — save it and try again." });

  const staff = (b.staffList || []).filter(x => EMAIL.test(String(x.contact || "").trim()) && (!Array.isArray(only) || only.includes(x.id)));
  if (!staff.length) return res.status(400).json({ error: "No staff with an email address on this brief." });
  if (staff.length > 40) return res.status(400).json({ error: "Too many recipients" });
  const replyTo = EMAIL.test(String(b.replyTo || "")) ? b.replyTo : "info@mortuarysupport.com.au";
  const link = String(b.link || "");

  const batch = staff.map(x => {
    const mine = link ? `${link}&me=${encodeURIComponent(x.id)}` : "";
    const body = (mine ? html.split(link).join(mine) : html).replace(/<p>Hi everyone<\/p>/, `<p>Hi ${String(x.name || "everyone").replace(/[<>&"]/g, "")}</p>`);
    return { from, to: [String(x.contact).trim()], reply_to: replyTo, subject, html: wrapHtml(body, subject).replace("Reply to this email to reach the MSS team.", "Questions? Reply to this email to reach your funeral director.") };
  });
  const s = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(batch) });
  if (!s.ok) return res.status(502).json({ error: "Send failed", detail: (await s.text()).slice(0, 300) });
  return res.status(200).json({ ok: true, sent: staff.map(x => x.id) });
}
