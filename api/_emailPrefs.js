// Server side of src/emailPrefs.js: is this email switched on for this funeral home?
export async function fdEmailOn(supabaseUrl, key, fhId, type) {
  try {
    const r = await fetch(`${supabaseUrl}/rest/v1/app_settings?key=eq.fd_email_prefs&select=value`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    const rows = r.ok ? await r.json() : [];
    const p = rows?.[0] ? JSON.parse(rows[0].value) : {};
    return !(p[fhId] && p[fhId][type] === false);
  } catch (e) { return true; }
}
