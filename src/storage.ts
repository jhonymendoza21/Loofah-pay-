import AsyncStorage from '@react-native-async-storage/async-storage';
import { Card, DEFAULT_SETTINGS, Settings } from './logic';

const KEY = 'creditpay:v1';

export interface AppData {
  version: 1;
  cards: Card[];
  settings: Settings;
}

export const EMPTY: AppData = { version: 1, cards: [], settings: DEFAULT_SETTINGS };

export function normalize(raw: unknown): AppData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<AppData>;
  if (!Array.isArray(r.cards)) return null;
  const cards: Card[] = r.cards
    .filter((c) => c && typeof c === 'object' && typeof (c as Card).id === 'string')
    .map((c) => ({ ...DEFAULT_CARD, ...(c as Card) }));
  return { version: 1, cards, settings: { ...DEFAULT_SETTINGS, ...(r.settings ?? {}) } };
}

const DEFAULT_CARD: Omit<Card, 'id'> = {
      bank: '',
      name: '',
      limit: 0,
      balance: 0,
      balanceUpdated: '2026-01-01',
      statementDay: 1,
      dueDay: 25,
      lastStatementBalance: 0,
      lastStatementDate: null,
      payments: [],
      apr: null,
      introAprEnd: null,
      autopay: false,
      color: '#1F4E8C',
      nextStatementOverride: null,
};

export async function load(): Promise<AppData> {
  try {
    const s = await AsyncStorage.getItem(KEY);
    if (!s) return EMPTY;
    return normalize(JSON.parse(s)) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}

export async function save(data: AppData): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
}
