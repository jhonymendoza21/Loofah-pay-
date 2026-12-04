// Motor de cálculo: fechas de corte, fechas de pago y montos recomendados.
// Todo es local y determinista: recibe "today" para poder probarlo.

export type ISODate = string; // YYYY-MM-DD

export interface Payment {
  id: string;
  date: ISODate;
  amount: number;
}

export interface Card {
  id: string;
  bank: string;
  name: string;
  limit: number;
  balance: number; // saldo actual (current balance)
  balanceUpdated: ISODate;
  statementDay: number; // día de corte (1-31)
  dueDay: number; // día de pago (1-31)
  lastStatementBalance: number; // saldo del último estado de cuenta
  lastStatementDate: ISODate | null; // fecha del corte al que corresponde ese saldo
  payments: Payment[];
  apr: number | null;
  introAprEnd: ISODate | null;
  autopay: boolean;
  color: string;
  nextStatementOverride: ISODate | null; // fecha exacta del próximo corte, si el banco la muestra
}

export interface Settings {
  targetPct: number; // saldo ideal a reportar (porcentaje del límite)
  maxPct: number; // por encima de esto conviene pagar antes del corte
  leadDays: number; // días antes del corte para pagar
  reminderHour: number;
  notifications: boolean;
  lang: 'es' | 'en';
  calendarSig: string | null; // huella de los datos cuando se agregaron los recordatorios al Calendario
  calendarAt: ISODate | null;
}

export const DEFAULT_SETTINGS: Settings = {
  targetPct: 0.02,
  maxPct: 0.05,
  leadDays: 3,
  reminderHour: 9,
  notifications: true,
  lang: 'en',
  calendarSig: null,
  calendarAt: null,
};

// ---------- Fechas (solo día, hora local) ----------

export function toISO(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromISO(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);
}

/** Fecha con ese día en el mes dado; si el mes es más corto, usa el último día. */
export function dayInMonth(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, last));
}

/** Próximo corte: hoy o después. */
export function nextStatementDate(statementDay: number, today: Date): Date {
  const t = startOfDay(today);
  const thisMonth = dayInMonth(t.getFullYear(), t.getMonth(), statementDay);
  if (thisMonth >= t) return thisMonth;
  return dayInMonth(t.getFullYear(), t.getMonth() + 1, statementDay);
}

/** Último corte ya cerrado (estrictamente antes de hoy). */
export function prevStatementDate(statementDay: number, today: Date): Date {
  const t = startOfDay(today);
  const thisMonth = dayInMonth(t.getFullYear(), t.getMonth(), statementDay);
  if (thisMonth < t) return thisMonth;
  return dayInMonth(t.getFullYear(), t.getMonth() - 1, statementDay);
}

/** Fecha límite de pago de un estado de cuenta: el primer "dueDay" después del corte. */
export function dueDateFor(statementDate: Date, dueDay: number): Date {
  const s = startOfDay(statementDate);
  const sameMonth = dayInMonth(s.getFullYear(), s.getMonth(), dueDay);
  if (sameMonth > s) return sameMonth;
  return dayInMonth(s.getFullYear(), s.getMonth() + 1, dueDay);
}

/** Mueve la fecha al día hábil anterior si cae en fin de semana. */
export function businessDayOnOrBefore(d: Date): Date {
  const dow = d.getDay();
  if (dow === 6) return addDays(d, -1);
  if (dow === 0) return addDays(d, -2);
  return d;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- Análisis por tarjeta ----------

export type Urgency = 'overdue' | 'soon' | 'upcoming' | 'info';

export interface CardAnalysis {
  card: Card;
  utilization: number; // 0..1
  nextStatement: Date;
  prevStatement: Date;
  daysToStatement: number;
  // Pago del estado de cuenta (evita intereses y protege el historial)
  needsStatementUpdate: boolean; // hubo un corte y falta capturar su saldo
  statementDue: Date; // fecha límite del último estado de cuenta
  statementRemaining: number; // cuánto falta pagar de ese estado de cuenta
  statementPaid: boolean;
  statementOverdue: boolean;
  // Pago antes del corte (optimiza el uso reportado)
  target: number; // saldo ideal a reportar
  ceiling: number; // por encima de esto se recomienda pagar
  preStatementPayBy: Date;
  preStatementAmount: number;
  preStatementIsExtra: boolean; // es adicional al pago del estado de cuenta
  projectedReported: number; // saldo que se reportaría si sigues la recomendación
  // Tasa introductoria
  introDaysLeft: number | null;
}

export function paymentsBetween(card: Card, afterExclusive: Date, untilInclusive: Date): number {
  const a = startOfDay(afterExclusive).getTime();
  const b = startOfDay(untilInclusive).getTime();
  return round2(
    card.payments
      .filter((p) => {
        const t = fromISO(p.date).getTime();
        return t > a && t <= b;
      })
      .reduce((s, p) => s + p.amount, 0),
  );
}

export function analyzeCard(card: Card, settings: Settings, today: Date): CardAnalysis {
  const t = startOfDay(today);
  const limit = Math.max(card.limit, 0);
  const balance = Math.max(card.balance, 0);
  const override = card.nextStatementOverride ? fromISO(card.nextStatementOverride) : null;
  const nextStatement = override && override >= t ? override : nextStatementDate(card.statementDay, t);
  const prevStatement = prevStatementDate(card.statementDay, t);
  const statementDue = dueDateFor(prevStatement, card.dueDay);

  const lastStmt = card.lastStatementDate ? fromISO(card.lastStatementDate) : null;
  const needsStatementUpdate = !lastStmt || lastStmt < prevStatement;

  const paidSince = paymentsBetween(card, prevStatement, t);
  const statementRemaining = needsStatementUpdate
    ? 0
    : round2(Math.max(card.lastStatementBalance - paidSince, 0));
  const statementPaid = !needsStatementUpdate && statementRemaining <= 0.005;
  const statementOverdue = !needsStatementUpdate && !statementPaid && statementDue < t;

  const target = round2(limit * settings.targetPct);
  const ceiling = round2(limit * settings.maxPct);
  let payBy = businessDayOnOrBefore(addDays(nextStatement, -settings.leadDays));
  if (payBy < t) payBy = t;
  // Si el estado de cuenta pendiente vence antes del corte, ese pago también baja el saldo:
  // solo se recomienda lo que falta además de él.
  const pendingBeforeClose = !statementPaid && !needsStatementUpdate && statementDue <= nextStatement ? statementRemaining : 0;
  const preStatementAmount = balance > ceiling ? round2(Math.max(balance - target - pendingBeforeClose, 0)) : 0;
  const preStatementIsExtra = preStatementAmount > 0 && pendingBeforeClose > 0;
  const projectedReported = round2(Math.max(balance - pendingBeforeClose - preStatementAmount, 0));

  let introDaysLeft: number | null = null;
  if (card.introAprEnd) {
    const d = daysBetween(t, fromISO(card.introAprEnd));
    introDaysLeft = d >= 0 ? d : null;
  }

  return {
    card,
    utilization: limit > 0 ? balance / limit : 0,
    nextStatement,
    prevStatement,
    daysToStatement: daysBetween(t, nextStatement),
    needsStatementUpdate,
    statementDue,
    statementRemaining,
    statementPaid,
    statementOverdue,
    target,
    ceiling,
    preStatementPayBy: payBy,
    preStatementAmount,
    preStatementIsExtra,
    projectedReported,
    introDaysLeft,
  };
}

// ---------- Lista de acciones ----------

export type ActionKind = 'pay-statement' | 'pay-before-close' | 'enter-statement' | 'intro-apr' | 'all-zero';

export interface Action {
  kind: ActionKind;
  cardId: string | null;
  date: Date;
  amount: number;
  urgency: Urgency;
}

function urgencyFor(date: Date, today: Date): Urgency {
  const d = daysBetween(today, date);
  if (d < 0) return 'overdue';
  if (d <= 3) return 'soon';
  return 'upcoming';
}

export function buildActions(analyses: CardAnalysis[], today: Date): Action[] {
  const t = startOfDay(today);
  const actions: Action[] = [];
  for (const a of analyses) {
    if (a.needsStatementUpdate) {
      actions.push({ kind: 'enter-statement', cardId: a.card.id, date: a.prevStatement, amount: 0, urgency: 'soon' });
    } else if (!a.statementPaid && a.statementRemaining > 0) {
      actions.push({
        kind: 'pay-statement',
        cardId: a.card.id,
        date: a.statementDue,
        amount: a.statementRemaining,
        urgency: urgencyFor(a.statementDue, t),
      });
    }
    if (a.preStatementAmount > 0) {
      actions.push({
        kind: 'pay-before-close',
        cardId: a.card.id,
        date: a.preStatementPayBy,
        amount: a.preStatementAmount,
        urgency: urgencyFor(a.preStatementPayBy, t),
      });
    }
    if (a.introDaysLeft !== null && a.introDaysLeft <= 60) {
      actions.push({
        kind: 'intro-apr',
        cardId: a.card.id,
        date: fromISO(a.card.introAprEnd as string),
        amount: Math.max(a.card.balance, 0),
        urgency: 'info',
      });
    }
  }
  if (analyses.length > 0 && analyses.every((a) => a.card.balance <= 0)) {
    actions.push({ kind: 'all-zero', cardId: null, date: t, amount: 0, urgency: 'info' });
  }
  const rank: Record<Urgency, number> = { overdue: 0, soon: 1, upcoming: 2, info: 3 };
  return actions.sort((x, y) => rank[x.urgency] - rank[y.urgency] || x.date.getTime() - y.date.getTime());
}

// ---------- Resumen total ----------

export interface Overview {
  totalLimit: number;
  totalBalance: number;
  utilization: number;
  rating: 'excellent' | 'good' | 'fair' | 'high';
}

export function ratingFor(u: number): Overview['rating'] {
  if (u < 0.1) return 'excellent';
  if (u < 0.3) return 'good';
  if (u < 0.5) return 'fair';
  return 'high';
}

export function overview(cards: Card[]): Overview {
  const totalLimit = cards.reduce((s, c) => s + Math.max(c.limit, 0), 0);
  const totalBalance = round2(cards.reduce((s, c) => s + Math.max(c.balance, 0), 0));
  const utilization = totalLimit > 0 ? totalBalance / totalLimit : 0;
  return { totalLimit, totalBalance, utilization, rating: ratingFor(utilization) };
}

// ---------- Operaciones ----------

export function applyPayment(card: Card, amount: number, date: ISODate, id: string): Card {
  return {
    ...card,
    balance: round2(Math.max(card.balance - amount, 0)),
    balanceUpdated: date,
    payments: [...card.payments, { id, date, amount: round2(amount) }].slice(-60),
  };
}

export function setStatement(card: Card, amount: number, today: Date): Card {
  return {
    ...card,
    lastStatementBalance: round2(amount),
    lastStatementDate: toISO(prevStatementDate(card.statementDay, today)),
  };
}
