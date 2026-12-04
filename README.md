# Smart Pay

Una app móvil independiente, en inglés (con opción de español en Settings), para Android y iPhone. Te dice **cuándo** y **cuánto** pagar en cada tarjeta de crédito para cuidar tu historial de pagos y mantener bajo el uso de crédito (utilization).

- Funciona sin internet, sin IA y sin suscripciones.
- Tus datos se guardan solo en el teléfono.
- Los recordatorios los programa el sistema del teléfono, así que llegan aunque la app esté cerrada.
- Está hecha con React Native + Expo SDK 58 y es TypeScript.

---

## Qué calcula

Para cada tarjeta:

| Cálculo | Regla |
|---|---|
| Próximo corte | El día de corte que configuras. Si el mes es más corto, usa el último día del mes. También puedes poner la fecha exacta que muestra tu banco. |
| Fecha límite de pago | El primer "día de pago" después del corte. |
| Pago del estado de cuenta | Saldo del estado de cuenta menos los pagos que registraste después del corte. |
| Saldo ideal a reportar | 2% del límite (se puede cambiar en Settings). |
| Pago antes del corte | Solo si el saldo pasa del 5% del límite. Calcula cuánto pagar para que quede el 2%, descontando el pago del estado de cuenta si vence antes del corte. |
| Fecha para pagar antes del corte | 3 días antes del corte. Si cae en fin de semana, se mueve al viernes. |
| Tasa intro 0% | Te avisa 60 días antes de que termine. |

**Avisos que programa:** 4 días antes de cada corte, el día después del corte (para que captures el estado de cuenta), y 5 días y 1 día antes de cada fecha límite. Cubre los próximos dos ciclos de cada tarjeta.

> La app no se conecta a tu banco. Eso es a propósito, para que funcione sin internet y tus datos no salgan del teléfono. Actualiza el saldo cuando quieras y captura el estado de cuenta después de cada corte (la app te lo recuerda).

---

## Instalar en iPhone (gratis, sin App Store)

Smart Pay se instala desde Safari como app de pantalla de inicio:

1. En el iPhone, abre **https://jhonymendoza21.github.io/Loofah-pay-/** en **Safari**.
2. Toca **Compartir** (el cuadro con la flecha) → **Agregar a inicio** → **Agregar**.
3. Abre Smart Pay desde su ícono: se ve en pantalla completa, funciona sin internet y guarda tus datos en el teléfono.
4. Agrega tus tarjetas y toca **Add reminders to Calendar** → **Agregar todo**. Así recibes alertas del Calendario antes de cada corte y fecha de pago, aunque la app esté cerrada. Las alertas se repiten cada mes.

**Requisitos (una sola vez, en GitHub):**
- El repositorio debe ser **público** para que GitHub Pages funcione en una cuenta gratis: Settings → General → Danger Zone → Change visibility → Public. El código no contiene datos tuyos; tus tarjetas viven solo en tu teléfono.
- Activa Pages: Settings → Pages → Source: **GitHub Actions**.
- Después de eso, cada cambio que se suba se publica solo (workflow "iPhone web app").

**Si cambias tus tarjetas** (día de corte, día de pago, límite), la app te pide actualizar los recordatorios: borra los eventos viejos de Smart Pay en Calendario y vuelve a agregarlos.

## Instalar en Android (APK)

### Opción A: con GitHub (sin instalar nada en tu computadora)
1. Crea una cuenta gratis en github.com.
2. Crea un repositorio nuevo, **privado**, llamado `pago-inteligente`.
3. Descomprime el ZIP y sube **todo el contenido** con "Add file → Upload files". Incluye las carpetas `.github`, `assets`, `credentials`, `src` y `tests`. Si el navegador no te deja subir carpetas que empiezan con punto, sube los archivos con GitHub Desktop.
4. Ve a la pestaña **Actions**. La compilación arranca sola y tarda unos 15 minutos.
5. Cuando termine, entra a **Releases** desde el teléfono, descarga `SmartPay.apk` y ábrelo.
6. Si Android pregunta, permite "Instalar apps de fuentes desconocidas" para tu navegador.
7. Abre la app y acepta las notificaciones.

El APK se compila a mano: Actions → **Android APK** → Run workflow. Necesita el secreto `KEYSTORE_BASE64` (la llave de firma en base64) en Settings → Secrets and variables → Actions. Usa siempre la misma llave para que cada APK nuevo se instale encima del anterior sin perder datos.

### Opción B: con Expo EAS (necesitas Node.js en una computadora)
```bash
npm install
npx eas-cli@latest login        # cuenta gratis en expo.dev
npx eas-cli@latest build -p android --profile personal
```
Al terminar, EAS te da un enlace y un código QR. Ábrelo en el teléfono para descargar el APK.

---

## Instalar en iPhone

Apple no permite instalar apps propias sin pasar por sus herramientas. Estas son las opciones reales:

| Opción | Costo | Cuánto dura instalada | Necesitas |
|---|---|---|---|
| **EAS + distribución interna (ad hoc)**, recomendada | $99 USD al año (Apple Developer Program) | Hasta 1 año; luego recompilas | Cualquier computadora con Node.js (no hace falta Mac) |
| **EAS + TestFlight** | $99 USD al año | 90 días por cada compilación | Igual que arriba, más la app TestFlight |
| **Xcode con Apple ID gratis** | Gratis | 7 días; luego hay que reinstalar desde la Mac | Una Mac con Xcode |

### Recomendado: distribución interna con EAS
1. Inscríbete en el Apple Developer Program en developer.apple.com/programs. Cuesta $99 al año y la aprobación tarda de 1 a 2 días.
2. En la computadora:
   ```bash
   npm install
   npx eas-cli@latest login
   npx eas-cli@latest device:create    # te da un enlace: ábrelo en tu iPhone para registrarlo
   npx eas-cli@latest build -p ios --profile personal
   ```
   EAS te pide tu Apple ID y crea los certificados por ti.
3. Abre en el iPhone el enlace que te da EAS y toca **Instalar**.
4. En el iPhone, ve a Ajustes → Privacidad y seguridad y activa el **Modo de desarrollador**. Reinicia el teléfono.

### Con TestFlight
```bash
npx eas-cli@latest build -p ios --profile production
npx eas-cli@latest submit -p ios --latest
```
Después, instala la app **TestFlight** desde el App Store. Tu app va a aparecer ahí en unos minutos. Cada compilación dura 90 días.

> Si `com.pagointeligente.app` ya está ocupado en Apple, cambia `ios.bundleIdentifier` en `app.json` por algo único, por ejemplo `com.tunombre.pagointeligente`.

---

## Primer uso
1. **Cards → + Add card.** Llena el límite, el saldo actual, el día de corte, el día de pago y el saldo del último estado de cuenta. Si ya lo pagaste, activa "I already paid that statement in full".
2. La pantalla **Today** te muestra qué pagar, cuánto y antes de qué fecha.
3. Cuando pagues en tu banco, toca **Pay** o **Log payment** en la app para que actualice los cálculos.
4. Después de cada corte, la app te avisa para que captures el saldo del estado de cuenta.
5. En **Settings → Copy backup** guardas tus datos como texto. Si desinstalas la app, puedes restaurarlos.

---

## Para desarrolladores
```bash
npm install
npm test            # pruebas de la lógica de fechas y montos
npm run typecheck
npx expo start      # desarrollo; las notificaciones necesitan una development build
```
- `src/logic.ts`: el motor de cálculo. Es puro y tiene pruebas.
- `src/notifications.ts`: los recordatorios locales con expo-notifications.
- `src/storage.ts`: el guardado permanente con AsyncStorage.
- `src/screens.tsx` y `App.tsx`: la interfaz.

Esta app da información general y no sustituye la asesoría financiera profesional.
