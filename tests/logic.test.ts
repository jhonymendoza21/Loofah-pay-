import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as L from '../src/logic.ts';

const S = L.DEFAULT_SETTINGS;
const today = new Date(2026, 11, 4); // 4 dic 2026 (viernes)
const base = (o: Partial<L.Card>): L.Card => ({
  id: 'x', bank: 'PNC', name: 'X', limit: 1000, balance: 0, balanceUpdated: '2026-12-04',
  statementDay: 9, dueDay: 6, lastStatementBalance: 0, lastStatementDate: null, payments: [],
  apr: null, introAprEnd: null, autopay: false, color: '#000', nextStatementOverride: null, ...o,
});

test('fechas de corte y pago', () => {
  assert.equal(L.toISO(L.nextStatementDate(9, today)), '2026-12-09');
  assert.equal(L.toISO(L.prevStatementDate(9, today)), '2026-11-09');
  assert.equal(L.toISO(L.nextStatementDate(4, today)), '2026-12-04'); // hoy es el corte
  assert.equal(L.toISO(L.prevStatementDate(4, today)), '2026-11-04');
  assert.equal(L.toISO(L.nextStatementDate(31, new Date(2027, 1, 10))), '2027-02-28');
  assert.equal(L.toISO(L.dueDateFor(new Date(2026, 10, 9), 6)), '2026-12-06');
  assert.equal(L.toISO(L.dueDateFor(new Date(2026, 10, 9), 30)), '2026-11-30');
  assert.equal(L.toISO(L.businessDayOnOrBefore(new Date(2026, 11, 6))), '2026-12-04'); // domingo -> viernes
});

test('Spend Wise del usuario: $30 de $2,250, sin pago antes del corte', () => {
  const c = base({ limit: 2250, balance: 30, statementDay: 9, dueDay: 6, lastStatementBalance: 23.5,
    lastStatementDate: '2026-11-09', payments: [{ id: 'p', date: '2026-12-01', amount: 30.62 }] });
  const a = L.analyzeCard(c, S, today);
  assert.equal(a.preStatementAmount, 0);
  assert.equal(a.statementPaid, true);
  assert.equal(a.target, 45);
  assert.equal(L.toISO(a.nextStatement), '2026-12-09');
});

test('saldo alto: pagar hasta dejar el objetivo, 3 días antes del corte', () => {
  const c = base({ limit: 5000, balance: 600, statementDay: 18, lastStatementDate: '2026-11-18', lastStatementBalance: 0 });
  const a = L.analyzeCard(c, S, today);
  assert.equal(a.target, 100);
  assert.equal(a.preStatementAmount, 500);
  assert.equal(a.projectedReported, 100);
  assert.equal(L.toISO(a.preStatementPayBy), '2026-12-15');
});

test('estado de cuenta pendiente y pagos parciales', () => {
  const c = base({ limit: 1000, balance: 200, statementDay: 20, dueDay: 15, lastStatementBalance: 150,
    lastStatementDate: '2026-11-20', payments: [{ id: 'p', date: '2026-11-25', amount: 50 }] });
  const a = L.analyzeCard(c, S, today);
  assert.equal(a.statementRemaining, 100);
  assert.equal(L.toISO(a.statementDue), '2026-12-15');
  const acts = L.buildActions([a], today);
  assert.equal(acts[0].kind, 'pay-statement');
  assert.equal(acts[0].amount, 100);
});

test('falta capturar el estado de cuenta tras un corte', () => {
  const c = base({ statementDay: 1, lastStatementDate: '2026-11-01' });
  const a = L.analyzeCard(c, S, today);
  assert.equal(a.needsStatementUpdate, true);
  const after = L.setStatement(c, 80, today);
  assert.equal(after.lastStatementDate, '2026-12-01');
  assert.equal(L.analyzeCard(after, S, today).statementRemaining, 80);
});

test('override de fecha de corte, pago vencido, tasa intro y todo en cero', () => {
  const c = base({ nextStatementOverride: '2026-12-10', statementDay: 9 });
  assert.equal(L.toISO(L.analyzeCard(c, S, today).nextStatement), '2026-12-10');
  const late = base({ statementDay: 20, dueDay: 1, lastStatementBalance: 40, lastStatementDate: '2026-11-20' });
  const la = L.analyzeCard(late, S, today);
  assert.equal(la.statementOverdue, true);
  const intro = base({ introAprEnd: '2027-01-20', lastStatementDate: '2026-11-09' });
  const acts = L.buildActions([L.analyzeCard(intro, S, today)], today);
  assert.ok(acts.some((x) => x.kind === 'intro-apr'));
  assert.ok(acts.some((x) => x.kind === 'all-zero'));
  const o = L.overview([base({ limit: 2250, balance: 30 }), base({ limit: 5000, balance: 102.88 })]);
  assert.equal(o.rating, 'excellent');
  assert.equal(L.applyPayment(base({ balance: 50 }), 80, '2026-12-04', 'q').balance, 0);
});

test('el pago del estado de cuenta cuenta para bajar el saldo antes del corte', () => {
  const c = base({ limit: 5000, balance: 402.88, statementDay: 18, dueDay: 14, lastStatementBalance: 57.49, lastStatementDate: '2026-11-18' });
  const a = L.analyzeCard(c, S, today);
  assert.equal(a.statementRemaining, 57.49);
  assert.equal(a.preStatementAmount, 245.39);
  assert.equal(a.preStatementIsExtra, true);
  assert.equal(a.projectedReported, 100);
});
