# Pulso

**Vida y reloj para tu mesa.** Reloj por jugador + contador de partida para juegos de cartas coleccionables, pensado para Commander (2 a 6 jugadores). Compatible con partidas de Magic: The Gathering; no está afiliada a Wizards of the Coast.
Web (PWA, funciona sin internet) y app Android / iOS con Capacitor, desde un solo código.

La fuente de verdad es [`ESPECIFICACION.md`](ESPECIFICACION.md); las capturas están en `MTG-Table-disenos.pdf`. Esos documentos usan el nombre provisional "MTG Table"; la app se llama **Pulso**.

## Nombre e identificador

| | |
|---|---|
| Nombre | Pulso |
| Subtítulo en tiendas | Vida y reloj para tu mesa |
| Servidor de torneos | `server/`: Cloudflare Worker con una sala (Durable Object) por torneo y otra por liga. Local: `npm install` y `npm run dev` en `server/`. Publicado como Worker `pulso-torneos` en `api.pulsotracker.com` (ver "Servidor de torneos") |
| Web | https://pulsotracker.com (Cloudflare, Worker `pulso`: build `npm run build`, salida `dist`; cada push a `main` publica) |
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
npx playwright test -c playwright.iphone.config.ts   # lo mismo con el motor de Safari (antes: npx playwright install webkit)
npm run build        # build de producción en dist/ (con service worker)
npm run preview      # sirve dist/
npm run cap:sync     # build + copia a android/ e ios/
npx cap open android # abre Android Studio
npx cap open ios     # abre Xcode (solo en macOS)
```

## Estructura

```
src/
  app/          rutas: /nueva, /mesa, /jugador/:id, /menu, /partidas, /torneos, /torneo/:id, /entrar/:id, /resultados/:id, /liga/:id
  state/        store Zustand, adaptador de storage (localStorage / Preferences), wake lock, vibración, orientación
  logic/        funciones puras con tests: clock.ts (§6), turns.ts, counters.ts, history.ts (deshacer, historial, partida terminada), dice.ts (§9), shake.ts, layout.ts (§8), game.ts
  components/   PlayerTile (large | normal | compact | tablet | wide), SeatGrid, LayoutPicker, CenterHub, Chips, HoldButton, Controls, DieFace
  screens/      NewGame, Table, PlayerPanel, Menu, Records
  styles/       tokens.css (§4), global.css
e2e/            pruebas de Playwright
server/         servidor de torneos (usa src/logic/live.ts, league.ts y tournament.ts)
```

## Servidor de torneos

`npm run dev` no usa el servidor público: sin `VITE_API_URL` no ofrece conectar mesas ni buscar resultados. En local:

```bash
cd server && npm install && npm run dev                 # http://localhost:8787
VITE_API_URL=http://localhost:8787 npm run dev          # la app, en otra terminal
```

Publicarlo (una vez), en este orden:

```bash
cd server
npx wrangler login                    # abre el navegador; autoriza la cuenta de Cloudflare
npm run deploy                        # crea api.pulsotracker.com y admin.pulsotracker.com
```

La web y la app lo usan por `.env.production` (`VITE_API_URL`). Después de cambiar algo en `server/` o en la lógica compartida: `npm run deploy` en `server/` **antes** de publicar la web.

**Administrar torneos:** https://admin.pulsotracker.com. Con la contraseña se busca un torneo o una liga por su ID y se puede ocultar, quitar un nombre o borrarlo. La contraseña (14 caracteres o más) se pone o se cambia con doble clic en `server/poner-clave.cmd`. En local: `npm run dev:admin`.

- Sin cuentas. El organizador tiene un código privado de 24 caracteres y los jugadores uno de 14; el servidor guarda solo el hash del código privado y de la clave de cada teléfono.
- El organizador edita en su teléfono y el servidor acepta el cambio solo si parte de la última versión; si no, la app junta los cambios (`mergeTournament`) y reintenta. Los resultados se juntan mesa por mesa.
- Un solo teléfono lleva cada mesa. Su partida se respalda al cambiar de turno y cada 30 s.
- A los 90 días sin cambios se borran partidas y teléfonos; los resultados quedan. `npm run dev:expire` lo prueba con 3 segundos.
- Plan gratuito de Cloudflare: 100.000 peticiones y 13.000 GB-s al día. Si se superan, el servidor falla hasta las 00:00 UTC y las mesas envían el resultado después.

## Decisiones abiertas (§16): valores usados

| Tema | Decisión |
|---|---|
| Reloj en 0 (Banco y Por turno) | Avisa al quedar 1 minuto y al cruzar 0 (vibración y sonido, cada uno se puede apagar) y sigue en negativo, en rojo. No elimina a nadie. |
| Bono al recibir turno | Se quitó (cambio pedido después de probar en partidas reales). El banco solo baja mientras corre. |
| Vida ≤ 0, veneno 10, daño de comandante 21 | El jugador queda **eliminado**: su cuadro se apaga y su reloj no corre. Se puede cambiar a mano en su panel. |
| Mantener presionado | ±10 a los 500 ms y luego cada 500 ms. Si se suelta antes de 500 ms cuenta como toque (±1). |
| Tablet con 5 o 6 jugadores | Mismo cuadro de tablet con columna lateral; si el cuadro es angosto, −/+ van debajo de la vida y la columna se afina. |

## Otras decisiones tomadas al implementar

- **Fondo teñido:** se usa la fórmula de §4 (`round(c × 0.16 + base × 0.84)`). Para el azul da `rgb(34, 43, 64)`; el ejemplo del MD dice `66`, que no sale de la fórmula.
- **Zona táctil del reloj = todo el cuadro** (cambio pedido después de la spec): tocar cualquier parte del cuadro corre o pausa su reloj, en teléfono y en tablet. Solo quedan fuera los botones −/+ (y la fila que los contiene, para evitar toques por error) y "Contadores y maná". Esto reemplaza lo de §8, donde en tablet solo la columna derecha era la zona del reloj.
- **Tablet:** se detecta por viewport (lado corto ≥ 700 px y horizontal). Una tablet en vertical usa el layout de teléfono.
- **Columna lateral de tablet hacia el centro (cambio pedido después de la spec):** la columna con reloj, daño de comandante y contadores mira al centro de la pantalla, así las dos filas quedan como un reflejo. Los cuadros de la mitad izquierda la tienen a la derecha en pantalla, los de la derecha a la izquierda y los de la columna del medio (6 jugadores) a la derecha. Un cuadro que ocupa todo el ancho (2 jugadores, el de arriba con 3) la deja a la derecha de su dueño.
- **Distribución (cambio pedido después de la spec):** en el teléfono, por defecto los jugadores se sientan en los **lados largos** ("A los lados"): los cuadros se giran 90° y quedan anchos, como en Lifetap. Con 5 y 6 jugadores va uno arriba (y uno abajo con 6) y el resto a los lados. La distribución de §8 sigue disponible como "Arriba y abajo". Se elige en Nueva partida y se puede cambiar en plena partida desde el Menú. Con 2 jugadores y en tablet no hay que elegir: los lados largos ya son arriba y abajo. Cada asiento se gira por separado dentro de una cuadrícula (`SeatGrid`); los girados 90° usan unidades de contenedor (`cqh`/`cqw`) para cambiar ancho por alto.
- **Color del jugador siempre puesto (cambio pedido):** el fondo de cada cuadro siempre lleva el tinte de su color, para reconocer a cada jugador aunque nadie ponga nombres. El reloj que corre se marca con el **borde encendido** (color pleno y brillo). En el panel, las filas de daño de comandante también llevan el color de cada rival.
- **Cambio de vida reciente (como Lifetap):** junto a la vida aparece cuánto se sumó o restó (`+3`, `−5`); se acumula mientras siguen los toques y se desvanece 2 s después del último. También en el encabezado del panel.
- **Deshacer (cambio pedido):** botón en el centro de la mesa y en el panel. Revierte el último cambio de vida, contadores, maná, tokens, marcas o ronda; los toques seguidos sobre lo mismo (menos de 2 s entre uno y otro) son un solo cambio. No toca los relojes. Hasta 50 pasos, solo en memoria: al cerrar la app se pierden.
- **Historial de vida (cambio pedido):** en el panel, `40 → 37 −3` con la ronda y la duración. Solo dice de quién fue el daño cuando es de comandante, porque es lo único que la app sabe.
- **Eliminados (cambio pedido):** se calcula de la vida, el veneno y el daño de comandante, así que corregir el número (o deshacer) revive al jugador. En el panel se puede marcar a mano (se rindió) o desmarcar (una carta le permite seguir). Cuando queda uno, se paran los relojes y a los 1,5 s se propone guardar la partida; "Seguir jugando" lo quita.
- **Monarca e iniciativa (cambio pedido):** se ponen en juego desde el panel. Desde entonces cada cuadro muestra la marca y un toque se la lleva.
- **Turnos y rondas (cambio pedido):** no hay botón de pasar turno. El turno se cuenta cuando el reloj pasa al **siguiente** jugador de la mesa que sigue en juego; pasar a otro es responder y no cuenta. Límite conocido: si el que responde es justo el siguiente (siempre, con 2 jugadores), cuenta como turno; la ronda se corrige en el Menú. Sin reloj, la ronda se avanza tocándola en la mesa.
- **Sorteo de quién empieza (cambio pedido):** una luz recorre los cuadros hasta el elegido (con `crypto`, como los dados). No obliga: el primer reloj que se toca es el primer turno.
- **Nombres por defecto = color (cambio pedido):** "Azul", "Ámbar"… Si no se escribe un nombre propio, cambia junto con el color.
- **12 colores (cambio pedido):** los 6 de la spec más rojo, celeste, lima, fucsia, marrón y blanco. Los asientos por defecto siguen usando los 6 primeros.
- **Tamaño de la vida (cambio pedido):** Normal, Grande o Máxima, desde el Menú. Con las dos últimas el número llena el hueco libre de cada cuadro (unidades de contenedor) según cuántas cifras tenga. En Normal se achica solo si no cabe (3 cifras con 6 jugadores en un teléfono chico).
- **Varios dados y sacudir (cambio pedido):** de 1 a 6 a la vez, con la suma. Sacudir lanza el último dado, solo con el Menú abierto, y viene apagado.
- **Partidas guardadas (cambio pedido):** solo en el dispositivo, las últimas 200. Se guardan al elegir ganador en "Terminar partida", al quedar uno en pie o al empezar otra.
- **Ligas (cambio pedido):** `/liga/:id`. Varios torneos suman en una tabla; las reglas las elige quien la crea (puntos del torneo o fijos por puesto, asistencia, mejores N, desempate, final por puntos o con mesa final). Viven en el servidor, sin conexión permanente (`/l/:id`).
  - Códigos: el ID solo permite mirar; ID + 10 caracteres, sumar torneos y cambiar los propios; ID + 20, todo.
  - Un torneo ligado se envía al terminar (o al volver la conexión) y otra vez si se corrige. Lógica en `src/logic/league.ts`, guardado aparte (`pulso-ligas`).
  - Las personas se reconocen por el nombre, sin distinguir mayúsculas; quien creó la liga puede unir dos nombres.
- **Lector de QR (cambio pedido):** `src/components/Scanner.tsx`, con `jsqr` (se descarga al abrirlo). Solo abre códigos de Pulso. El código escrito queda como respaldo.
- **Enlaces en Android (cambio pedido):** los QR de `/entrar/`, `/resultados/` y `/liga/` abren la app si está instalada. Lo autoriza `public/.well-known/assetlinks.json`, que debe tener la huella de cada firma (ver `store/play/README.md`, prueba interna).
- **Torneos, etapa 1 (cambio pedido):** `/torneos`, en un solo dispositivo y sin servidor; el organizador anota los resultados. Lógica en `src/logic/tournament.ts`, guardado aparte (`pulso-torneos`).
  - Mesas: `ceil(n / 4)`, lo más parejas posible (9 → 3-3-3, 10 → 4-3-3, 5 → 3-2). Primera ronda al azar; después por puntaje. Antes de empezar cada ronda se puede mover, intercambiar o retirar jugadores.
  - Reglas editables: rondas, puntos por puesto, empates en la mesa, igualdad en la tabla y tiempo. El tiempo es solo informativo hasta la etapa 2 (mesas conectadas).
  - Al empezar queda cerrada la lista. Los retirados conservan sus puntos. Los resultados se pueden corregir, también los de rondas anteriores.
  - Cada torneo tiene un código de 8 caracteres. Exporta `.csv` con el separador que espera Excel según el idioma del equipo; en la app, con "Compartir".
- **Datos guardados, versión 2:** `migrate` en `store.ts` completa las partidas de la versión 1 y cambia "Jugador N" por el color.
- **Panel:** el daño de comandante va primero; después contadores, maná y tokens.
- **Encabezado fijo:** el botón "‹ Mesa" se queda arriba al bajar por el panel, el menú y Nueva partida.
- **Botón atrás de Android** (`@capacitor/app`): cierra la hoja abierta; si no hay, vuelve a la mesa desde el panel, el menú o Nueva partida; en la mesa minimiza la app en vez de cerrarla.
- **Tiempo en Nueva partida:** un toque cambia 1 minuto; mantener presionado, 5 cada medio segundo. Mínimo 1 minuto.
- **Chips:** el `+N` se calcula midiendo el ancho real de los chips.
- **Botones −/+ del panel** (contadores, maná, daño, tokens): un toque = 1 paso, sin repetición al mantener (la spec solo la pide en la mesa). Se desactivan en el límite.
- **Colores sin repetir:** en "Editar", los colores de los otros jugadores activos aparecen desactivados. Si se elige uno que tenía un asiento no usado, se intercambian.
- **Reordenar:** se arrastra desde la fila (número, punto, nombre). Con teclado: foco en la fila y flechas ↑/↓.
- **Volver desde Nueva partida:** si hay una partida en curso se muestra "‹ Mesa" arriba, para poder cancelar sin empezar otra.
- **Confirmaciones y hojas** (editar jugador, agregar/editar token, "¿Terminar la partida actual?") usan hojas propias, no `window.confirm`.
- **Antes del primer tiro**, la figura del dado muestra "–" (solo en los dados planos).
- **Dados en 3D (cambio pedido después de la spec):** en el Menú los dados son poliedros 3D (Three.js, `src/dice3d/`) sobre una mesa vista desde arriba, un poco inclinada, con luz desde arriba y sombra. Entran rodando y rebotando hasta quedar apoyados con el resultado en la cara de arriba, que es la más iluminada. El d4 se lee como los reales: cada punta tiene su número y el resultado es el de la punta de arriba. La moneda se lanza al aire girando y cae en Cara o Cruz. El d100 son dos d10 (decenas 00–90 + unidades 0–9; 00 + 0 = 100). El resultado se decide antes de la animación (igual que antes, con `crypto`), y la animación solo termina en esa cara. Con "reducir movimiento" la tirada es corta y tranquila, sin rebotes. Three.js va en un chunk aparte que se carga al abrir el Menú. Si los dados en 3D no arrancan (sin WebGL, no se pudieron cargar o fallaron al iniciar), se usan los dados planos de antes y se avisa debajo de los dados por qué. Tocar la mesa de los dados vuelve a lanzar el último.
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
