// Shared by api/send-brief.js and api/brief-check.js: the funeral-home branded email frame and
// the "mail record" (what was sent, when, reminders, last summary) kept in app_settings.
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFoYXp3ZmJoYmVscGNmd2N6amRiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4ODQ1MTEsImV4cCI6MjA5NjQ2MDUxMX0.2xg7Kj56r7n_x2nZxbttqZU6Rly6ZSSnpuequpyihBo";
const SUPABASE_URL = "https://qhazwfbhbelpcfwczjdb.supabase.co";
const H = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" };
export const mailKey = id => `staff_brief_mail_${id}`;
export async function getSetting(k) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.${encodeURIComponent(k)}&select=value`, { headers: H });
  const rows = r.ok ? await r.json() : []; try { return rows?.[0] ? JSON.parse(rows[0].value) : null; } catch (e) { return null; }
}
export async function listSettings(prefix) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=like.${encodeURIComponent(prefix)}*&select=key,value`, { headers: H });
  const rows = r.ok ? await r.json() : []; return rows.map(x => { try { return { key: x.key, value: JSON.parse(x.value) }; } catch (e) { return null; } }).filter(Boolean);
}
export async function putSetting(k, v) {
  await fetch(`${SUPABASE_URL}/rest/v1/app_settings?on_conflict=key`, { method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: k, value: JSON.stringify(v), updated_at: new Date().toISOString() }) });
}
export const loadMail = id => getSetting(mailKey(id));
export const saveMail = (id, m) => putSetting(mailKey(id), m);
// Replace the first confirm block with a note and drop any others (for CC people / the author's copy)
export function stripConfirm(html, note) {
  let first = true;
  const out = html.replace(/<!--CONFIRM-->[\s\S]*?<!--\/CONFIRM-->/g, () => { const n = first ? note : ""; first = false; return n; });
  return first ? html.replace(/<p style="margin:16px 0"><a href="[^"]*"[^>]*>✓ Read &amp; confirm here<\/a><\/p><p>Please tap the button above[\s\S]*?<\/p>/, note) : out;
}
export const escH = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Branded frame for the funeral home (name in type, no MSS logo)
export function brandWrap(body, subject, fh, replyTo) {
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

