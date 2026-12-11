# Pulso

**Vida y reloj para tu mesa.** Reloj por jugador + contador de partida para juegos de cartas coleccionables, pensado para Commander (2 a 6 jugadores). Compatible con partidas de Magic: The Gathering; no está afiliada a Wizards of the Coast.
Web (PWA, funciona sin internet) y app Android / iOS con Capacitor, desde un solo código.

La fuente de verdad es [`ESPECIFICACION.md`](ESPECIFICACION.md); las capturas están en `MTG-Table-disenos.pdf`. Esos documentos usan el nombre provisional "MTG Table"; la app se llama **Pulso**.

## Nombre e identificador

| | |
|---|---|
| Nombre | Pulso |
| Subtítulo en tiendas | Vida y reloj para tu mesa |
| Web | https://pulsotracker.com (Cloudflare Pages: build `npm run build`, salida `dist`; cada push a `main` publica) |
| Identificador (Android `applicationId` / iOS Bundle ID) | `com.angelzxz1.pulso` — **no cambiarlo** después de la primera subida a las tiendas |

No usar "Magic", "MTG" ni otras marcas de Wizards of the Coast en el nombre ni en el ícono.

## Stack

React + TypeScript + Vite · Zustand con `persist` · `vite-plugin-pwa` · Capacitor ·
Vitest (lógica) · Playwright (flujo web). Fuentes Inter y Space Grotesk empaquetadas con `@fontsource`.

## Comandos

```bash
npm install
npm run dev          # servidor de desarrollo
npm test             # pruebas de lógica (Vitest)
npm run e2e          # flujo web (Playwright; la primera vez: npx playwright install chromium)
npm run build        # build de producción en dist/ (con service worker)
npm run preview      # sirve dist/
npm run cap:sync     # build + copia a android/ e ios/
npx cap open android # abre Android Studio
npx cap open ios     # abre Xcode (solo en macOS)
```

## Estructura

```
src/
  app/          rutas: /nueva, /mesa, /jugador/:id, /menu
  state/        store Zustand, adaptador de storage (localStorage / Preferences), wake lock, vibración, orientación
  logic/        funciones puras con tests: clock.ts (§6), counters.ts, dice.ts (§9), layout.ts (§8), game.ts
  components/   PlayerTile (large | normal | compact | tablet), CenterHub, Chips, HoldButton, Controls, DieFace
  screens/      NewGame, Table, PlayerPanel, Menu
  styles/       tokens.css (§4), global.css
e2e/            pruebas de Playwright
```

## Decisiones abiertas (§16): valores usados

| Tema | Decisión |
|---|---|
| Reloj en 0 (Banco y Por turno) | Vibra una vez al cruzar 0 y sigue en negativo, en rojo. No elimina a nadie. |
| Cuándo se da el bono | Solo cuando el reloj pasa de otro jugador a este (también si el anterior estaba en pausa). No al reanudar el propio. El primer arranque de la partida no da bono. |
| Vida ≤ 0, veneno 10, daño de comandante 21 | Solo se ven los números. Sin pantalla de derrota. |
| Mantener presionado | ±10 a los 500 ms y luego cada 500 ms. Si se suelta antes de 500 ms cuenta como toque (±1). |
| Tablet con 5 o 6 jugadores | Cuadros compactos sin columna derecha. |

## Otras decisiones tomadas al implementar

- **Fondo teñido:** se usa la fórmula de §4 (`round(c × 0.16 + base × 0.84)`). Para el azul da `rgb(34, 43, 64)`; el ejemplo del MD dice `66`, que no sale de la fórmula.
- **Zona táctil del reloj = todo el cuadro** (cambio pedido después de la spec): tocar cualquier parte del cuadro corre o pausa su reloj, en teléfono y en tablet. Solo quedan fuera los botones −/+ (y la fila que los contiene, para evitar toques por error) y "Contadores y maná". Esto reemplaza lo de §8, donde en tablet solo la columna derecha era la zona del reloj.
- **Tablet:** se detecta por viewport (lado corto ≥ 700 px y horizontal). Una tablet en vertical usa el layout de teléfono.
- **Fila de arriba:** se gira el contenedor de la fila 180° y su orden del DOM se invierte, para que en pantalla quede izq → der como en la tabla de §8.
- **Chips:** el `+N` se calcula midiendo el ancho real de los chips.
- **Botones −/+ del panel** (contadores, maná, daño, tokens): un toque = 1 paso, sin repetición al mantener (la spec solo la pide en la mesa). Se desactivan en el límite.
- **Colores sin repetir:** en "Editar", los colores de los otros jugadores activos aparecen desactivados. Si se elige uno que tenía un asiento no usado, se intercambian.
- **Reordenar:** se arrastra desde la fila (número, punto, nombre). Con teclado: foco en la fila y flechas ↑/↓.
- **Volver desde Nueva partida:** si hay una partida en curso se muestra "‹ Mesa" arriba, para poder cancelar sin empezar otra.
- **Confirmaciones y hojas** (editar jugador, agregar/editar token, "¿Terminar la partida actual?") usan hojas propias, no `window.confirm`.
- **Antes del primer tiro**, la figura del dado muestra "–".
- **Wake lock:** activo en Mesa, Panel y Menú (los tres son la partida en curso; la Mesa queda "debajo"). En web se vuelve a pedir al volver a la pestaña.
- **Orientación:** en nativo se bloquea con `@capacitor/screen-orientation` (vertical en teléfono, horizontal en tablet). En web solo se intenta; los navegadores solo lo permiten en pantalla completa o instalada.

## Íconos y splash nativos

Las imágenes de origen están en `assets/` (`icon-only.png` 1024×1024, `splash.png` y `splash-dark.png` 2732×2732, fondo `#0E0F11`; `icon.svg` es el diseño). Para regenerarlos en `android/` e `ios/`:

```bash
npx @capacitor/assets generate --iconBackgroundColor "#0E0F11" --iconBackgroundColorDark "#0E0F11" --splashBackgroundColor "#0E0F11" --splashBackgroundColorDark "#0E0F11"
```

## Android

Probado en emulador (Pixel 7, Android 16): arranque, Nueva partida, reloj, vida, persistencia tras cerrar la app a la fuerza y pantalla siempre encendida (`KEEP_SCREEN_ON`, con `@capacitor-community/keep-awake` 8 sobre Capacitor 9).

El tema nativo (`android/app/src/main/res/values/styles.xml`) es oscuro: pantalla de carga, fondo y barras del sistema en `#0E0F11` con íconos claros.

```bash
# Requiere JAVA_HOME (p. ej. el JBR de Android Studio) y ANDROID_HOME (SDK)
npm run cap:sync
cd android && ./gradlew assembleDebug     # APK en android/app/build/outputs/apk/debug/
npx cap run android                       # compila e instala en el emulador o teléfono conectado
```

### Release para Google Play

```bash
npm run android:release   # .aab firmado en android/app/build/outputs/bundle/release/
npm run android:apk       # APK firmado de release (para probar en un dispositivo)
npm run store:assets      # regenera ícono, gráfico destacado y capturas en store/play/
```

- La versión sale de `package.json` (`version`); `versionCode` = MAYOR·10000 + MENOR·100 + PARCHE.
- La firma usa `android/keystore.properties` + `android/pulso-upload.jks`, **fuera de Git: hay que respaldarlos**.
- Textos de la ficha, gráficos y respuestas de Play Console: [`store/play/README.md`](store/play/README.md).
- Política de privacidad: `public/privacidad.html`, publicada en https://pulsotracker.com/privacidad.

## Pendiente

- **iOS:** la carpeta `ios/` existe, pero `cap sync ios` necesita macOS (en Windows falla al crear symlinks). En una Mac: `npm run cap:sync && npx cap open ios`.
