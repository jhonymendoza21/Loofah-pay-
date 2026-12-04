// Recordatorios como eventos de calendario (.ics) que se repiten cada mes.
// En iPhone, las alertas del Calendario llegan aunque Smart Pay esté cerrada.
import { addDays, analyzeCard, Card, dueDateFor, fromISO, nextStatementDate, Settings, startOfDay } from './logic';

export interface IcsStrings {
  ics_close_summary: (card: string) => string;
  ics_close_desc: (max: string, left: string) => string;
  ics_close_alarm_before: (card: string, max: string, left: string) => string;
  ics_close_alarm_day: (card: string) => string;
  ics_due_summary: (card: string) => string;
  ics_due_desc: string;
  ics_due_alarm5: (card: string) => string;
  ics_due_alarm1: (card: string) => string;
  ics_intro_summary: (card: string) => string;
  ics_intro_desc: string;
}

const ymd = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Corta líneas a 75 bytes como pide el formato iCalendar. */
function fold(line: string): string {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  if (bytes(line) <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  for (const ch of Array.from(line)) {
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes(cur + ch) > limit) {
      parts.push(cur);
      cur = ch;
    } else cur += ch;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** Alarma a la hora de aviso, "daysBefore" días antes de un evento de día completo. */
function trigger(daysBefore: number, hour: number): string {
  if (daysBefore <= 0) return `PT${hour}H`; // el mismo día, a esa hora
  const hoursBack = 24 - hour; // de la medianoche del evento hacia atrás
  const d = daysBefore - 1;
  return `-P${d > 0 ? `${d}D` : ''}T${hoursBack}H`;
}

function monthlyRule(day: number): string {
  // Si el día no existe en todos los meses (31), usa el último día del mes.
  return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${day >= 31 ? -1 : day}`;
}

function alarm(trig: string, text: string): string[] {
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:${trig}`, `DESCRIPTION:${esc(text)}`, 'END:VALARM'];
}

function event(o: { uid: string; start: Date; summary: string; desc: string; rrule?: string; alarms: string[][]; stamp: string }): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${o.uid}`,
    `DTSTAMP:${o.stamp}`,
    `DTSTART;VALUE=DATE:${ymd(o.start)}`,
    `DTEND;VALUE=DATE:${ymd(addDays(o.start, 1))}`,
    ...(o.rrule ? [o.rrule] : []),
    `SUMMARY:${esc(o.summary)}`,
    `DESCRIPTION:${esc(o.desc)}`,
    'TRANSP:TRANSPARENT',
    ...o.alarms.flat(),
    'END:VEVENT',
  ];
}

export function buildIcs(
  cards: Card[],
  settings: Settings,
  s: IcsStrings,
  money: (n: number) => string,
  now: Date,
): string {
  const today = startOfDay(now);
  const h = Math.min(Math.max(Math.round(settings.reminderHour), 0), 23);
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Smart Pay//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];

  for (const card of cards) {
    const label = card.name || card.bank || 'Card';
    const a = analyzeCard(card, settings, today);
    const max = money(a.ceiling);
    const left = money(a.target);

    // Corte: aviso días antes para bajar el saldo y aviso el mismo día.
    lines.push(
      ...event({
        uid: `smartpay-${card.id}-close@smartpay`,
        start: nextStatementDate(card.statementDay, today),
        summary: s.ics_close_summary(label),
        desc: s.ics_close_desc(max, left),
        rrule: monthlyRule(card.statementDay),
        alarms: [alarm(trigger(settings.leadDays + 1, h), s.ics_close_alarm_before(label, max, left)), alarm(trigger(0, h), s.ics_close_alarm_day(label))],
        stamp,
      }),
    );

    // Fecha límite: aviso 5 días antes y el día anterior.
    let due = a.statementDue;
    if (due < today) due = dueDateFor(a.nextStatement, card.dueDay);
    lines.push(
      ...event({
        uid: `smartpay-${card.id}-due@smartpay`,
        start: due,
        summary: s.ics_due_summary(label),
        desc: s.ics_due_desc,
        rrule: monthlyRule(card.dueDay),
        alarms: [alarm(trigger(5, h), s.ics_due_alarm5(label)), alarm(trigger(1, h), s.ics_due_alarm1(label))],
        stamp,
      }),
    );

    if (card.introAprEnd && fromISO(card.introAprEnd) >= today) {
      lines.push(
        ...event({
          uid: `smartpay-${card.id}-intro@smartpay`,
          start: fromISO(card.introAprEnd),
          summary: s.ics_intro_summary(label),
          desc: s.ics_intro_desc,
          alarms: [alarm(trigger(30, h), s.ics_intro_summary(label))],
          stamp,
        }),
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Huella de los datos que afectan los recordatorios, para saber si hay que volver a agregarlos. */
export function calendarSignature(cards: Card[], settings: Settings): string {
  return JSON.stringify([
    settings.leadDays,
    settings.reminderHour,
    settings.targetPct,
    settings.maxPct,
    settings.lang,
    cards.map((c) => [c.id, c.name, c.bank, c.limit, c.statementDay, c.dueDay, c.introAprEnd]),
  ]);
}
