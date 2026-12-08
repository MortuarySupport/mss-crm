// Vercel serverless function: reads a scanned MCCD / Coroner's BO / Life Extinct / VOD
// with Claude and returns the deceased's details for the check-in form.
// Needs the environment variable ANTHROPIC_API_KEY (Vercel > Project > Settings > Environment Variables).
// Optional: ANTHROPIC_MODEL (defaults to claude-sonnet-5-5).

const READABLE = ["MCCD", "Coroners BO", "LE", "VOD"];
const DOC_NAMES = {
  "MCCD": "NSW Medical Certificate of Cause of Death (MCCD)",
  "Coroners BO": "NSW Coroner's order for burial / cremation (Coroner's BO)",
  "LE": "Life Extinct form",
  "VOD": "Verification of Death form",
};

const PROMPT = (label) => `This is a scanned document from New South Wales, Australia, received by a mortuary.
Staff said it is a ${DOC_NAMES[label]}. First check what it really is, then read the details of the DECEASED person (not the doctor, informant or next of kin).

Reply with ONLY a JSON object, no other text, with exactly these keys:
{"docType":"","firstName":"","lastName":"","dob":"","dod":"","sex":"","placeOfDeath":"","placeType":"","coronerOffice":"","usualAddress":""}

Rules:
- docType: what the document actually is, one of:
  "MCCD" = Medical Certificate of Cause of Death (a doctor certifies the cause of death). The NSW form (code SMR010509, 4 pages) may be photographed one page at a time: a page headed "PART ONE – ELIGIBILITY AND SCREENING", "PART TWO – DETAILS OF DECEASED" or "PART THREE – CAUSE OF DEATH" is still an MCCD,
  "Coroners BO" = a Coroner's order or certificate allowing burial or cremation,
  "LE" = Life Extinct form (paramedic, police, doctor or nurse confirms life is extinct), including a nursing home's "Verification of Life Extinct" form,
  "VOD" = Verification of Death form (a nurse or doctor verifies the death),
  "CRA" = Cremation Risk Advice (a doctor's form about cremation risks such as pacemakers or implants),
  "Other" = anything else. Use "" only if you cannot tell.
- Most of these forms are handwritten. Fill in any value you can read with reasonable confidence, even if the handwriting is untidy. Leave it as "" only if it is missing or you genuinely cannot make it out. Never invent a value.
- On a Life Extinct (LE) form the deceased may be labelled "Patient", "Deceased" or "Name"; the date of death is the date life was pronounced extinct; the place is where life was pronounced extinct.
- firstName: given name(s) only. lastName: family name only. Use normal capitalisation (e.g. "Mary Anne", "O'Brien").
- dob and dod: format YYYY-MM-DD. Dates on these forms are written day/month/year, often one digit per box (e.g. "3 0 / 1 0 / 2 0 2 6").
- On the MCCD the deceased's details are in "PART TWO – DETAILS OF DECEASED": 12. Family name, 13. Given name(s), 14. Date of death, 15. Date of birth, 17. Sex (the ticked or crossed box), 19. Place of death. They are hand-printed in BLOCK LETTERS, one letter per box: join the letters into words. Ignore the dates in Part One (date last seen alive, date the body was examined).
- sex: "Male", "Female" or "".
- The deceased may be labelled "Deceased", "Patient", "Resident", "Consumer", "Client" or just "Name" (a nursing home form often has "Facility Details" first, then the person's details; never use the facility, nurse or doctor as the deceased).
- dod: the date of death, or on a Life Extinct / Verification form the date life was declared extinct ("Date of Assessment", "Date of verification", "Date").
- placeOfDeath: the name of the hospital, nursing home or facility, including the provider name when shown (e.g. "Opal Marsden Park"), or the suburb if it was a private home.
- placeType: aged-care providers (e.g. Opal, Bupa, Uniting, Anglicare, BaptistCare, Arcare, Regis, Estia) and any "Facility" that is not a hospital = "Nursing Home".
- placeType: one of "Hospital", "Nursing Home", "Home", "Other", or "".
- usualAddress: ONLY on an MCCD: the deceased's usual residential address (MCCD Part Two "Usual residential address"). Full address on one line, e.g. "12 Smith Street, Parramatta NSW 2150". Never a hospital, nursing home ward, doctor, informant or next-of-kin address unless it is shown as the deceased's usual residence. "" if not shown or on any other document.
- coronerOffice: only for a Coroner's document, which Coroner's court or office issued it: "Sydney" (including Lidcombe), "Newcastle", "Wollongong", "Canberra", or "".`;

// mode "namebox": where the deceased's name is on the page, so Lumière can show that part of the scan
const NAMEBOX_PROMPT = (label) => `This is a scanned ${DOC_NAMES[label]} from New South Wales, Australia (one image per page). Each image has a red RULER down its left edge: the numbers are the percentage of the page height from the top (0 = top edge, 100 = bottom edge), with a faint red line every 2.5%.

Find the section with the DECEASED person's details (not the doctor, informant, next of kin or facility): their family name, given name(s), date of death and date of birth.
On the NSW MCCD this is "PART TWO – DETAILS OF DECEASED": from that dark heading bar down to the row with 15. Date of birth / 16. Age / 17. Sex (fields 12 to 17). Other MCCD versions and Coroner's orders look different: find the same details wherever they are.

Using the ruler, read:
- top: the ruler value just ABOVE the section heading (or above the family name label if there is no heading)
- bottom: the ruler value just BELOW the date of birth row (include the date of birth boxes completely)

Reply with ONLY a JSON object, no other text:
{"namePage":1,"top":0,"bottom":0,"familyName":"","givenNames":""}
- namePage: which image (1 = first) has these details.
- top / bottom: numbers read from the red ruler (0 to 100). Look carefully at which ruler lines the heading and the date of birth row sit between.
- familyName / givenNames: exactly as written, letter by letter, in capitals.`;

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({ error: "not_configured" });

  // Only accept requests from this site
  const origin = req.headers.origin || "";
  const host = req.headers.host || "";
  if (origin && !origin.endsWith("//" + host)) return res.status(403).json({ error: "forbidden" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const { label, images, pdf, pdfUrl, mode } = body || {};
  const nameMode = mode === "namebox";
  if (!READABLE.includes(label)) return res.status(400).json({ error: "This document type is not read" });
  // Large PDFs arrive as a link to a temporary copy in our own storage
  const isUrl = typeof pdfUrl === "string" && pdfUrl.startsWith("https://qhazwfbhbelpcfwczjdb.supabase.co/storage/v1/object/public/Case-documents/" + (nameMode ? "" : "tmp-read/")) && pdfUrl.length < 400 && !pdfUrl.includes("..");
  const isPdf = !isUrl && typeof pdf === "string" && pdf.length > 0;
  if (isUrl) {}
  else if (isPdf) { if (pdf.length > 4300000) return res.status(400).json({ error: "PDF too large" }); }
  else {
    if (!Array.isArray(images) || !images.length || images.length > 3) return res.status(400).json({ error: "1 to 3 pages only" });
    if (images.some(i => typeof i !== "string" || i.length > 1500000)) return res.status(400).json({ error: "Page too large" });
  }

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 400,
        messages: [{
          role: "user",
          content: [
            ...(isUrl
              ? [{ type: "document", source: { type: "url", url: pdfUrl } }]
              : isPdf
              ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } }]
              : images.map(data => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } }))),
            { type: "text", text: nameMode ? NAMEBOX_PROMPT(label) : PROMPT(label) },
          ],
        }],
      }),
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: j?.error?.message || "Claude API error" });
    const text = (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return res.status(200).json({ fields: {} });
    let f = {};
    try { f = JSON.parse(m[0]); } catch (e) { f = {}; }
    const s = v => (typeof v === "string" ? v.trim().slice(0, 120) : "");
    if (nameMode) {
      const top = Number(f.top), bottom = Number(f.bottom), ok = top >= 0 && bottom <= 100 && bottom - top >= 3;
      return res.status(200).json({ top: ok ? top / 100 : null, bottom: ok ? bottom / 100 : null, namePage: Number.isInteger(f.namePage) && f.namePage > 0 ? f.namePage : 1, familyName: s(f.familyName), givenNames: s(f.givenNames) });
    }
    const date = v => (/^\d{4}-\d{2}-\d{2}$/.test(s(v)) ? s(v) : "");
    const types = ["MCCD", "Coroners BO", "LE", "VOD", "CRA", "Other"];
    return res.status(200).json({
      docType: types.includes(s(f.docType)) ? s(f.docType) : "",
      fields: {
        firstName: s(f.firstName), lastName: s(f.lastName),
        dob: date(f.dob), dod: date(f.dod),
        sex: ["Male", "Female"].includes(s(f.sex)) ? s(f.sex) : "",
        placeOfDeath: s(f.placeOfDeath),
        placeType: ["Hospital", "Nursing Home", "Home", "Other"].includes(s(f.placeType)) ? s(f.placeType) : "",
        coronerOffice: ["Sydney", "Newcastle", "Wollongong", "Canberra"].includes(s(f.coronerOffice)) ? s(f.coronerOffice) : "",
        usualAddress: (s(f.docType) || label) === "MCCD" ? (typeof f.usualAddress === "string" ? f.usualAddress.trim().slice(0, 200) : "") : "",
      },
    });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
}
