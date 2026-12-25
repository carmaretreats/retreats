// Zeitlich begrenzte Rabatt-Aktion (z. B. Weihnachtsrabatt). Alle Werte stehen im CMS
// (src/content/seite/aktion.json). Das Ende steuert allein das Datum in deutscher Zeit,
// nach "gueltigBis" verschwindet die Aktion ohne neuen Deploy.
import { freeSlots } from './verfuegbarkeit.js';

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

// Kalendertag in Berlin als "2026-12-31", damit der Stichtag nicht von der Serverzone abhängt
export const berlinTag = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const istTag = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s ?? ''));

// "gueltigBis" ist der letzte Tag der Aktion, bis 23:59 Uhr
export const aktionAktiv = (aktion, now = new Date()) =>
  Boolean(aktion?.aktiv) && istTag(aktion.gueltigBis) && berlinTag(now) <= aktion.gueltigBis;

// "2026-12-31" -> "31. Dezember"
export const bisText = (tag) => {
  const [, m, d] = String(tag).split('-').map(Number);
  return `${d}. ${MONATE[m - 1]}`;
};

export const nachlass = (gesamt, prozent) => Math.round((gesamt * prozent) / 100);

// {prozent}, {ersparnis}, {bis}, {code}, {retreat} in CMS-Texten ersetzen, Unbekanntes bleibt stehen
export const fill = (text, vars) => String(text ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/**
 * Das Angebot, das die Seite gerade zeigt, oder null (Aktion aus, abgelaufen oder nichts mehr frei).
 * Gilt für alle Zimmer des nächsten buchbaren Retreats. Die Platzzahl kommt aus dem Zimmer-Sheet
 * und wird nur genannt, wenn das Sheet für jedes freie Zimmer eine Zahl liefert.
 */
export function angebot({ aktion, retreats, zimmer, gebuehr, availability, now = new Date() }) {
  if (!aktionAktiv(aktion, now)) return null;
  const prozent = Number(aktion.prozent);
  if (!(prozent > 0 && prozent < 100)) return null;
  const retreat = retreats.find((r) => !r.ausgebucht);
  if (!retreat) return null;

  const preise = Object.fromEntries(
    zimmer.map((z) => {
      const gesamt = z.preis + gebuehr;
      const ersparnis = nachlass(gesamt, prozent);
      return [z.name, { gesamt, ersparnis, preis: gesamt - ersparnis }];
    }),
  );
  const frei = zimmer.map((z) => ({ z, n: freeSlots(availability, retreat.datum, z.name) })).filter((x) => x.n !== 0);
  if (!frei.length) return null;

  const erstes = frei.reduce((a, b) => (preise[b.z.name].gesamt < preise[a.z.name].gesamt ? b : a));
  const plaetze = frei.some((x) => x.n === null) ? null : frei.reduce((s, x) => s + x.n, 0);
  const zeigt = preise[erstes.z.name];
  const code = String(aktion.code ?? '').trim();
  const bis = bisText(aktion.gueltigBis);
  return {
    tag: aktion.gueltigBis,
    prozent,
    code,
    bis,
    retreat: retreat.datum,
    zimmer: erstes.z.name,
    ...zeigt,
    plaetze,
    preise,
    // nur nennen, wenn es wirklich knapp ist
    knapp: plaetze !== null && plaetze <= 6 ? (plaetze === 1 ? 'Nur noch 1 Platz frei' : `Nur noch ${plaetze} Plätze frei`) : '',
    vars: { prozent, ersparnis: zeigt.ersparnis, bis, code, retreat: retreat.datum },
  };
}
