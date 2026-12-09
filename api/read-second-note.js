// Vercel serverless function: reads a funeral director's own 2nd Note / funeral instructions
// (PDF or photos, any layout) with Claude and returns answers for the Lumière 2nd Note form.
// The browser sends the form's field list, so each funeral home's own form is filled in.
// Needs ANTHROPIC_API_KEY. Optional: ANTHROPIC_MODEL (defaults to claude-sonnet-5-5).

export const config = { maxDuration: 60 };

const TMP = "https://qhazwfbhbelpcfwczjdb.supabase.co/storage/v1/object/public/Case-documents/tmp-read/";

function fieldLine(f) {
  const opts = Array.isArray(f.options) && f.options.length ? ` | options: ${f.options.map(o => JSON.stringify(o.v + (o.other ? " (other: also give the text)" : ""))).join(", ")}` : "";
  return `- ${f.id} | ${f.label} | ${f.type}${opts}`;
}

const PROMPT = (fields, today) => `You are reading a funeral director's "2nd note" (also called funeral instructions, a funeral sheet or an arrangement summary) for a mortuary in New South Wales, Australia. It may be typed, handwritten, a photo or a PDF, in any layout, and may be several pages. Today is ${today}.

Fill in the mortuary's online 2nd Note form from it. The form's fields (id | label | type | options):
${fields.map(fieldLine).join("\n")}

Reply with ONLY a JSON object, no other text: {"answers":{"<field id>":<value>, ...},"notes":""}

Rules:
- Only include a field when the document clearly gives the answer. Never guess or invent. Leave out anything not in the document.
- text / textarea / place: a string. Use normal capitalisation. Places: the venue name and suburb (e.g. "St Mary's Cathedral, Sydney").
- date: "YYYY-MM-DD". Australian dates are day/month/year.
- time: 24-hour "HH:MM" (e.g. 10:30am = "10:30", 2pm = "14:00").
- choice: exactly one of the listed options, spelt exactly as listed. If the document's answer is not one of them and there is an option marked "(other …)", give that option's name without the "(other …)" text, and put the actual answer in "<field id>Other". If nothing fits, leave it out.
- multi: an array of the listed options that apply, spelt exactly as listed.
- check: true or false.
- Yes/No choices: answer only when the document actually says yes or no. If it is not mentioned, leave it out.
- Deceased first name = given name(s); last name = family name.
- Coffin / casket: model name and colour/finish as written. Clothing, jewellery, hair and make-up instructions go in the matching fields, or the comments/notes field if there is no better one.
- notes: one short sentence about anything important you could not place in a field ("" if none).`;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({ error: "not_configured" });
  const origin = req.headers.origin || "", host = req.headers.host || "";
  if (origin && !origin.endsWith("//" + host)) return res.status(403).json({ error: "forbidden" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const { images, pdf, pdfUrl, fields } = body || {};
  if (!Array.isArray(fields) || !fields.length || fields.length > 250) return res.status(400).json({ error: "fields" });
  const clean = fields.filter(f => f && typeof f.id === "string" && /^[A-Za-z0-9_]{1,40}$/.test(f.id)).map(f => ({
    id: f.id, label: String(f.label || f.id).slice(0, 80), type: String(f.type || "text").slice(0, 12),
    options: Array.isArray(f.options) ? f.options.slice(0, 40).map(o => ({ v: String(o?.v ?? "").slice(0, 60), other: !!o?.other })) : undefined,
  }));
  const isUrl = typeof pdfUrl === "string" && pdfUrl.startsWith(TMP) && pdfUrl.length < 400 && !pdfUrl.includes("..");
  const isPdf = !isUrl && typeof pdf === "string" && pdf.length > 0;
  if (isUrl) {}
  else if (isPdf) { if (pdf.length > 4300000) return res.status(400).json({ error: "PDF too large" }); }
  else {
    if (!Array.isArray(images) || !images.length || images.length > 8) return res.status(400).json({ error: "1 to 8 pages only" });
    if (images.some(i => typeof i !== "string" || i.length > 1500000)) return res.status(400).json({ error: "Page too large" });
    if (images.reduce((n, i) => n + i.length, 0) > 4300000) return res.status(400).json({ error: "Photos too large" });
  }
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 3000,
        messages: [{
          role: "user",
          content: [
            ...(isUrl ? [{ type: "document", source: { type: "url", url: pdfUrl } }]
              : isPdf ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } }]
              : images.map(data => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } }))),
            { type: "text", text: PROMPT(clean, today) },
          ],
        }],
      }),
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: j?.error?.message || "Claude API error" });
    const text = (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    const m = text.match(/\{[\s\S]*\}/);
    let out = {};
    try { out = m ? JSON.parse(m[0]) : {}; } catch (e) { out = {}; }
    const ans = out && typeof out.answers === "object" && out.answers ? out.answers : {};
    const ids = new Set(clean.flatMap(f => [f.id, f.id + "Other"]));
    const answers = {};
    for (const [k, v] of Object.entries(ans)) {
      if (!ids.has(k)) continue;
      if (typeof v === "string") answers[k] = v.trim().slice(0, 1000);
      else if (typeof v === "boolean") answers[k] = v;
      else if (Array.isArray(v)) answers[k] = v.filter(x => typeof x === "string").map(x => x.slice(0, 80)).slice(0, 40);
    }
    return res.status(200).json({ answers, notes: typeof out.notes === "string" ? out.notes.slice(0, 300) : "" });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
}
