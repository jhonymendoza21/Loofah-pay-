// Recordatorios locales: se programan en el sistema operativo,
// así que llegan aunque la app esté cerrada y sin internet.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, analyzeCard, Card, daysBetween, dueDateFor, fromISO, nextStatementDate, Settings, startOfDay } from './logic';
import { fmtDate, money, STRINGS } from './i18n';

const CHANNEL = 'payments';
const MAX = 60; // iOS permite 64 avisos locales pendientes

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Payments & statements',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

interface Planned {
  date: Date;
  title: string;
  body: string;
}

export function planReminders(cards: Card[], settings: Settings, now: Date): Planned[] {
  const s = STRINGS[settings.lang];
  const lang = settings.lang;
  const today = startOfDay(now);
  const at = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), settings.reminderHour, 0, 0);
  const out: Planned[] = [];

  for (const card of cards) {
    const label = card.name || card.bank;
    const a = analyzeCard(card, settings, today);
    // Dos ciclos hacia adelante, por si no abres la app en un tiempo.
    const closes: Date[] = [a.nextStatement];
    closes.push(nextStatementDate(card.statementDay, addDays(a.nextStatement, 1)));

    closes.forEach((close) => {
      const lead = Math.max(settings.leadDays, 1) + 1;
      const before = addDays(close, -lead);
      out.push({
        date: at(before),
        title: s.n_before_close_t(label, daysBetween(before, close)),
        body: s.n_before_close_b(money(a.ceiling), money(a.target)),
      });
      out.push({ date: at(addDays(close, 1)), title: s.n_close_t(label), body: s.n_close_b });

      const due = dueDateFor(close, card.dueDay);
      for (const [offset, when] of [[5, s.n_in5], [1, s.n_tomorrow]] as const) {
        out.push({
          date: at(addDays(due, -offset)),
          title: s.n_due_t(label, when),
          body: s.n_due_b_generic(fmtDate(due, lang)),
        });
      }
    });

    // Estado de cuenta ya capturado y aún pendiente: aviso con el monto exacto.
    if (!a.needsStatementUpdate && !a.statementPaid) {
      for (const [offset, when] of [[5, s.n_in5], [1, s.n_tomorrow]] as const) {
        out.push({
          date: at(addDays(a.statementDue, -offset)),
          title: s.n_due_t(label, when),
          body: s.n_due_b(money(a.statementRemaining), fmtDate(a.statementDue, lang)),
        });
      }
    }

    if (card.introAprEnd) {
      out.push({ date: at(addDays(fromISO(card.introAprEnd), -30)), title: s.n_intro_t(label), body: s.n_intro_b });
    }
  }

  // Quita duplicados (mismo título y día) y lo que ya pasó.
  const seen = new Set<string>();
  return out
    .filter((p) => p.date.getTime() > now.getTime())
    .sort((x, y) => x.date.getTime() - y.date.getTime())
    .filter((p) => {
      const k = p.title + '|' + p.date.toDateString();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, MAX);
}

export async function rescheduleAll(cards: Card[], settings: Settings): Promise<number> {
  if (Platform.OS === 'web') return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!settings.notifications) return 0;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return 0;
  const plan = planReminders(cards, settings, new Date());
  for (const p of plan) {
    await Notifications.scheduleNotificationAsync({
      content: { title: p.title, body: p.body, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.date, channelId: CHANNEL },
    });
  }
  return plan.length;
}

export async function sendTest(body: string, title: string): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
  });
}
