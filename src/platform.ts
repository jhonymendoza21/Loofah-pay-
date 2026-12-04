// Diferencias entre la app nativa y la versión web instalada en iPhone.
import { Alert, Platform } from 'react-native';

export const isWeb = Platform.OS === 'web';

export function notify(message: string) {
  if (isWeb) window.alert(message);
  else Alert.alert(message);
}

export function confirmAsync(title: string, message: string, okLabel: string, cancelLabel: string): Promise<boolean> {
  if (isWeb) return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      { text: okLabel, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** ¿Está abierta desde el ícono de la pantalla de inicio? */
export function isStandalone(): boolean {
  if (!isWeb) return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

export function isAppleMobile(): boolean {
  if (!isWeb) return Platform.OS === 'ios';
  const ua = window.navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && window.navigator.maxTouchPoints > 1);
}

/** Abre el archivo .ics: Safari muestra los eventos con el botón "Agregar todo". */
export function openCalendarFile(ics: string, filename: string) {
  if (!isWeb) return;
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  if (!isAppleMobile()) a.download = filename; // en computadoras, se descarga el archivo
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
