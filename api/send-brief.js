// Vercel serverless function: emails a saved Staff Brief to the staff on it, through Resend.
// Recipients are NOT taken from the request: they're read from the saved brief (staff with an
// email address), and the request must carry the brief's own token. Each person gets their own
// confirm link so the page already knows who they are.
const escH = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Branded frame for the funeral home (name in type, no MSS logo)
function brandWrap(body, subject, fh, replyTo) {
  const F = "font-family:Arial,Helvetica,sans-serif;";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escH(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb">
<tr><td style="padding:26px 28px 20px;border-bottom:3px solid #111111"><div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;letter-spacing:3px;text-transform:uppercase;color:#111111">${escH(fh)}</div><div style="${F}font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#6b7280;margin-top:6px">Staff Brief</div></td></tr>
<tr><td style="padding:22px 28px 8px">${body}</td></tr>
<tr><td style="${F}padding:16px 28px 22px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:11px;color:#9ca3af;line-height:1.5">${escH(fh)} · <a href="mailto:${escH(replyTo)}" style="color:#6b7280">${escH(replyTo)}</a><br>Questions? Reply to this email to reach your funeral director.</td></tr>
</table></td></tr></table></body></html>`;
}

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
  const fh = String(b.fhName || "Funeral Services").slice(0, 80);
  const addr = (String(from).match(/<([^>]+)>/) || [, from])[1];
  const who = String(b.signOff || "").replace(/[<>"@,;]/g, "").trim().slice(0, 40);
  const fromFH = `${(who ? who + " – " : "") + fh.replace(/[<>"@,;]/g, "")} <${addr}>`;

  const batch = staff.map(x => {
    const mine = link ? `${link}&me=${encodeURIComponent(x.id)}` : "";
    const base = x.cc ? html.replace(/<p style="margin:16px 0"><a href="[^"]*"[^>]*>✓ Read &amp; confirm here<\/a><\/p><p>Please tap the button above[\s\S]*?<\/p>/, '<p style="margin:16px 0;padding:10px 14px;background:#eff6ff;border-radius:8px;color:#1e3a8a"><b>For your information only</b> — you\'ve been CC\'d on this brief. No need to confirm or reply.</p>') : html;
    const body = (mine && !x.cc ? base.split(link).join(mine) : base).replace(/<p>Hi everyone<\/p>/, `<p>Hi ${String(x.name || "everyone").replace(/[<>&"]/g, "")}</p>`);
    return { from: fromFH, to: [String(x.contact).trim()], reply_to: replyTo, subject, html: brandWrap(body, subject, fh, replyTo) };
  });
  // Author's copy (to the reply-to address) on a full send, unless they're already on the list
  if (!Array.isArray(only) && !staff.some(x => String(x.contact).trim().toLowerCase() === replyTo.toLowerCase())) {
    const own = html.replace(/<p style="margin:16px 0"><a href="[^"]*"[^>]*>✓ Read &amp; confirm here<\/a><\/p><p>Please tap the button above[\s\S]*?<\/p>/, `<p style="margin:16px 0;padding:10px 14px;background:#f0fdf4;border-radius:8px;color:#14532d"><b>Your copy</b> — sent to ${staff.map(x => String(x.name || x.contact).replace(/[<>&"]/g, "")).join(", ")}. Track who has confirmed in Lumière → Staff Brief.</p>`)
      .replace(/<p>Hi everyone<\/p>/, "<p>Hi " + (who.split(" ")[0] || "there") + "</p>");
    batch.push({ from: fromFH, to: [replyTo], reply_to: replyTo, subject: "Your copy: " + subject, html: brandWrap(own, subject, fh, replyTo) });
  }
  const s = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(batch) });
  if (!s.ok) return res.status(502).json({ error: "Send failed", detail: (await s.text()).slice(0, 300) });
  return res.status(200).json({ ok: true, sent: staff.map(x => x.id) });
}
