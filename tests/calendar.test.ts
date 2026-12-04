import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as L from '../src/logic.ts';
import { buildIcs, calendarSignature } from '../src/calendar.ts';
import { STRINGS, money } from '../src/i18n.ts';

const today = new Date(2026, 11, 4, 10, 0, 0);
const card = (o: Partial<L.Card>): L.Card => ({
  id: 'abc', bank: 'PNC', name: 'Spend Wise, Visa', limit: 2250, balance: 30, balanceUpdated: '2026-12-04',
  statementDay: 9, dueDay: 6, lastStatementBalance: 23.5, lastStatementDate: '2026-11-09', payments: [],
  apr: 25.74, introAprEnd: '2027-06-13', autopay: false, color: '#000', nextStatementOverride: null, ...o,
});

test('genera un calendario válido con eventos mensuales y alertas', () => {
  const ics = buildIcs([card({}), card({ id: 'r', name: 'Rewards', statementDay: 31, dueDay: 14, introAprEnd: null })], L.DEFAULT_SETTINGS, STRINGS.en, money, today);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 5);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, (ics.match(/END:VEVENT/g) || []).length);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261209'));
  assert.ok(ics.includes('RRULE:FREQ=MONTHLY;BYMONTHDAY=9'));
  assert.ok(ics.includes('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261206')); // pago de la tarjeta 1: 6 dic
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261214')); // pago de Rewards: 14 dic
  assert.ok(ics.includes('TRIGGER:-P3DT15H')); // 9am, 4 días antes del corte
  assert.ok(ics.includes('TRIGGER:PT9H'));
  assert.ok(ics.includes('TRIGGER:-P4DT15H')); // 5 días antes del pago
  assert.ok(ics.includes('TRIGGER:-PT15H')); // día anterior
  assert.ok(ics.includes('Spend Wise\\, Visa'));
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test('la huella cambia cuando cambia una tarjeta', () => {
  const a = calendarSignature([card({})], L.DEFAULT_SETTINGS);
  assert.equal(a, calendarSignature([card({ balance: 999 })], L.DEFAULT_SETTINGS));
  assert.notEqual(a, calendarSignature([card({ dueDay: 7 })], L.DEFAULT_SETTINGS));
});
