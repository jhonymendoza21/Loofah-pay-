import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { AppData, EMPTY, load, save } from './src/storage';
import { STRINGS } from './src/i18n';
import { ensurePermission, rescheduleAll, sendTest } from './src/notifications';
import { CardDetail, CardForm, CardsScreen, Ctx, SettingsScreen, TodayScreen } from './src/screens';
import { C } from './src/ui';
import { startOfDay } from './src/logic';

type Tab = 'today' | 'cards' | 'settings';

export default function App() {
  const [data, setData] = useState<AppData>(EMPTY);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [today, setToday] = useState(() => startOfDay(new Date()));
  const [detailId, setDetailId] = useState<string | null>(null);
  const [form, setForm] = useState<{ id: string | null } | null>(null);
  const [scheduled, setScheduled] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    load().then((d) => {
      setData(d);
      setReady(true);
    });
    ensurePermission().catch(() => {});
  }, []);

  // Recalcula "hoy" cuando la app vuelve al frente.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setToday(startOfDay(new Date()));
    });
    return () => sub.remove();
  }, []);

  // Guarda y reprograma avisos cada vez que cambian los datos.
  useEffect(() => {
    if (!ready) return;
    if (!first.current) save(data).catch(() => {});
    first.current = false;
    rescheduleAll(data.cards, data.settings)
      .then(setScheduled)
      .catch(() => setScheduled(0));
  }, [data, ready, today]);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setData((d) => fn(d));
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  }, []);

  const t = STRINGS[data.settings.lang];
  const ctx: Ctx = { data, t, today, update };

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>
        <ActivityIndicator />
      </View>
    );
  }

  const openAdd = () => setForm({ id: null });
  const onTestNotif = async () => {
    const ok = await ensurePermission();
    if (!ok) {
      Alert.alert(t.notifDenied);
      return;
    }
    await sendTest(t.testNotifBody, t.appName);
    setScheduled(await rescheduleAll(data.cards, data.settings));
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
        <View style={{ flex: 1 }}>
          {tab === 'today' && <TodayScreen ctx={ctx} onAdd={openAdd} onOpenCard={setDetailId} />}
          {tab === 'cards' && <CardsScreen ctx={ctx} onAdd={openAdd} onOpenCard={setDetailId} />}
          {tab === 'settings' && <SettingsScreen ctx={ctx} scheduledCount={scheduled} onTestNotif={onTestNotif} />}
        </View>
      </SafeAreaView>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: 'rgba(249,249,249,0.98)', borderTopWidth: 0.5, borderColor: '#D1D5DB' }}>
        <View style={{ flexDirection: 'row' }}>
          {(
            [
              ['today', '◉', t.tabToday],
              ['cards', '▭', t.tabCards],
              ['settings', '⚙︎', t.tabSettings],
            ] as const
          ).map(([key, icon, label]) => {
            const active = tab === key;
            return (
              <Pressable key={key} onPress={() => setTab(key)} style={{ flex: 1, alignItems: 'center', paddingTop: 8, paddingBottom: 6 }} accessibilityRole="tab" accessibilityState={{ selected: active }}>
                <Text style={{ fontSize: 20, color: active ? C.primary : '#9CA3AF' }}>{icon}</Text>
                <Text style={{ fontSize: 11, marginTop: 2, color: active ? C.primary : '#6B7280', fontWeight: active ? '600' : '400' }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>

      <Modal visible={!!detailId} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setDetailId(null)}>
        <SafeAreaProvider>
          {detailId ? (
            <CardDetail ctx={ctx} cardId={detailId} onClose={() => setDetailId(null)} onEdit={() => setForm({ id: detailId })} />
          ) : null}
          <Modal visible={!!form && !!detailId} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setForm(null)}>
            <SafeAreaProvider>
              {form && detailId ? (
                <CardForm
                  ctx={ctx}
                  cardId={form.id}
                  onClose={(deleted) => {
                    setForm(null);
                    if (deleted) setDetailId(null);
                  }}
                />
              ) : null}
            </SafeAreaProvider>
          </Modal>
        </SafeAreaProvider>
      </Modal>

      <Modal visible={!!form && !detailId} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setForm(null)}>
        <SafeAreaProvider>{form && !detailId ? <CardForm ctx={ctx} cardId={form.id} onClose={() => setForm(null)} /> : null}</SafeAreaProvider>
      </Modal>
    </SafeAreaProvider>
  );
}
