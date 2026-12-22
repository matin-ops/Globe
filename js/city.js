// Städte: Klima, Bewertung für den Zielfinder und Suche. Reine Rechenlogik ohne Oberfläche.
import { speedClass } from './data.js';

export const isCity = (id) => !!id && !/^\d+$/.test(id);
export const SCENE = { 1: 'Small', 2: 'Good', 3: 'Large' };
export const euro = (n) => `€${n.toLocaleString('en-GB')}`;

// Wie angenehm ist ein Monat? 1 = sehr, 0 = gar nicht. Tageshöchstwerte von 21 bis 31 °C und bis 60 mm Regen
// zählen voll. Bei 12 und 40 °C ist Schluss, viel Regen zieht bis zu drei Viertel ab, Rauchsaison noch einmal 60 %.
export function comfort(city, month) {
  const t = city.hi[month], mm = city.rain[month];
  const warm = t < 21 ? (t - 12) / 9 : t > 31 ? (40 - t) / 9 : 1;
  const dry = mm <= 60 ? 1 : Math.max(0.25, 1 - ((mm - 60) * 0.75) / 240);
  const smoke = city.hazards?.some((h) => h.m.includes(month)) ? 0.4 : 1;
  return Math.max(0, Math.min(1, warm)) * dry * smoke;
}
export const goodMonths = (city) => Array.from({ length: 12 }, (_, m) => m).filter((m) => comfort(city, m) >= 0.6);

const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// Eigene Regeln für Städte. Sicherheit, Interessen und Flug gelten wie bei Ländern, siehe CRITERIA in finder.js.
export const CITY_RATINGS = {
  // 700 € im Monat ergibt volle Punkte, 3.000 € keine
  cost: ({ city }) => {
    const value = Math.max(0, Math.min(1, (3000 - city.cost) / 2300));
    return { value, text: `${value >= 0.7 ? 'low' : value >= 0.4 ? 'moderate' : 'high'} costs (~${euro(city.cost)} a month)`, short: `~${euro(city.cost)}` };
  },
  weather: ({ city, period }) => {
    const value = average(period.months.map((m) => comfort(city, m)));
    const high = Math.round(average(period.months.map((m) => city.hi[m]))), rain = Math.round(average(period.months.map((m) => city.rain[m])));
    const word = value >= 0.8 ? 'great weather' : value >= 0.6 ? 'good weather' : value >= 0.4 ? 'mixed weather' : 'poor weather';
    return { value, text: `${word} (${high} °C)`, short: `${high} °C, ${rain} mm` };
  },
  internet: ({ city }) => ({
    value: Math.max(0, Math.min(1, Math.log(city.fixed / 10) / Math.log(25))),
    text: `${speedClass(city.fixed).word.toLowerCase()} internet`, short: `${city.fixed} Mbps`,
  }),
  scene: ({ city }) => ({ value: [0, 0.3, 0.7, 1][city.scene], text: `a ${SCENE[city.scene].toLowerCase()} nomad scene`, short: SCENE[city.scene] }),
};
