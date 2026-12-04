import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  Action,
  analyzeCard,
  buildActions,
  Card,
  CardAnalysis,
  daysBetween,
  fromISO,
  overview,
  prevStatementDate,
  round2,
  Settings,
  startOfDay,
  toISO,
} from './logic';
import { fmtDate, money, pct, Strings } from './i18n';
import { Bar, Button, C, CARD_COLORS, Field, Row, s, Section, Toggle, utilColor } from './ui';
import { AppData, normalize } from './storage';
import { buildIcs, calendarSignature } from './calendar';
import { confirmAsync, isAppleMobile, isStandalone, isWeb, notify, openCalendarFile } from './platform';

export interface Ctx {
  data: AppData;
  t: Strings;
  today: Date;
  update: (fn: (d: AppData) => AppData) => void;
}

const parseNum = (v: string) => {
  const n = parseFloat(v.replace(/[$,\s]/g, '').replace(/(\d),(\d{1,2})$/, '$1.$2'));
  return Number.isFinite(n) ? n : NaN;
};
const isISO = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(fromISO(v).getTime());
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

function relDay(d: Date, today: Date, t: Strings) {
  const n = daysBetween(today, d);
  if (n === 0) return t.today;
  if (n === 1) return t.tomorrow;
  if (n < 0) return t.daysAgo(-n);
  return t.inDays(n);
}

// ---------------- Hoja para capturar un monto ----------------

export function AmountSheet(props: {
  visible: boolean;
  title: string;
  label: string;
  initial: number | null;
  t: Strings;
  onCancel: () => void;
  onSave: (n: number) => void;
}) {
  const [v, setV] = useState('');
  React.useEffect(() => {
    if (props.visible) setV(props.initial != null && props.initial > 0 ? String(props.initial) : '');
  }, [props.visible, props.initial]);
  const n = parseNum(v);
  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)', padding: 24 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 20 }}>
          <Text style={{ fontSize: 19, fontWeight: '700', color: C.text, marginBottom: 4 }}>{props.title}</Text>
          <Text style={{ fontSize: 14, color: C.sub, marginBottom: 12 }}>{props.label}</Text>
          <TextInput
            autoFocus
            value={v}
            onChangeText={setV}
            keyboardType="decimal-pad"
            placeholder="0.00"
            style={{ fontSize: 32, fontWeight: '600', borderBottomWidth: 1, borderColor: C.line, paddingVertical: 8, marginBottom: 18, color: C.text }}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button title={props.t.cancel} kind="plain" onPress={props.onCancel} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={props.t.save} onPress={() => (Number.isFinite(n) && n >= 0 ? props.onSave(round2(n)) : null)} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type SheetKind = 'payment' | 'balance' | 'statement';

function useCardSheets(ctx: Ctx) {
  const [sheet, setSheet] = useState<{ kind: SheetKind; card: Card; initial: number | null } | null>(null);
  const { t, today } = ctx;
  const open = (kind: SheetKind, card: Card, initial: number | null = null) => setSheet({ kind, card, initial });
  const titles: Record<SheetKind, [string, string]> = {
    payment: [t.logPayment, t.amount],
    balance: [t.updateBalance, t.newBalance],
    statement: [t.enterStatement, t.statementAmount],
  };
  const element = (
    <AmountSheet
      visible={!!sheet}
      title={sheet ? `${titles[sheet.kind][0]} · ${sheet.card.name}` : ''}
      label={sheet ? titles[sheet.kind][1] : ''}
      initial={sheet?.initial ?? null}
      t={t}
      onCancel={() => setSheet(null)}
      onSave={(n) => {
        if (!sheet) return;
        const id = sheet.card.id;
        const iso = toISO(today);
        ctx.update((d) => ({
          ...d,
          cards: d.cards.map((c) => {
            if (c.id !== id) return c;
            if (sheet.kind === 'payment') {
              return { ...c, balance: round2(Math.max(c.balance - n, 0)), balanceUpdated: iso, payments: [...c.payments, { id: uid(), date: iso, amount: n }].slice(-60) };
            }
            if (sheet.kind === 'balance') return { ...c, balance: n, balanceUpdated: iso };
            return { ...c, lastStatementBalance: n, lastStatementDate: toISO(prevStatementDate(c.statementDay, today)) };
          }),
        }));
        setSheet(null);
      }}
    />
  );
  return { open, element };
}

// ---------------- Recordatorios en Calendario (web / iPhone) ----------------

export function addToCalendar(ctx: Ctx) {
  const { data, t } = ctx;
  const ics = buildIcs(data.cards, data.settings, t, money, new Date());
  openCalendarFile(ics, 'SmartPay-reminders.ics');
  const sig = calendarSignature(data.cards, data.settings);
  ctx.update((d) => ({ ...d, settings: { ...d.settings, calendarSig: sig, calendarAt: toISO(new Date()) } }));
}

function WebBanners({ ctx }: { ctx: Ctx }) {
  const { data, t } = ctx;
  if (!isWeb) return null;
  const showInstall = isAppleMobile() && !isStandalone();
  const sig = calendarSignature(data.cards, data.settings);
  const calState = data.cards.length === 0 ? null : !data.settings.calendarSig ? 'new' : data.settings.calendarSig !== sig ? 'changed' : null;
  return (
    <>
      {showInstall ? (
        <Section>
          <View style={{ padding: 16, gap: 6 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{t.installTitle}</Text>
            <Text style={{ fontSize: 15, color: C.sub, lineHeight: 21 }}>{t.installBody}</Text>
          </View>
        </Section>
      ) : null}
      {calState ? (
        <Section>
          <View style={{ padding: 16, gap: 10 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{calState === 'new' ? t.calBannerTitle : t.calUpdateTitle}</Text>
            <Text style={{ fontSize: 15, color: C.sub, lineHeight: 21 }}>{calState === 'new' ? t.calBannerBody : t.calUpdateBody}</Text>
            <Button title={t.calButton} onPress={() => addToCalendar(ctx)} />
          </View>
        </Section>
      ) : null}
    </>
  );
}

// ---------------- Hoy ----------------

function ActionItem({ a, card, ctx, analysis, onPay, onEnter }: { a: Action; card?: Card; ctx: Ctx; analysis?: CardAnalysis; onPay: () => void; onEnter: () => void }) {
  const { t, data, today } = ctx;
  const lang = data.settings.lang;
  const date = fmtDate(a.date, lang);
  const color = a.urgency === 'overdue' ? C.bad : a.urgency === 'soon' ? C.warn : a.urgency === 'info' ? C.info : C.primary;
  let title = '';
  let sub = '';
  let button: React.ReactNode = null;
  switch (a.kind) {
    case 'pay-statement':
      title = t.act_pay_statement;
      sub = card?.autopay ? t.act_pay_statement_autopay(date) : t.act_pay_statement_sub(date);
      button = <Button small title={t.pay} onPress={onPay} />;
      break;
    case 'pay-before-close':
      title = t.act_pay_before_close;
      sub = t.act_pay_before_close_sub(fmtDate(analysis!.nextStatement, lang), money(analysis!.target)) + (analysis!.preStatementIsExtra ? t.extraNote : '');
      button = <Button small title={t.pay} onPress={onPay} />;
      break;
    case 'enter-statement':
      title = t.act_enter_statement;
      sub = t.act_enter_statement_sub(date);
      button = <Button small title={t.enter} onPress={onEnter} />;
      break;
    case 'intro-apr':
      title = t.act_intro_apr;
      sub = t.act_intro_apr_sub(date);
      break;
    case 'all-zero':
      title = t.act_all_zero;
      sub = t.act_all_zero_sub;
      break;
  }
  return (
    <View style={{ padding: 16, borderBottomWidth: 0.5, borderColor: C.line }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color }}>
          {a.urgency === 'overdue' ? t.overdue.toUpperCase() : a.kind === 'all-zero' ? '' : `${relDay(a.date, today, t)} · ${date}`.toUpperCase()}
        </Text>
        {card ? <Text style={{ fontSize: 13, color: C.sub }}>{card.name}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={{ fontSize: 17, fontWeight: '600', color: C.text }}>
            {title}
            {a.amount > 0 && a.kind !== 'intro-apr' ? `: ${money(a.amount)}` : ''}
          </Text>
          <Text style={{ fontSize: 14, color: C.sub, marginTop: 3, lineHeight: 19 }}>{sub}</Text>
        </View>
        {button}
      </View>
    </View>
  );
}

export function TodayScreen({ ctx, onAdd, onOpenCard }: { ctx: Ctx; onAdd: () => void; onOpenCard: (id: string) => void }) {
  const { data, t, today } = ctx;
  const analyses = useMemo(() => data.cards.map((c) => analyzeCard(c, data.settings, today)), [data, today]);
  const actions = useMemo(() => buildActions(analyses, today), [analyses, today]);
  const ov = overview(data.cards);
  const sheets = useCardSheets(ctx);
  const ratingText = t[`rating_${ov.rating}` as const];

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Text style={s.h1}>{t.appName}</Text>
      <WebBanners ctx={ctx} />
      {data.cards.length === 0 ? (
        <Section>
          <View style={{ padding: 20, gap: 14 }}>
            <Text style={s.body}>{t.noCards}</Text>
            <Button title={t.addCard} onPress={onAdd} />
          </View>
        </Section>
      ) : (
        <>
          <Section>
            <View style={{ padding: 18 }}>
              <Text style={{ fontSize: 14, color: C.sub }}>{t.totalUtil}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginVertical: 6 }}>
                <Text style={{ fontSize: 44, fontWeight: '700', color: utilColor(ov.utilization) }}>{pct(ov.utilization)}</Text>
                <Text style={{ fontSize: 17, fontWeight: '600', color: utilColor(ov.utilization) }}>{ratingText}</Text>
              </View>
              <Bar value={ov.utilization} color={utilColor(ov.utilization)} />
              <Text style={{ fontSize: 14, color: C.sub, marginTop: 8 }}>
                {money(ov.totalBalance)} {t.of} {money(ov.totalLimit)}
              </Text>
            </View>
          </Section>

          <Section title={t.whatToDo}>
            {actions.length === 0 ? (
              <View style={{ padding: 16 }}>
                <Text style={s.body}>✓ {t.nothingToDo}</Text>
              </View>
            ) : (
              actions.map((a, i) => {
                const an = analyses.find((x) => x.card.id === a.cardId);
                return (
                  <ActionItem
                    key={i}
                    a={a}
                    ctx={ctx}
                    card={an?.card}
                    analysis={an}
                    onPay={() => an && sheets.open('payment', an.card, a.amount)}
                    onEnter={() => an && sheets.open('statement', an.card)}
                  />
                );
              })
            )}
          </Section>

          <Section title={t.tabCards}>
            {analyses.map((a, i) => (
              <Pressable key={a.card.id} onPress={() => onOpenCard(a.card.id)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <CardRow a={a} ctx={ctx} last={i === analyses.length - 1} />
              </Pressable>
            ))}
          </Section>
        </>
      )}
      {sheets.element}
    </ScrollView>
  );
}

function CardRow({ a, ctx, last }: { a: CardAnalysis; ctx: Ctx; last?: boolean }) {
  const { t, data } = ctx;
  return (
    <View style={[{ padding: 16 }, !last && s.rowLine]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
        <View style={{ width: 34, height: 24, borderRadius: 5, backgroundColor: a.card.color, marginRight: 12 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text }}>{a.card.name}</Text>
          <Text style={{ fontSize: 13, color: C.sub }}>{a.card.bank}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text }}>{money(a.card.balance)}</Text>
          <Text style={{ fontSize: 13, color: utilColor(a.utilization) }}>{pct(a.utilization)}</Text>
        </View>
      </View>
      <Bar value={a.utilization} color={utilColor(a.utilization)} />
      <Text style={{ fontSize: 13, color: C.sub, marginTop: 6 }}>
        {t.nextClose}: {fmtDate(a.nextStatement, data.settings.lang)} · {money(a.card.limit)}
      </Text>
    </View>
  );
}

// ---------------- Tarjetas ----------------

export function CardsScreen({ ctx, onAdd, onOpenCard }: { ctx: Ctx; onAdd: () => void; onOpenCard: (id: string) => void }) {
  const { data, t, today } = ctx;
  const analyses = data.cards.map((c) => analyzeCard(c, data.settings, today));
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={s.h1}>{t.tabCards}</Text>
        <Button small title={'+ ' + t.addCard} kind="plain" onPress={onAdd} />
      </View>
      {analyses.length === 0 ? (
        <Section>
          <View style={{ padding: 20 }}>
            <Text style={s.body}>{t.noCards}</Text>
          </View>
        </Section>
      ) : (
        <Section>
          {analyses.map((a, i) => (
            <Pressable key={a.card.id} onPress={() => onOpenCard(a.card.id)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <CardRow a={a} ctx={ctx} last={i === analyses.length - 1} />
            </Pressable>
          ))}
        </Section>
      )}
    </ScrollView>
  );
}

// ---------------- Detalle de tarjeta ----------------

export function CardDetail({ ctx, cardId, onClose, onEdit }: { ctx: Ctx; cardId: string; onClose: () => void; onEdit: () => void }) {
  const { data, t, today } = ctx;
  const card = data.cards.find((c) => c.id === cardId);
  const sheets = useCardSheets(ctx);
  if (!card) return null;
  const lang = data.settings.lang;
  const a = analyzeCard(card, data.settings, today);

  const recs: string[] = [];
  if (a.needsStatementUpdate) recs.push(t.recEnter);
  else if (!a.statementPaid) recs.push(t.recStatement(money(a.statementRemaining), fmtDate(a.statementDue, lang)));
  recs.push(
    a.preStatementAmount > 0
      ? t.recPay(money(a.preStatementAmount), fmtDate(a.preStatementPayBy, lang), money(a.target)) + (a.preStatementIsExtra ? t.extraNote : '')
      : t.recNoPay(fmtDate(a.nextStatement, lang), money(a.ceiling)),
  );

  const stmtValue = a.needsStatementUpdate ? t.pending : a.statementPaid ? t.paidFull : t.remaining(money(a.statementRemaining));
  const stmtColor = a.needsStatementUpdate ? C.warn : a.statementPaid ? C.good : a.statementOverdue ? C.bad : C.warn;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 16, paddingBottom: 4 }}>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={{ fontSize: 17, color: C.primary }}>‹ {t.tabCards}</Text>
        </Pressable>
        <Pressable onPress={onEdit} hitSlop={12}>
          <Text style={{ fontSize: 17, color: C.primary }}>{t.editCard}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={{ backgroundColor: card.color, borderRadius: 18, padding: 20, marginBottom: 22, minHeight: 150, justifyContent: 'space-between' }}>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 15, fontWeight: '600' }}>{card.bank}</Text>
          <View>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '700' }}>{money(card.balance)}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>
              {card.name} · {pct(a.utilization)} {t.of} {money(card.limit)}
            </Text>
          </View>
        </View>

        <Section title={t.recommendation}>
          <View style={{ padding: 16, gap: 10 }}>
            {recs.map((r, i) => (
              <Text key={i} style={s.body}>
                • {r}
              </Text>
            ))}
          </View>
        </Section>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          <View style={{ flex: 1 }}>
            <Button title={t.logPayment} onPress={() => sheets.open('payment', card, a.statementRemaining || a.preStatementAmount || null)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title={t.updateBalance} kind="plain" onPress={() => sheets.open('balance', card, card.balance)} />
          </View>
        </View>
        <View style={{ marginBottom: 22 }}>
          <Button title={t.enterStatement} kind="plain" onPress={() => sheets.open('statement', card)} />
        </View>

        <Section>
          <Row label={t.usage} value={pct(a.utilization)} valueColor={utilColor(a.utilization)} />
          <Row label={t.nextClose} value={`${fmtDate(a.nextStatement, lang)} (${relDay(a.nextStatement, today, t).toLowerCase()})`} />
          <Row label={t.idealReported} value={`${money(a.target)} – ${money(a.ceiling)}`} />
          <Row label={t.statementStatus} value={stmtValue} valueColor={stmtColor} />
          <Row label={t.dueDate} value={fmtDate(a.statementDue, lang)} />
          {card.apr != null ? <Row label="APR" value={`${card.apr}%`} /> : null}
          {card.introAprEnd ? <Row label="0% APR" value={fmtDate(fromISO(card.introAprEnd), lang)} /> : null}
          <Row label={t.autopay} value={card.autopay ? '✓' : '—'} last />
        </Section>

        <Section title={t.recentPayments}>
          {card.payments.length === 0 ? (
            <View style={{ padding: 16 }}>
              <Text style={{ color: C.sub }}>{t.noPayments}</Text>
            </View>
          ) : (
            [...card.payments]
              .reverse()
              .slice(0, 12)
              .map((p, i, arr) => (
                <Pressable
                  key={p.id}
                  onLongPress={async () => {
                    if (!(await confirmAsync(t.deletePayment, `${money(p.amount)} · ${p.date}`, t.deleteShort, t.cancel))) return;
                    ctx.update((d) => ({
                      ...d,
                      cards: d.cards.map((c) =>
                        c.id === card.id ? { ...c, balance: round2(c.balance + p.amount), payments: c.payments.filter((x) => x.id !== p.id) } : c,
                      ),
                    }));
                  }
                  }
                >
                  <Row label={fmtDate(fromISO(p.date), lang)} value={money(p.amount)} last={i === arr.length - 1} />
                </Pressable>
              ))
          )}
        </Section>
      </ScrollView>
      {sheets.element}
    </SafeAreaView>
  );
}

// ---------------- Formulario de tarjeta ----------------

export function CardForm({ ctx, cardId, onClose }: { ctx: Ctx; cardId: string | null; onClose: (deleted?: boolean) => void }) {
  const { data, t, today } = ctx;
  const existing = cardId ? data.cards.find((c) => c.id === cardId) : undefined;
  const str = (n: number | null | undefined) => (n == null ? '' : String(n));
  const [f, setF] = useState({
    bank: existing?.bank ?? '',
    name: existing?.name ?? '',
    limit: str(existing?.limit),
    balance: str(existing?.balance),
    statementDay: str(existing?.statementDay),
    nextOverride: existing?.nextStatementOverride ?? '',
    dueDay: str(existing?.dueDay),
    lastStatement: str(existing?.lastStatementBalance),
    lastPaid: false,
    apr: str(existing?.apr),
    intro: existing?.introAprEnd ?? '',
    autopay: existing?.autopay ?? false,
    color: existing?.color ?? CARD_COLORS[data.cards.length % CARD_COLORS.length],
  });
  const [tried, setTried] = useState(false);
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  const n = {
    limit: parseNum(f.limit),
    balance: f.balance === '' ? 0 : parseNum(f.balance),
    sd: parseInt(f.statementDay, 10),
    dd: parseInt(f.dueDay, 10),
    last: f.lastStatement === '' ? 0 : parseNum(f.lastStatement),
    apr: f.apr === '' ? null : parseNum(f.apr),
  };
  const err = {
    name: !f.name.trim(),
    limit: !(n.limit > 0),
    balance: !(n.balance >= 0),
    sd: !(n.sd >= 1 && n.sd <= 31),
    dd: !(n.dd >= 1 && n.dd <= 31),
    last: !(n.last >= 0),
    apr: n.apr !== null && !(n.apr >= 0),
    intro: f.intro !== '' && !isISO(f.intro),
    next: f.nextOverride !== '' && !isISO(f.nextOverride),
  };
  const ok = !Object.values(err).some(Boolean);

  const onSave = () => {
    setTried(true);
    if (!ok) {
      notify(t.required);
      return;
    }
    const iso = toISO(startOfDay(today));
    const prev = toISO(prevStatementDate(n.sd, today));
    ctx.update((d) => {
      if (existing) {
        const statementChanged = existing.lastStatementBalance !== round2(n.last) || existing.statementDay !== n.sd;
        const updated: Card = {
          ...existing,
          bank: f.bank.trim(),
          name: f.name.trim(),
          limit: n.limit,
          balance: round2(n.balance),
          balanceUpdated: existing.balance !== round2(n.balance) ? iso : existing.balanceUpdated,
          statementDay: n.sd,
          dueDay: n.dd,
          lastStatementBalance: round2(n.last),
          lastStatementDate: statementChanged ? prev : existing.lastStatementDate,
          apr: n.apr,
          introAprEnd: f.intro || null,
          autopay: f.autopay,
          color: f.color,
          nextStatementOverride: f.nextOverride || null,
        };
        return { ...d, cards: d.cards.map((c) => (c.id === existing.id ? updated : c)) };
      }
      const card: Card = {
        id: uid(),
        bank: f.bank.trim(),
        name: f.name.trim(),
        limit: n.limit,
        balance: round2(n.balance),
        balanceUpdated: iso,
        statementDay: n.sd,
        dueDay: n.dd,
        lastStatementBalance: round2(n.last),
        lastStatementDate: prev,
        // Si ya pagaste el último estado de cuenta, se registra como pagado sin mover el saldo actual.
        payments: f.lastPaid && n.last > 0 ? [{ id: uid(), date: iso, amount: round2(n.last) }] : [],
        apr: n.apr,
        introAprEnd: f.intro || null,
        autopay: f.autopay,
        color: f.color,
        nextStatementOverride: f.nextOverride || null,
      };
      return { ...d, cards: [...d.cards, card] };
    });
    onClose();
  };

  const onDelete = async () => {
    if (!(await confirmAsync(t.delete, t.deleteConfirm, t.deleteShort, t.cancel))) return;
    ctx.update((d) => ({ ...d, cards: d.cards.filter((c) => c.id !== cardId) }));
    onClose(true);
  };

  const e = (k: keyof typeof err) => tried && err[k];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <Pressable onPress={() => onClose()} hitSlop={12}>
          <Text style={{ fontSize: 17, color: C.primary }}>{t.cancel}</Text>
        </Pressable>
        <Text style={{ fontSize: 17, fontWeight: '600', color: C.text }}>{existing ? t.editCard : t.addCard}</Text>
        <Pressable onPress={onSave} hitSlop={12}>
          <Text style={{ fontSize: 17, color: C.primary, fontWeight: '700' }}>{t.save}</Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Section>
            <Field label={t.bank} value={f.bank} onChange={set('bank')} placeholder="Chase, Discover, PNC…" />
            <Field label={t.cardName} value={f.name} onChange={set('name')} placeholder="Freedom, Spend Wise…" error={e('name')} />
            <Field label={t.limit} value={f.limit} onChange={set('limit')} numeric placeholder="5000" error={e('limit')} />
            <Field label={t.balance} value={f.balance} onChange={set('balance')} numeric placeholder="0.00" error={e('balance')} last />
          </Section>
          <Section>
            <Field label={t.statementDay} value={f.statementDay} onChange={set('statementDay')} numeric placeholder="18" help={t.statementDayHelp} error={e('sd')} />
            <Field label={t.nextStatementExact} value={f.nextOverride} onChange={set('nextOverride')} placeholder="2026-12-18" help={t.nextStatementExactHelp} error={e('next')} />
            <Field label={t.dueDay} value={f.dueDay} onChange={set('dueDay')} numeric placeholder="12" help={t.dueDayHelp} error={e('dd')} last />
          </Section>
          <Section>
            <Field label={t.lastStatementBalance} value={f.lastStatement} onChange={set('lastStatement')} numeric placeholder="0.00" error={e('last')} last={!!existing} />
            {!existing ? <Toggle label={t.lastStatementPaid} value={f.lastPaid} onChange={set('lastPaid')} last /> : null}
          </Section>
          <Section>
            <Field label={t.apr} value={f.apr} onChange={set('apr')} numeric placeholder="25.74" error={e('apr')} />
            <Field label={t.introAprEnd} value={f.intro} onChange={set('intro')} placeholder="2027-06-13" error={e('intro')} />
            <Toggle label={t.autopay} value={f.autopay} onChange={set('autopay')} last />
          </Section>
          <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'center', marginBottom: 26 }}>
            {CARD_COLORS.map((c) => (
              <Pressable
                key={c}
                onPress={() => set('color')(c)}
                style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: f.color === c ? 3 : 0, borderColor: '#93C5FD' }}
              />
            ))}
          </View>
          {existing ? <Button title={t.delete} kind="danger" onPress={onDelete} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ---------------- Ajustes ----------------

export function SettingsScreen({ ctx, scheduledCount, onTestNotif }: { ctx: Ctx; scheduledCount: number; onTestNotif: () => void }) {
  const { data, t } = ctx;
  const st = data.settings;
  const [draft, setDraft] = useState({
    target: String(round2(st.targetPct * 100)),
    max: String(round2(st.maxPct * 100)),
    lead: String(st.leadDays),
    hour: String(st.reminderHour),
  });
  const commit = (patch: Partial<Settings>) => ctx.update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const onBlurNum = (key: keyof typeof draft, apply: (n: number) => Partial<Settings> | null) => () => {
    const n = parseNum(draft[key]);
    const patch = Number.isFinite(n) ? apply(n) : null;
    if (patch) commit(patch);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>{t.tabSettings}</Text>

      <Section title={t.strategy}>
        <NumField label={t.targetPct} value={draft.target} onChange={(v) => setDraft({ ...draft, target: v })} onBlur={onBlurNum('target', (n) => (n > 0 && n < 30 ? { targetPct: n / 100 } : null))} />
        <NumField label={t.maxPct} value={draft.max} onChange={(v) => setDraft({ ...draft, max: v })} onBlur={onBlurNum('max', (n) => (n > 0 && n <= 30 ? { maxPct: n / 100 } : null))} />
        <NumField label={t.leadDays} value={draft.lead} onChange={(v) => setDraft({ ...draft, lead: v })} onBlur={onBlurNum('lead', (n) => (n >= 1 && n <= 10 ? { leadDays: Math.round(n) } : null))} last />
      </Section>

      {isWeb ? (
        <Section title={t.calTitle}>
          <View style={{ padding: 16, gap: 12 }}>
            <Text style={{ fontSize: 15, color: C.sub, lineHeight: 21 }}>{t.calHelp}</Text>
            <NumField label={t.reminderHour} value={draft.hour} onChange={(v) => setDraft({ ...draft, hour: v })} onBlur={onBlurNum('hour', (n) => (n >= 0 && n <= 23 ? { reminderHour: Math.round(n) } : null))} last />
            <Button title={t.calButton} onPress={() => addToCalendar(ctx)} />
            {st.calendarAt ? <Text style={{ fontSize: 13, color: C.sub, textAlign: 'center' }}>{t.calAdded(fmtDate(fromISO(st.calendarAt), st.lang))}</Text> : null}
          </View>
        </Section>
      ) : (
        <Section title={t.reminders}>
          <Toggle label={t.notifications} value={st.notifications} onChange={(v) => commit({ notifications: v })} />
          <NumField label={t.reminderHour} value={draft.hour} onChange={(v) => setDraft({ ...draft, hour: v })} onBlur={onBlurNum('hour', (n) => (n >= 0 && n <= 23 ? { reminderHour: Math.round(n) } : null))} />
          <Row label={t.scheduled(scheduledCount)} value="" />
          <View style={{ padding: 12 }}>
            <Button title={t.testNotif} kind="plain" onPress={onTestNotif} />
          </View>
        </Section>
      )}

      <Section title={t.language}>
        <View style={{ flexDirection: 'row', padding: 12, gap: 10 }}>
          {(['es', 'en'] as const).map((l) => (
            <View key={l} style={{ flex: 1 }}>
              <Button title={l === 'es' ? 'Español' : 'English'} kind={st.lang === l ? 'primary' : 'plain'} onPress={() => commit({ lang: l })} />
            </View>
          ))}
        </View>
      </Section>

      <Section title={t.backup}>
        <View style={{ padding: 12, gap: 10 }}>
          <Button
            title={t.exportBackup}
            kind="plain"
            onPress={async () => {
              await Clipboard.setStringAsync(JSON.stringify(data));
              notify(t.exportDone);
            }}
          />
          <Button
            title={t.importBackup}
            kind="plain"
            onPress={async () => {
              try {
                const parsed = normalize(JSON.parse(await Clipboard.getStringAsync()));
                if (!parsed) throw new Error('bad');
                ctx.update(() => parsed);
                notify(t.importDone);
              } catch {
                notify(t.importFail);
              }
            }}
          />
          <Text style={{ fontSize: 13, color: C.sub, textAlign: 'center' }}>{t.privacy}</Text>
        </View>
      </Section>

      <Section title={t.howItWorks}>
        <View style={{ padding: 16 }}>
          <Text style={s.body}>{t.howText}</Text>
        </View>
      </Section>
    </ScrollView>
  );
}

function NumField({ label, value, onChange, onBlur, last }: { label: string; value: string; onChange: (v: string) => void; onBlur: () => void; last?: boolean }) {
  return (
    <View style={[s.row, !last && s.rowLine]}>
      <Text style={[s.rowLabel, { flex: 1, color: C.text, fontSize: 15 }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        onSubmitEditing={onBlur}
        keyboardType="decimal-pad"
        returnKeyType="done"
        style={{ fontSize: 17, color: C.primary, fontWeight: '600', width: 64, textAlign: 'right' }}
      />
    </View>
  );
}
