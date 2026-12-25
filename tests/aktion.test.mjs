import test from 'node:test';
import assert from 'node:assert/strict';
import { aktionAktiv, angebot, berlinTag, bisText, fill, nachlass } from '../src/lib/aktion.js';

const aktion = { aktiv: true, gueltigBis: '2026-12-31', prozent: 10, code: 'WEIHNACHTEN' };
const retreats = [{ datum: '23.–29. Januar 2027', ausgebucht: true }, { datum: '13.–19. Februar 2027', ausgebucht: false }];
const zimmer = [{ name: 'Stockbett', preis: 200 }, { name: 'Doppelbett', preis: 350 }];
const rows = (stock, dbl) => [
  { retreat: 'Februar 2027', room: 'Stockbett', free: stock },
  { retreat: 'Februar 2027', room: 'Doppelbett', free: dbl },
];
const args = (extra = {}) => ({ aktion, retreats, zimmer, gebuehr: 1100, availability: rows(3, 0), now: new Date('2026-12-25T10:00:00Z'), ...extra });

test('Aktion läuft bis zum Ende des letzten Tags in Berlin und ist ab 1. Januar vorbei', () => {
  assert.equal(aktionAktiv(aktion, new Date('2026-12-31T22:59:59Z')), true); // 23:59:59 Berlin
  assert.equal(aktionAktiv(aktion, new Date('2026-12-31T23:00:00Z')), false); // 00:00 Berlin
  assert.equal(aktionAktiv(aktion, new Date('2027-01-01T12:00:00Z')), false);
  assert.equal(berlinTag(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
});

test('Aktion ist aus bei aktiv=false oder ohne gültiges Datum', () => {
  assert.equal(aktionAktiv({ ...aktion, aktiv: false }), false);
  assert.equal(aktionAktiv({ ...aktion, gueltigBis: '' }), false);
  assert.equal(aktionAktiv(undefined), false);
});

test('Stockbett: 1300 Euro Gesamtpreis, 130 Euro gespart, 1170 Euro', () => {
  const a = angebot(args());
  assert.equal(a.retreat, '13.–19. Februar 2027');
  assert.equal(a.zimmer, 'Stockbett');
  assert.deepEqual([a.gesamt, a.ersparnis, a.preis], [1300, 130, 1170]);
  assert.deepEqual(a.preise.Doppelbett, { gesamt: 1450, ersparnis: 145, preis: 1305 });
  assert.equal(a.plaetze, 3);
  assert.equal(a.knapp, 'Nur noch 3 Plätze frei');
  assert.equal(a.bis, '31. Dezember');
});

test('Platzzahl wird nur genannt, wenn das Sheet sie für alle freien Zimmer kennt', () => {
  assert.equal(angebot(args({ availability: null })).plaetze, null);
  assert.equal(angebot(args({ availability: null })).knapp, '');
  assert.equal(angebot(args({ availability: rows(12, 0) })).knapp, '');
  assert.equal(angebot(args({ availability: rows(1, 0) })).knapp, 'Nur noch 1 Platz frei');
});

test('Kein Angebot, wenn alles ausgebucht oder die Aktion vorbei ist', () => {
  assert.equal(angebot(args({ availability: rows(0, 0) })), null);
  assert.equal(angebot(args({ retreats: retreats.map((r) => ({ ...r, ausgebucht: true })) })), null);
  assert.equal(angebot(args({ now: new Date('2027-01-01T08:00:00Z') })), null);
  assert.equal(angebot(args({ aktion: { ...aktion, prozent: 0 } })), null);
});

test('Texte: Platzhalter werden ersetzt, Unbekanntes bleibt', () => {
  assert.equal(fill('{prozent} % bis {bis} {x}', { prozent: 10, bis: '31. Dezember' }), '10 % bis 31. Dezember {x}');
  assert.equal(bisText('2026-12-31'), '31. Dezember');
  assert.equal(nachlass(1300, 10), 130);
});

test('Mails: Aktionscode wird dem Team als gültig oder ungültig gemeldet, der Gästin nur bei Treffer bestätigt', async () => {
  const { buildMails } = await import('../src/lib/anfrage.js');
  const { default: live } = await import('../src/content/seite/aktion.json', { with: { type: 'json' } });
  if (!live.aktiv) return;
  const base = { kind: 'booking', name: 'Test', email: 'test@example.com', retreat: 'Februar', room: 'Stockbett', message: '' };
  const day = new Date(`${live.gueltigBis}T10:00:00Z`);
  const ok = buildMails({ ...base, code: live.code.toLowerCase() }, day);
  assert.match(ok.lead.text, /gültig, Rabatt gewähren/);
  assert.match(ok.confirm.text, /Weihnachtsrabatt/);
  const falsch = buildMails({ ...base, code: 'QUATSCH' }, day);
  assert.match(falsch.lead.text, /passt nicht zur laufenden Aktion/);
  assert.doesNotMatch(falsch.confirm.text, /Weihnachtsrabatt/);
  const spaet = buildMails({ ...base, code: live.code }, new Date(`${live.gueltigBis}T23:30:00Z`));
  assert.match(spaet.lead.text, /passt nicht zur laufenden Aktion/);
  assert.doesNotMatch(buildMails({ ...base }, day).lead.text, /Aktionscode/);
});
