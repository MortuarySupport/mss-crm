// Which emails each funeral director gets (Admin › ✉️ EMAIL SETTINGS). Stored in app_settings
// "fd_email_prefs" as { FH13: { ready: false, ... } }. Anything not switched off is ON.
export const FD_EMAIL_TYPES = [
  ["checkin", "Checked into MSS", "When the deceased is checked in"],
  ["noteAccepted", "2nd Note accepted", "MSS accepts the 2nd Note (PDF attached)"],
  ["drref", "Dr Ref received / approved", "The referee completes the Dr Ref"],
  ["pacemaker", "Pacemaker certificate", "Pacemaker removal certificate saved"],
  ["room", "Viewing room booked", "A viewing room booking is confirmed"],
  ["ready", "Ready for departure", "Preparation marked completed"],
  ["departed", "Departed MSS", "The deceased is checked out"],
  ["cremSigned", "Cremation certificate signed", "Leura signs (MSS NSNA)"],
  ["ashes", "Ashes ready for collection", "Ashes checked in (when staff tick Yes)"],
  ["requests", "Request updates", "Status changes on their 💡 Requests"],
];
export const FD_PREFS_KEY = "fd_email_prefs";
let cache = {};
export function setFdEmailPrefs(p) { cache = p && typeof p === "object" ? p : {}; }
export function getFdEmailPrefs() { return cache; }
export function fdEmailOn(fhId, type) { return !(cache[fhId] && cache[fhId][type] === false); }
// get(path) → rows from Supabase REST
export async function loadFdEmailPrefs(get) {
  try { const r = await get(`app_settings?key=eq.${FD_PREFS_KEY}&select=value`); setFdEmailPrefs(r?.[0] ? JSON.parse(r[0].value) : {}); } catch (e) {}
  return cache;
}
