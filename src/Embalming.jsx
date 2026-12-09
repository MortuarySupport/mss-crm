// Embalming & Bioseal certificates (Repatriations and Vaults) · Admin and MSS staff only.
// Stephen fills in and signs the embalming documents; the funeral director and arranger (witness) sign the Bioseal
// certificates. Every finished PDF is saved on the deceased's case, so the FD can download it from the case Documents.
// Form answers are kept on the case (prep.embalmDocs) so the form can be reopened, finished or signed later.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { makeEmbalmDocs, DOCS, GROUP_DOCS, CHEMICALS, ARTERIES, VEINS, DRAINAGE, EMBALMER, longDate } from "./embalmDocs.js";

const todaySyd = () => new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
const lbl = "text-[11px] font-black tracking-widest text-gray-500 uppercase";
const inp = "w-full mt-1 px-3 py-2.5 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-gray-900 bg-white text-base";
const card = "bg-white border-2 border-gray-200 rounded-2xl p-4 mb-4";
const EMB_DOCS = ["certNSW", "report", "certVault"], BIO_DOCS = ["bioRepat", "bioVault"];

// What each document still needs before it counts as complete
const NEEDS = {
  certNSW: d => [!d.embalmDate && "date of embalming", !d.name && "name", !d.age && "age", !d.placeOfDeath && "place of death", !d.causeOfDeath && "cause of death",
    !d.autopsy && "autopsy yes/no", !d.pmInterval && "post-mortem interval", !d.condition && "condition of the body", !d.arterialProceed && "arterial yes/no",
    d.arterialProceed === "NO" && !d.nonArterial && "preservation process used", !d.membershipNo && "membership number", !d.sigEmb && "embalmer's signature"],
  report: d => [!d.embalmDate && "date of embalming", !d.name && "name", !d.sex && "sex", !d.age && "age", !d.placeOfDeath && "place of death",
    !d.causeOfDeath && "cause of death", !d.autopsy && "autopsy yes/no", !d.membershipNo && "membership number", !d.sigEmb && "embalmer's signature"],
  certVault: d => [!d.name && "name", !d.embalmDate && "date of embalming", !d.sigEmb && "embalmer's signature"],
  bioRepat: d => bioNeeds(d), bioVault: d => bioNeeds(d),
};
const bioNeeds = d => [!d.fdName && "funeral director's name", !d.fhName && "funeral home", !d.name && "name", !d.arrangerName && "arranger's name",
  !d.bioDate && "date", !d.sigFd && "funeral director's signature", !d.sigArr && "arranger's signature"];
export const docMissing = (k, d) => (NEEDS[k]?.(d) || []).filter(Boolean);

function blankFor(c) {
  const disp = String(c.prep?.disposition || "");
  return {
    docs: /repat/i.test(disp) ? [...GROUP_DOCS.repat] : [],
    caseRef: c.caseRef || "", name: `${c.firstName || ""} ${c.lastName || ""}`.trim(), age: c.ageAtDeath != null ? String(c.ageAtDeath) : "", sex: c.sex || "",
    placeOfDeath: c.transferredFrom && !/^home$/i.test(c.transferredFrom) ? c.transferredFrom : "", causeOfDeath: "",
    embalmDate: todaySyd(), embalmer: EMBALMER.short, embalmerSign: EMBALMER.signName, embalmerFull: EMBALMER.full, qualification: EMBALMER.qualification,
    institute: EMBALMER.institute, membershipNo: EMBALMER.membershipNo,
    autopsy: "", pmInterval: "", condition: "", arterialProceed: "", nonArterial: "",
    chem: {}, arteries: {}, arteriesOther: "", totalArterial: "", index: "", injector: "", veins: {}, veinsOther: "", drainage: [], drainageOther: "",
    hypoLitres: "", hypoText: "", complications: "", renal: "", jaundice: "", obesity: "", oedema: "", weight: "",
    fdName: "", fhName: c.funeralHomeName || "", arrangerName: "", bioDate: todaySyd(),
    sigEmb: null, sigFd: null, sigArr: null,
  };
}

function SigPad({ label, value, onChange }) {
  const ref = useRef(null), drawing = useRef(false), has = useRef(!!value);
  useEffect(() => { const c = ref.current; if (!c) return; const r = window.devicePixelRatio || 1; c.width = c.offsetWidth * r; c.height = c.offsetHeight * r;
    const x = c.getContext("2d"); x.scale(r, r); x.lineWidth = 2.4; x.lineCap = "round"; x.lineJoin = "round"; x.strokeStyle = "#111";
    if (value) { const img = new Image(); img.onload = () => x.drawImage(img, 0, 0, c.offsetWidth, c.offsetHeight); img.src = value; } }, []);
  const pos = e => { const b = ref.current.getBoundingClientRect(), t = e.touches?.[0] || e; return [t.clientX - b.left, t.clientY - b.top]; };
  const start = e => { e.preventDefault(); drawing.current = true; const x = ref.current.getContext("2d"); const [a, b] = pos(e); x.beginPath(); x.moveTo(a, b); };
  const move = e => { if (!drawing.current) return; e.preventDefault(); const x = ref.current.getContext("2d"); const [a, b] = pos(e); x.lineTo(a, b); x.stroke(); has.current = true; };
  const end = () => { if (!drawing.current) return; drawing.current = false; if (has.current) onChange(ref.current.toDataURL("image/png")); };
  const clear = () => { const c = ref.current; c.getContext("2d").clearRect(0, 0, c.width, c.height); has.current = false; onChange(null); };
  return <div>
    <div className="flex items-center justify-between mb-1"><span className={lbl}>{label}</span>
      <button type="button" onClick={clear} className="text-xs font-black uppercase text-gray-500 underline">Clear</button></div>
    <canvas ref={ref} onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end} onTouchStart={start} onTouchMove={move} onTouchEnd={end}
      className={"w-full h-28 rounded-xl border-2 bg-white touch-none " + (value ? "border-green-500" : "border-dashed border-gray-300")} />
    <p className="text-xs text-gray-400 mt-1">{value ? "✓ Signed" : "Sign with finger or mouse"}</p>
  </div>;
}

const Txt = ({ label, v, on, type = "text", ph, area, suffix }) => <label className="block"><span className={lbl}>{label}</span>
  {area ? <textarea rows={2} className={inp} value={v || ""} placeholder={ph} onChange={e => on(e.target.value)} />
    : <div className="flex items-center gap-2"><input type={type} className={inp} value={v || ""} placeholder={ph} inputMode={type === "number" ? "decimal" : undefined} onChange={e => on(e.target.value)} />{suffix && <span className="text-sm font-bold text-gray-500 mt-1">{suffix}</span>}</div>}</label>;
const Pick = ({ label, v, on, opts }) => <div><span className={lbl}>{label}</span><div className="flex flex-wrap gap-2 mt-1">{opts.map(o => { const [val, l] = Array.isArray(o) ? o : [o, o];
  return <button type="button" key={val} onClick={() => on(v === val ? "" : val)} className={"px-4 py-2 rounded-xl border-2 text-sm font-black " + (v === val ? "bg-gray-900 border-gray-900 text-white" : "bg-white border-gray-200 text-gray-700")}>{l}</button>; })}</div></div>;
const RL = ({ label, v = {}, on }) => <div className="flex items-center justify-between gap-2 border-2 border-gray-100 rounded-xl px-3 py-2">
  <span className="text-sm font-bold text-gray-800">{label}</span>
  <div className="flex gap-1">{["R", "L"].map(s => <button type="button" key={s} onClick={() => on({ ...v, [s]: !v[s] })} className={"w-10 h-9 rounded-lg border-2 text-sm font-black " + (v[s] ? "bg-gray-900 border-gray-900 text-white" : "bg-white border-gray-200 text-gray-500")}>{s}</button>)}</div></div>;

export default function EmbalmingView({ user, cases, onUpdateCase, onBack, api }) {
  const [sel, setSel] = useState(null), [q, setQ] = useState(""), [tab, setTab] = useState("care");
  const recent = c => { const t = c.checkout?.checkedOutAt; return !t || (Date.now() - new Date(t).getTime()) < 30 * 864e5; };
  const live = (cases || []).filter(c => c.status !== "deleted" && c.status !== "part");
  const st = c => { const e = c.prep?.embalmDocs; if (!e?.docs?.length) return "none"; const f = e.files || {}; return e.docs.every(k => f[k]?.complete) ? "done" : "started"; };
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = live.filter(c => tab === "care" ? !c.checkedOut && recent(c) : tab === "started" ? st(c) === "started" : st(c) === "done");
    if (s) l = live.filter(c => `${c.firstName} ${c.lastName} ${c.caseRef} ${c.funeralHomeName}`.toLowerCase().includes(s));
    return l.slice(0, 120);
  }, [cases, q, tab]);
  if (sel) { const c = live.find(x => x.id === sel); if (c) return <EmbalmForm c={c} user={user} api={api} onUpdateCase={onUpdateCase} onBack={() => setSel(null)} />; }
  const n = k => live.filter(c => k === "care" ? !c.checkedOut && recent(c) : st(c) === k).length;
  const badge = { none: null, started: ["⏳ In progress", "bg-amber-100 text-amber-800"], done: ["✓ Complete", "bg-green-100 text-green-800"] };
  return <div className="max-w-3xl mx-auto px-4 py-4">
    <button onClick={onBack} className="w-full mb-4 py-2 rounded-xl border-2 border-gray-300 font-black uppercase text-sm">← Back to home</button>
    <h2 className="text-xl font-black text-gray-900 mb-1">⚱️ Embalming &amp; Bioseal Certificates</h2>
    <p className="text-sm text-gray-500 mb-4">Repatriations and Vaults. Pick the case, tick the documents needed, fill in and sign. The PDFs save to the case for the funeral director to download.</p>
    <input className={inp + " mb-3"} placeholder="Search name, MSL number or funeral director" value={q} onChange={e => setQ(e.target.value)} />
    {!q && <div className="flex flex-wrap gap-2 mb-4">{[["care", "In care"], ["started", "In progress"], ["done", "Complete"]].map(([k, l]) =>
      <button key={k} type="button" onClick={() => setTab(k)} className={"px-4 py-2.5 rounded-xl border-2 text-sm font-black " + (tab === k ? "bg-gray-900 border-gray-900 text-white" : "bg-white border-gray-200 text-gray-700")}>{l} · {n(k)}</button>)}</div>}
    {list.length === 0 && <p className="text-center text-sm text-gray-400 py-10">Nothing here.</p>}
    <div className="space-y-2">{list.map(c => { const b = badge[st(c)], e = c.prep?.embalmDocs;
      return <button key={c.id} type="button" onClick={() => setSel(c.id)} className="w-full text-left bg-white border-2 border-gray-200 hover:border-gray-900 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div><div className="font-black">{(c.lastName || "").toUpperCase()}, {c.firstName}</div>
          <div className="text-xs text-gray-400">{c.caseRef} · {c.funeralHomeName}{c.prep?.disposition ? ` · ${c.prep.disposition}` : ""}{c.checkedOut ? " · checked out" : ""}{e?.docs?.length ? ` · ${e.docs.length} doc${e.docs.length > 1 ? "s" : ""}` : ""}</div></div>
        {b && <span className={"text-xs font-black px-2 py-1 rounded-lg " + b[1]}>{b[0]}</span>}</button>; })}</div>
  </div>;
}

function EmbalmForm({ c, user, api, onUpdateCase, onBack }) {
  const { sb, logActivity, SUPABASE_URL, SUPABASE_KEY, STORAGE_BUCKET } = api;
  const saved = c.prep?.embalmDocs;
  const [d, setD] = useState(() => ({ ...blankFor(c), ...(saved?.data || {}), docs: saved?.docs || blankFor(c).docs }));
  const [files, setFiles] = useState(saved?.files || {});
  const [busy, setBusy] = useState(""), [preview, setPreview] = useState(null), [dirty, setDirty] = useState(false);
  const set = (k, v) => { setD(p => ({ ...p, [k]: v })); setDirty(true); setPreview(null); };
  const setIn = (grp, key, v) => set(grp, { ...(d[grp] || {}), [key]: v });
  const has = k => d.docs.includes(k), any = ks => ks.some(has);
  const toggleDoc = k => set("docs", has(k) ? d.docs.filter(x => x !== k) : [...d.docs, k]);
  const pub = p => `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${String(p).split("/").map(encodeURIComponent).join("/")}`;
  const H = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };

  async function persist(newFiles) {
    // re-read prep so we never overwrite someone else's change to the case
    const cur = (await sb(`cases?select=prep&id=eq.${c.id}`))?.[0]?.prep || c.prep || {};
    const embalmDocs = { docs: d.docs, data: d, files: newFiles ?? files, updatedAt: new Date().toISOString(), updatedBy: user?.name || "" };
    const prep = { ...cur, embalmDocs };
    await sb(`cases?id=eq.${c.id}`, { method: "PATCH", body: JSON.stringify({ prep }) });
    onUpdateCase && onUpdateCase(c.id, { prep });
  }
  async function saveDraft() { setBusy("save"); try { await persist(); setDirty(false); } catch (e) { alert("Couldn't save: " + (e.message || e)); } setBusy(""); }

  async function showPreview(k) {
    setBusy("prev"); try { const r = await makeEmbalmDocs(d, [k]); setPreview({ k, url: URL.createObjectURL(new Blob([r[k]], { type: "application/pdf" })) }); }
    catch (e) { alert("Couldn't make the preview: " + (e.message || e)); } setBusy("");
  }

  async function createPdfs() {
    if (!d.docs.length) return alert("Tick at least one document.");
    const gaps = d.docs.map(k => [k, docMissing(k, d)]).filter(([, m]) => m.length);
    if (gaps.length && !window.confirm("These aren't complete yet:\n\n" + gaps.map(([k, m]) => `• ${DOCS[k].label}: ${m.join(", ")}`).join("\n") +
      "\n\nCreate the PDFs anyway? Blank spaces can be finished later (open the case here again) or filled by hand.")) return;
    setBusy("pdf");
    try {
      const r = await makeEmbalmDocs(d, d.docs), ts = Date.now(), nf = { ...files };
      const ln = String(c.lastName || "Case").replace(/[^a-zA-Z0-9]/g, "_");
      for (const k of d.docs) {
        const path = `${c.id}/${ts}_${DOCS[k].file}_${c.caseRef || ""}_${ln}.pdf`;
        const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${path}`, { method: "POST", headers: { ...H, "Content-Type": "application/pdf", "x-upsert": "true" }, body: new Blob([r[k]], { type: "application/pdf" }) });
        if (!up.ok) throw new Error(`Upload failed for ${DOCS[k].label}. Check the internet connection and try again.`);
        fetch(`${SUPABASE_URL}/rest/v1/case_documents`, { method: "POST", headers: { ...H, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ case_id: c.id, name: path.split("/").pop(), path, size: r[k].length, uploaded_at: new Date().toISOString() }) }).catch(() => {});
        // replace the older version of this document on the case
        if (files[k]?.path && files[k].path !== path) fetch(`${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${files[k].path}`, { method: "DELETE", headers: H }).catch(() => {});
        nf[k] = { path, at: new Date().toISOString(), by: user?.name || "", complete: !docMissing(k, d).length };
      }
      await persist(nf); setFiles(nf); setDirty(false);
      const done = d.docs.filter(k => nf[k].complete).length;
      logActivity(user, "⚱️ EMBALMING DOCS", `${d.docs.map(k => DOCS[k].label).join(", ")} for ${c.firstName} ${c.lastName} (${done}/${d.docs.length} complete)`, c.caseRef || "", c.id);
      alert(`✓ Saved to the case — ${done} of ${d.docs.length} complete.\nThe funeral director can download ${d.docs.length > 1 ? "them" : "it"} from the case Documents.`);
    } catch (e) { alert(e.message || String(e)); }
    setBusy("");
  }

  const sec = (title, body, show = true) => show && <div className={card}><p className="font-black uppercase text-sm mb-3">{title}</p>{body}</div>;
  const grid = "grid grid-cols-1 sm:grid-cols-2 gap-3";
  const embalm = any(EMB_DOCS), nsw = has("certNSW"), rep = has("report"), bio = any(BIO_DOCS);

  return <div className="max-w-3xl mx-auto px-4 py-4 pb-32">
    <button onClick={() => { if (!dirty || window.confirm("Leave without saving your changes?")) onBack(); }} className="w-full mb-4 py-2 rounded-xl border-2 border-gray-300 font-black uppercase text-sm">← Back to list</button>
    <div className={card}><p className={lbl}>Embalming &amp; Bioseal · {c.caseRef}</p>
      <p className="text-2xl font-black mt-1">{(c.lastName || "").toUpperCase()}, {c.firstName}</p>
      <p className="text-sm text-gray-500">{c.funeralHomeName}{c.dob ? ` · Born ${longDate(c.dob)}` : ""}{c.dod ? ` · Died ${longDate(c.dod)}` : ""}{c.prep?.disposition ? ` · ${c.prep.disposition}` : ""}</p></div>

    {sec("1. Documents needed", <div className="grid sm:grid-cols-2 gap-4">
      {[["repat", "Repatriation"], ["vault", "Vault"]].map(([g, gl]) => <div key={g}>
        <div className="flex items-center justify-between mb-2"><span className={lbl}>{gl}</span>
          <button type="button" onClick={() => set("docs", [...new Set([...d.docs, ...GROUP_DOCS[g]])])} className="text-xs font-black uppercase underline text-gray-500">Tick all</button></div>
        {GROUP_DOCS[g].map(k => { const f = files[k];
          return <label key={k} className={"flex items-start gap-2 p-2.5 mb-2 rounded-xl border-2 cursor-pointer " + (has(k) ? "border-gray-900 bg-gray-50" : "border-gray-200")}>
            <input type="checkbox" checked={has(k)} onChange={() => toggleDoc(k)} className="w-5 h-5 mt-0.5" />
            <span className="text-sm"><b>{DOCS[k].label}</b>{f && <span className="block text-xs text-gray-500">{f.complete ? "✓ Complete" : "⏳ Incomplete"} · saved {new Date(f.at).toLocaleDateString("en-AU")} by {f.by} · <a href={pub(f.path)} target="_blank" rel="noreferrer" className="underline font-bold" onClick={e => e.stopPropagation()}>open</a></span>}</span></label>; })}
      </div>)}</div>)}

    {d.docs.length > 0 && <>
      {sec("2. Deceased", <div className={grid}>
        <Txt label="Name of deceased" v={d.name} on={v => set("name", v)} />
        <div className="grid grid-cols-2 gap-3"><Txt label="Age" v={d.age} on={v => set("age", v)} type="number" suffix="yrs" />{rep && <Pick label="Sex" v={d.sex} on={v => set("sex", v)} opts={["Male", "Female"]} />}</div>
        {(nsw || rep) && <Txt label="Place of death" v={d.placeOfDeath} on={v => set("placeOfDeath", v)} />}
        {(nsw || rep) && <Txt label="Cause of death" v={d.causeOfDeath} on={v => set("causeOfDeath", v)} ph="As on the MCCD" />}
      </div>, embalm || bio)}

      {sec("3. Embalming", <div className="space-y-3"><div className={grid}>
        <Txt label="Date of embalming" v={d.embalmDate} on={v => set("embalmDate", v)} type="date" />
        <Txt label="Embalmer" v={d.embalmer} on={v => set("embalmer", v)} />
        <Txt label="Embalmer full name (printed)" v={d.embalmerFull} on={v => set("embalmerFull", v)} />
        <Txt label="Qualifications" v={d.qualification} on={v => set("qualification", v)} />
        <Pick label="Institute" v={d.institute} on={v => set("institute", v)} opts={[["AIE", "AIE"], ["BIE", "BIE"], ["NZEA", "NZEA"]]} />
        <Txt label="Membership number" v={d.membershipNo} on={v => set("membershipNo", v)} />
      </div>
        {(nsw || rep) && <Pick label="Autopsy conducted by the Coroner?" v={d.autopsy} on={v => set("autopsy", v)} opts={["YES", "NO"]} />}
      </div>, embalm)}

      {sec("4. Pre-embalming analysis", <div className="space-y-3">
        <Txt label="Post-mortem interval before embalming started" v={d.pmInterval} on={v => set("pmInterval", v)} type="number" suffix="hours" />
        <Txt label="Condition of the body" v={d.condition} on={v => set("condition", v)} area />
        <Pick label="Arterial embalming able to proceed?" v={d.arterialProceed} on={v => set("arterialProceed", v)} opts={["YES", "NO"]} />
        {d.arterialProceed === "NO" && <Txt label="Process of body preservation used" v={d.nonArterial} on={v => set("nonArterial", v)} area />}
      </div>, nsw)}

      {sec("5. Chemicals used", <div className="space-y-2">
        <div className="hidden sm:grid grid-cols-12 gap-2 text-[11px] font-black text-gray-400 uppercase"><span className="col-span-4">Chemical</span>{nsw && <span className="col-span-5">Name of product</span>}<span className={nsw ? "col-span-3" : "col-span-8"}>Volume (mls)</span></div>
        {CHEMICALS.map(([k, l]) => <div key={k} className="grid grid-cols-12 gap-2 items-center">
          <span className="col-span-12 sm:col-span-4 text-sm font-bold">{l}</span>
          {nsw && <input className={inp + " mt-0 col-span-8 sm:col-span-5"} placeholder="Product" value={d.chem?.[k]?.p || ""} onChange={e => setIn("chem", k, { ...(d.chem?.[k] || {}), p: e.target.value })} />}
          <input className={inp + " mt-0 " + (nsw ? "col-span-4 sm:col-span-3" : "col-span-12 sm:col-span-8")} placeholder="mls" inputMode="decimal" value={d.chem?.[k]?.v || ""} onChange={e => setIn("chem", k, { ...(d.chem?.[k] || {}), v: e.target.value })} />
        </div>)}</div>, nsw || rep)}

      {sec("6. Arterial injection", <div className="space-y-3">
        <span className={lbl}>Arteries injected</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{ARTERIES.map(([k, l]) => <RL key={k} label={l} v={d.arteries?.[k]} on={v => setIn("arteries", k, v)} />)}</div>
        <Txt label="Other arteries" v={d.arteriesOther} on={v => set("arteriesOther", v)} />
        <div className={grid}><Txt label="Total quantity injected arterially" v={d.totalArterial} on={v => set("totalArterial", v)} type="number" suffix="litres" />
          <Txt label={rep ? "Working solution index" : "Index"} v={d.index} on={v => set("index", v)} type="number" suffix="%" /></div>
        {nsw && <Txt label="Injector used" v={d.injector} on={v => set("injector", v)} />}
      </div>, nsw || rep)}

      {sec("7. Drainage", <div className="space-y-3">
        <span className={lbl}>Veins drained</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{VEINS.map(([k, l]) => <RL key={k} label={l} v={d.veins?.[k]} on={v => setIn("veins", k, v)} />)}</div>
        <Txt label="Other veins" v={d.veinsOther} on={v => set("veinsOther", v)} />
        <div><span className={lbl}>Quantity / quality of drainage</span><div className="flex flex-wrap gap-2 mt-1">{DRAINAGE.map(t => { const on = (d.drainage || []).includes(t);
          return <button type="button" key={t} onClick={() => set("drainage", on ? d.drainage.filter(x => x !== t) : [...(d.drainage || []), t])} className={"px-4 py-2 rounded-xl border-2 text-sm font-black " + (on ? "bg-gray-900 border-gray-900 text-white" : "bg-white border-gray-200 text-gray-700")}>{t}</button>; })}</div></div>
        <Txt label="Other drainage notes" v={d.drainageOther} on={v => set("drainageOther", v)} />
      </div>, nsw)}

      {sec("8. Embalming report details", <div className="space-y-3">
        <div className={grid}><Txt label="Hypodermic treatment" v={d.hypoLitres} on={v => set("hypoLitres", v)} type="number" suffix="litres" />
          <Txt label="Hypodermic — where / notes" v={d.hypoText} on={v => set("hypoText", v)} /></div>
        <Txt label="Complications affecting embalming" v={d.complications} on={v => set("complications", v)} area />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Txt label="Renal impairment" v={d.renal} on={v => set("renal", v)} /><Txt label="Jaundice" v={d.jaundice} on={v => set("jaundice", v)} />
          <Txt label="Obesity" v={d.obesity} on={v => set("obesity", v)} /><Txt label="Oedema" v={d.oedema} on={v => set("oedema", v)} />
          <Txt label="Approx. weight" v={d.weight} on={v => set("weight", v)} ph="e.g. 70 kg" /></div>
      </div>, rep)}

      {sec("9. Bioseal", <div className={grid}>
        <Txt label="Funeral director's name" v={d.fdName} on={v => set("fdName", v)} />
        <Txt label="Funeral director of (funeral home)" v={d.fhName} on={v => set("fhName", v)} />
        <Txt label="Arranger (witness) name" v={d.arrangerName} on={v => set("arrangerName", v)} />
        <Txt label="Date" v={d.bioDate} on={v => set("bioDate", v)} type="date" />
      </div>, bio)}

      {sec("10. Signatures", <div className="space-y-5">
        {embalm && <SigPad label={`Embalmer — ${d.embalmerFull || EMBALMER.full}`} value={d.sigEmb} onChange={v => set("sigEmb", v)} />}
        {bio && <SigPad label={`Funeral director${d.fdName ? " — " + d.fdName : ""}`} value={d.sigFd} onChange={v => set("sigFd", v)} />}
        {bio && <SigPad label={`Arranger (witness)${d.arrangerName ? " — " + d.arrangerName : ""}`} value={d.sigArr} onChange={v => set("sigArr", v)} />}
        <p className="text-xs text-gray-500">Not everyone here? Save, and anyone can come back to this case to add the missing signatures, then create the PDFs again.</p>
      </div>)}

      {sec("11. Check & save", <div className="space-y-2">
        {d.docs.map(k => { const m = docMissing(k, d);
          return <div key={k} className="flex flex-wrap items-center justify-between gap-2 border-2 border-gray-100 rounded-xl px-3 py-2">
            <div className="text-sm"><b>{DOCS[k].label}</b><div className={"text-xs " + (m.length ? "text-amber-700" : "text-green-700")}>{m.length ? "Still needed: " + m.join(", ") : "✓ Ready"}</div></div>
            <button type="button" disabled={!!busy} onClick={() => showPreview(k)} className="text-xs font-black uppercase px-3 py-1.5 rounded-lg border-2 border-gray-900 disabled:opacity-50">👁 Preview</button></div>; })}
        {preview && <div className="mt-2"><iframe title="Preview" src={preview.url} className="w-full h-[28rem] border border-gray-200 rounded-xl bg-white" />
          <a href={preview.url} target="_blank" rel="noreferrer" className="text-xs font-black uppercase underline text-gray-500">Open {DOCS[preview.k].label}</a></div>}
      </div>)}
    </>}

    <div className="fixed bottom-0 left-0 right-0 bg-white border-t-2 border-gray-200 p-3 z-40"><div className="max-w-3xl mx-auto flex gap-2">
      <button type="button" disabled={!!busy} onClick={saveDraft} className="flex-1 py-3.5 rounded-xl border-2 border-gray-900 font-black uppercase text-sm disabled:opacity-50">{busy === "save" ? "Saving…" : dirty ? "💾 Save draft" : "✓ Saved"}</button>
      <button type="button" disabled={!!busy || !d.docs.length} onClick={createPdfs} className="flex-[2] py-3.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-black uppercase text-sm disabled:opacity-50">{busy === "pdf" ? "Creating…" : "📄 Save & create PDFs"}</button>
    </div></div>
  </div>;
}
