// Staff Brief follow-ups. Safe to call any time; it only ever acts on what's saved:
//  1) Reminder: staff emailed 24+ hours ago who haven't accepted or declined get ONE reminder
//     (not after the funeral date).
//  2) Status to the author: once everyone emailed has answered, the reply-to address gets the
//     team's status (and again if anyone changes their answer afterwards).
// Called by the daily Vercel cron, when staff open Lumière (throttled), and when someone answers.
import { brandWrap, escH, getSetting, listSettings, saveMail, mailKey } from "./_briefMail.js";

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;
const DAY = 24 * 60 * 60 * 1000;
const sydToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
const nice = iso => { try { return new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Sydney", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } };

export default async function handler(req, res) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return res.status(200).json({ ok: false, error: "Email not set up" });
  const one = String((req.query && req.query.case) || "");
  if (one && !/^[\w-]{1,80}$/.test(one)) return res.status(400).json({ error: "Bad case" });

  const mails = one ? [{ key: mailKey(one), value: await getSetting(mailKey(one)) }].filter(x => x.value) : await listSettings("staff_brief_mail_");
  const now = Date.now(), today = sydToday(), out = { reminders: 0, summaries: 0 };

  for (const { key: mk, value: m } of mails.slice(0, 200)) {
    const caseId = mk.replace("staff_brief_mail_", "");
    const b = await getSetting(`staff_brief_${caseId}`);
    if (!b || !m.html || !m.sentAt) continue;
    const resp = b.responses || {};
    const sentTo = (b.staffList || []).filter(x => m.sentAt[x.id]);
    const answered = x => resp[x.id]?.confirmedAt || resp[x.id]?.declinedAt;
    const batch = [];
    let changed = false;

    // 1) 24-hour reminders
    const upcoming = !b.date || b.date >= today;
    if (upcoming) sentTo.filter(x => !x.cc && !answered(x) && EMAIL.test(String(x.contact || "").trim()) && !(m.reminded || {})[x.id] && now - Date.parse(m.sentAt[x.id]) >= DAY).forEach(x => {
      const mine = m.link ? `${m.link}&me=${encodeURIComponent(x.id)}` : "";
      const note = `<p style="margin:0 0 14px;padding:10px 14px;background:#fef2f2;border-left:4px solid #dc2626;color:#7f1d1d"><b>Reminder:</b> we haven't had your answer yet. Please read the brief and tap the red button to accept, or let us know you can't make it.</p>`;
      let body = (mine ? m.html.split(m.link).join(mine) : m.html).replace(/<p>Hi everyone<\/p>/, `<p>Hi ${escH(x.name || "there")}</p>${note}`);
      batch.push({ from: m.fromFH, to: [String(x.contact).trim()], reply_to: m.replyTo, subject: "Reminder: " + m.subject, html: brandWrap(body, m.subject, m.fh, m.replyTo) });
      m.reminded = { ...(m.reminded || {}), [x.id]: new Date().toISOString() };
      out.reminders++; changed = true;
    });

    // 2) Everyone has answered → status to the author
    const crew = sentTo.filter(x => !x.cc);
    if (crew.length && crew.every(answered) && EMAIL.test(String(m.replyTo || ""))) {
      const hash = crew.map(x => `${x.id}:${resp[x.id].declinedAt ? "N" : "Y"}`).sort().join(",");
      if (hash !== m.summaryHash) {
        const yes = crew.filter(x => !resp[x.id].declinedAt), no = crew.filter(x => resp[x.id].declinedAt), cc = sentTo.filter(x => x.cc);
        const row = (x, ok) => `<tr><td style="border:1px solid #e5e7eb;padding:7px 10px;width:28px;text-align:center;font-size:16px;color:${ok ? "#15803d" : "#dc2626"}">${ok ? "✓" : "✗"}</td><td style="border:1px solid #e5e7eb;padding:7px 10px"><b>${escH(x.name || x.contact)}</b><br><span style="color:#6b7280;font-size:12px">${ok ? "Accepted" : "Can't make it"} · ${nice(ok ? resp[x.id].confirmedAt : resp[x.id].declinedAt)}${resp[x.id].note ? ` · “${escH(resp[x.id].note)}”` : ""}</span></td></tr>`;
        const head = no.length
          ? `<p style="margin:0 0 14px;padding:12px 14px;background:#fef2f2;border-left:4px solid #dc2626;color:#7f1d1d;font-size:15px"><b>${no.length} can't make it — you need ${no.length} more staff.</b> ${yes.length} of ${crew.length} accepted.</p>`
          : `<p style="margin:0 0 14px;padding:12px 14px;background:#f0fdf4;border-left:4px solid #16a34a;color:#14532d;font-size:15px"><b>All ${crew.length} staff have accepted.</b> You're fully staffed.</p>`;
        const body = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111"><p>Hi ${escH(String(m.who || "").split(" ")[0] || "there")}</p><p>Everyone you sent the Staff Brief to for the late <b>${escH(b.deceased || "")}</b> has now answered.</p>${head}
<table style="border-collapse:collapse;width:100%;margin:8px 0">${no.map(x => row(x, false)).join("")}${yes.map(x => row(x, true)).join("")}</table>
${cc.length ? `<p style="color:#6b7280;font-size:12px">CC (information only): ${cc.map(x => escH(x.name || x.contact)).join(", ")}</p>` : ""}
<p style="color:#6b7280;font-size:12px">Everyone who accepted also agreed to the manual handling notice (lifting and lowering of a coffin). Manage the brief in Lumière → Staff Brief.</p></div>`;
        batch.push({ from: m.fromFH, to: [m.replyTo], reply_to: m.replyTo, subject: `${no.length ? `⚠ ${no.length} can't make it` : "✓ All staff confirmed"} — ${m.subject}`, html: brandWrap(body, m.subject, m.fh, m.replyTo) });
        m.summaryHash = hash; m.summaryAt = new Date().toISOString();
        out.summaries++; changed = true;
      }
    }

    if (batch.length) {
      const s = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(batch) });
      if (!s.ok) continue; // try again next time
    }
    if (changed) await saveMail(caseId, m);
  }
  return res.status(200).json({ ok: true, ...out });
}
