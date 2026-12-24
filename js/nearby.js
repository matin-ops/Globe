// Ausflüge rund um eine Stadt ohne Flug: Entfernung, Gruppen, Links (ohne Oberfläche)
export const DAY_KM = 70, WEEKEND_KM = 250; // Luftlinie. Unterwegs ist es meist ein Drittel weiter.

const rad = Math.PI / 180;
export function distance([lon1, lat1], [lon2, lat2]) {
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Tagesausflüge und Wochenenden, das Nächste zuerst
export function nearbyTrips(rows, from) {
  const places = (rows ?? []).map(([title, lon, lat, text]) => ({ title, name: title.replace(/ \([^)]*\)$/, ''), ll: [lon, lat], text, km: Math.round(distance(from, [lon, lat])) })).sort((a, b) => a.km - b.km);
  return { day: places.filter((p) => p.km <= DAY_KM), weekend: places.filter((p) => p.km > DAY_KM && p.km <= WEEKEND_KM) };
}

// Format laut https://developers.google.com/maps/documentation/urls. Koordinaten, weil viele Ortsnamen mehrfach vorkommen.
export const routeUrl = (from, to) => `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', origin: `${from[1]},${from[0]}`, destination: `${to[1]},${to[0]}`, travelmode: 'transit' })}`;
export const guideUrl = (title) => `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

let loading;
// Wird erst mit dem ersten Stadtprofil geladen. Nach einem Fehler ist ein neuer Versuch möglich.
export const loadNearby = () => (loading ??= fetch('data/nearby.json').then((res) => { if (!res.ok) throw new Error(`nearby: ${res.status}`); return res.json(); }).catch((err) => { loading = null; throw err; }));
