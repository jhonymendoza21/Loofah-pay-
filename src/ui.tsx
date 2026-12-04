import React from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View, ViewStyle } from 'react-native';

export const C = {
  bg: '#F2F2F7',
  card: '#FFFFFF',
  text: '#111827',
  sub: '#6B7280',
  line: '#E5E7EB',
  primary: '#1D4ED8',
  good: '#15803D',
  warn: '#B45309',
  bad: '#B91C1C',
  info: '#4B5563',
};

export const CARD_COLORS = ['#1D4ED8', '#0F766E', '#7C3AED', '#B45309', '#BE123C', '#334155'];

export function utilColor(u: number) {
  if (u < 0.1) return C.good;
  if (u < 0.3) return '#65A30D';
  if (u < 0.5) return C.warn;
  return C.bad;
}

export function Section({ title, children, style }: { title?: string; children: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[{ marginBottom: 22 }, style]}>
      {title ? <Text style={s.sectionTitle}>{title.toUpperCase()}</Text> : null}
      <View style={s.group}>{children}</View>
    </View>
  );
}

export function Row({ label, value, valueColor, last }: { label: string; value: string; valueColor?: string; last?: boolean }) {
  return (
    <View style={[s.row, !last && s.rowLine]}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={[s.rowValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

export function Field(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  help?: string;
  numeric?: boolean;
  placeholder?: string;
  error?: boolean;
  last?: boolean;
}) {
  return (
    <View style={[s.field, !props.last && s.rowLine]}>
      <Text style={[s.fieldLabel, props.error && { color: C.bad }]}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChange}
        keyboardType={props.numeric ? 'decimal-pad' : 'default'}
        placeholder={props.placeholder}
        placeholderTextColor="#9CA3AF"
        style={s.input}
        autoCorrect={false}
      />
      {props.help ? <Text style={s.help}>{props.help}</Text> : null}
    </View>
  );
}

export function Toggle({ label, value, onChange, last }: { label: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  return (
    <View style={[s.row, !last && s.rowLine]}>
      <Text style={[s.rowLabel, { flex: 1, color: C.text }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: C.primary }} />
    </View>
  );
}

export function Button({ title, onPress, kind = 'primary', small }: { title: string; onPress: () => void; kind?: 'primary' | 'plain' | 'danger'; small?: boolean }) {
  const bg = kind === 'primary' ? C.primary : kind === 'danger' ? '#FEE2E2' : '#E8EEFC';
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? C.bad : C.primary;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: pressed ? 0.7 : 1 }]}
      accessibilityRole="button"
    >
      <Text style={[s.btnText, small && { fontSize: 14 }, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Bar({ value, color }: { value: number; color: string }) {
  return (
    <View style={s.barBg}>
      <View style={[s.barFg, { width: `${Math.min(Math.max(value, 0.01), 1) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

export const s = StyleSheet.create({
  sectionTitle: { fontSize: 13, color: C.sub, marginLeft: 16, marginBottom: 6, letterSpacing: 0.3 },
  group: { backgroundColor: C.card, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 13, minHeight: 48 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  rowLabel: { fontSize: 16, color: C.sub },
  rowValue: { fontSize: 16, color: C.text, fontWeight: '600', flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  field: { paddingHorizontal: 16, paddingVertical: 10 },
  fieldLabel: { fontSize: 13, color: C.sub, marginBottom: 4 },
  input: { fontSize: 17, color: C.text, paddingVertical: 6 },
  help: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10 },
  btnText: { fontSize: 16, fontWeight: '600' },
  barBg: { height: 8, borderRadius: 4, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  barFg: { height: 8, borderRadius: 4 },
  h1: { fontSize: 34, fontWeight: '700', color: C.text, marginBottom: 14, marginTop: 6 },
  body: { fontSize: 15, color: C.text, lineHeight: 21 },
});
