# MTG Table: especificación para implementar

> **Para Claude Code:** este archivo y `MTG-Table-disenos.pdf` son la fuente de verdad. El PDF muestra cómo se ve cada pantalla. Este MD dice cómo funciona todo. Si se contradicen, **manda este MD**. No agregues funciones que no estén aquí (ver §17, "Fuera de alcance"). Donde algo no esté definido, usa el valor por defecto de §16, "Decisiones abiertas", y anótalo en el README.

---

## 1. Qué es

Una app para llevar partidas de Magic: The Gathering en la mesa, pensada sobre todo para Commander (2 a 6 jugadores). Junta dos ideas:

- **Reloj por jugador**, como la app *Commander Clock*: cada jugador tiene su tiempo, y para que corra su reloj toca su propio cuadro.
- **Contador de partida**, como la app *Lifetap*: vida, contadores del jugador (veneno, energía, experiencia, impuesto de comandante), maná flotante, daño de comandante y tokens.

Además tiene un menú con dados (moneda, d4, d6, d8, d10, d12, d20 y d100).

El dispositivo se pone **en el centro de la mesa**. La fila de arriba está girada 180° para que la lean quienes se sientan enfrente.

Idioma de la interfaz: **español**. Tema: **solo oscuro**.

---

## 2. Plataformas y stack

Debe funcionar como **página web** y como **app para Android e iOS**, con **un solo código**.

Stack recomendado (úsalo salvo que haya una razón fuerte para no hacerlo):

| Pieza | Elección |
|---|---|
| UI | React + TypeScript + Vite (versiones estables actuales) |
| Estilos | CSS Modules o Tailwind con los tokens de §4 como variables CSS |
| Estado | Zustand con `persist` |
| Persistencia | `localStorage` en web; `@capacitor/preferences` en nativo (con un adaptador de storage para Zustand) |
| Web instalable | PWA con `vite-plugin-pwa`: offline, ícono, `display: standalone` |
| Android / iOS | Capacitor, versión estable actual (`@capacitor/android`, `@capacitor/ios`) envolviendo el mismo build |
| Pantalla encendida | Web: Screen Wake Lock API. Nativo: `@capacitor-community/keep-awake` |
| Vibración (opcional) | `@capacitor/haptics`; en web `navigator.vibrate` si existe |
| Pruebas | Vitest para la lógica (reloj, contadores, dados); Playwright para el flujo web |

Orientación:
- **Teléfono:** vertical, bloqueada.
- **Tablet** (lado corto ≥ 700 px): horizontal.

Usa los layouts de §8 según el ancho.

Fuentes: **Inter** (400, 500, 600, 700) para textos y **Space Grotesk** (500, 600, 700) para números (vida, relojes, contadores, dados). Inclúyelas en el paquete (por ejemplo con `@fontsource/...`) para que funcionen sin internet. Los números llevan `font-variant-numeric: tabular-nums`.

---

## 3. Principios (no romperlos)

1. Lo grande es lo que se mira siempre: **vida y reloj**. Todo lo demás vive en el **panel del jugador**.
2. En la mesa solo se ven los contadores que **no están en 0**.
3. **Solo un reloj corre a la vez.** El cuadro cuyo reloj corre lleva **borde de su color y fondo teñido**. Ese resaltado **solo** indica eso. **No hay** concepto de "turno", ni "Su turno", ni "Respondiendo", ni botón de "Pasar turno", ni botón de pausa.
4. Simple y organizado: no agregues adornos, sonidos ni pantallas que no estén aquí.
5. Todos los objetivos táctiles miden **≥ 44 × 44 px**.

---

## 4. Tokens de diseño

### Colores base
| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#0E0F11` | fondo de la app |
| `--panel` | `#17191C` | cuadro de jugador inactivo, tarjetas |
| `--panel-border` | `#24272C` | borde de tarjetas del panel y del menú |
| `--control` | `#2A2D33` | botones −/+, chips, borde de cuadro inactivo |
| `--control-border` | `#33373F` | botones secundarios con borde (Contadores y maná, Vaciar, Agregar token) |
| `--hub` | `#1A1C20` | botón Menú y botones de encabezado |
| `--track` | `#2E3138` | fondo de las barras |
| `--bar-idle` | `#4A4F59` | barra de tiempo de un reloj que no corre |
| `--text-strong` | `#F4F5F7` | vida, valores |
| `--text` | `#E8EAED` | texto normal |
| `--text-2` | `#C9CDD4` | texto secundario, chips |
| `--text-muted` | `#9AA0AA` | relojes inactivos, ayudas |
| `--label` | `#8C929C` | etiquetas en mayúsculas de sección |
| `--zero` | `#80868F` | valores en 0 (atenuados) |
| `--alert` | `#FF7A6B` | reloj con < 5 min, veneno ≥ 7, daño de comandante ≥ 15 |
| `--selected-bg` / `--selected-fg` | `#F4F5F7` / `#0E0F11` | opción elegida (pills, dado actual, botón principal) |

### Colores de jugador (por orden de asiento, §8)
`#5B8CFF` (azul), `#F0A23B` (ámbar), `#3CC4A0` (verde), `#E36D9A` (rosa), `#A98BFA` (violeta), `#D9CB5B` (amarillo). El color se puede cambiar en "Editar" y elegir entre estos seis.

**Fondo teñido del cuadro activo** = el color del jugador al 16 % sobre `#17191C`. Por canal: `round(c × 0.16 + base × 0.84)`, con base (23, 25, 28). Ejemplo: azul → `rgb(34, 43, 66)`.

### Maná
| Símbolo | Fondo | Texto |
|---|---|---|
| W (blanco) | `#F3E9C6` | `#1A1A1A` |
| U (azul) | `#5AA0E6` | `#0E0F11` |
| B (negro) | `#5E5664` | `#FFFFFF` |
| R (rojo) | `#E2614B` | `#0E0F11` |
| G (verde) | `#4CAF6A` | `#0E0F11` |
| C (incoloro) | `#B9B4AE` | `#0E0F11` |

Son círculos con la letra. **No** uses los símbolos oficiales de maná de Wizards.

### Tipografía y medidas
- Etiqueta de sección: Inter 12 px, 600, mayúsculas, `letter-spacing: .08em`, color `--label`.
- Nombre en el cuadro: 14 px (normal), 16 px (grande), 13 px (compacto), 18 px (tablet), peso 600.
- Reloj en el cuadro: Space Grotesk 600; 15 px (normal), 18 px (grande), 14 px (compacto), 30 px (tablet).
- Vida: Space Grotesk 600, `line-height: 1`; 140 px (2 jugadores), 120 px (cuadro ancho de 3 jugadores), 76 px (normal), 56 px (compacto), 100 px (tablet).
- Chips: Inter 11 px, 600, padding 4 × 9, radio 999, fondo `--control`, texto `--text-2` (10 px en compacto).
- Radios: cuadro 22 px (normal), 24 (grande), 18 (compacto), 26 (tablet); botones −/+ 14 px; tarjetas 16 px.
- Barra de tiempo: 4 px de alto (3 px en compacto), radio 2.
- Separación entre cuadros: 10 px (8 px en filas compactas). Margen de pantalla: 12 px (16 px en tablet).

---

## 5. Modelo de datos (TypeScript)

```ts
type ClockMode = 'bank' | 'perTurn' | 'none';

interface GameSettings {
  playerCount: 2 | 3 | 4 | 5 | 6;
  startingLife: 20 | 30 | 40;
  clockMode: ClockMode;
  bankMinutes: number;     // modo 'bank'. Por defecto 20, paso 5, mínimo 5
  bonusSeconds: number;    // modo 'bank'. Por defecto 30, paso 10, mínimo 0
  perTurnMinutes: number;  // modo 'perTurn'. Por defecto 3, paso 1, mínimo 1
}

interface TokenType { id: string; name: string; description: string; count: number; }

interface Player {
  id: string;
  seat: number;            // 0..n-1, orden de juego (define la posición, §8)
  name: string;            // por defecto: Jugador 1, Jugador 2, …
  color: string;           // uno de los 6 colores
  life: number;            // puede ser negativa
  poison: number;          // 0..10
  energy: number;          // ≥ 0
  experience: number;      // ≥ 0
  commanderTax: number;    // ≥ 0, sube y baja de 2 en 2
  mana: { W: number; U: number; B: number; R: number; G: number; C: number };  // ≥ 0
  commanderDamage: Record<string /* id del rival */, number>;  // 0..21
  linkCommanderDamageToLife: boolean;  // por defecto true
  tokens: TokenType[];
  clockMs: number;         // 'bank': tiempo restante (puede ser negativo, §6.3). 'perTurn': tiempo del turno actual
}

interface Game {
  id: string;
  settings: GameSettings;
  players: Player[];
  runningPlayerId: string | null;  // cuyo reloj corre; null = en pausa
  runningSince: number | null;     // Date.now() cuando arrancó el tramo actual
  lastRunningPlayerId: string | null;  // para saber si "pasa" a otro (bono / reinicio por turno)
  elapsedMs: number;               // duración acumulada de la partida (solo mientras corre algún reloj)
  startedAt: number;
}

interface DiceState { lastDie: DieKind; lastResult: string; history: string[] /* máx. 4 */ }
type DieKind = 'Moneda' | 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';
```

Guarda el estado completo **después de cada cambio**. Al abrir la app, si hay una partida guardada, abre directo la **Mesa** con esa partida. Si no, abre **Nueva partida**.

---

## 6. Reloj

### 6.1 Regla principal (tipo Commander Clock)
- Tocar la **zona de reloj** de un cuadro (§7.2) hace esto:
  - Si **nadie** corre → empieza a correr ese jugador.
  - Si corre **ese mismo** jugador → se **pausa** (nadie corre).
  - Si corre **otro** jugador → se detiene el otro y empieza este.
- Solo un reloj corre a la vez.
- Al empezar la partida **no corre ningún reloj**.
- La duración de la partida (`elapsedMs`) avanza solo mientras corre algún reloj. Cuando no corre ninguno, el centro muestra "En pausa" en vez de "Partida".

### 6.2 Cálculo de tiempo
- **No descuentes con `setInterval`.** Guarda `runningSince` y calcula el tiempo transcurrido con `Date.now() - runningSince`. El intervalo (unos 250 ms) solo sirve para redibujar.
- Al cambiar o pausar, suma el tramo transcurrido al jugador que corría y a `elapsedMs`, y luego actualiza `runningSince`.
- Si la app se cierra, se recarga o pasa a segundo plano, el reloj **sigue contando en tiempo real**. Al volver, recalcula con los timestamps.

### 6.3 Modos
- **Banco de tiempo (`bank`):**
  - Cada jugador empieza con `bankMinutes`, y su reloj descuenta mientras corre.
  - **Bono:** cada vez que el reloj **pasa a este jugador desde otro jugador**, se le suman `bonusSeconds`. No se suman si reanuda su propio reloj después de una pausa.
  - Al llegar a 0 vibra una vez y sigue contando en negativo en rojo (`-0:12`). No elimina a nadie: la mesa decide.
- **Por turno (`perTurn`):**
  - Cada vez que el reloj pasa a un jugador **distinto** del último, su contador se reinicia a `perTurnMinutes`. Si pausa y reanuda el mismo jugador, el contador **continúa**.
  - Al llegar a 0 vibra una vez y sigue en negativo en rojo.
- **Sin reloj (`none`):**
  - Los cuadros no muestran reloj ni barra.
  - Tocar la zona de reloj no hace nada.
  - La duración de la partida corre desde "Empezar partida" y no se pausa.

### 6.4 Cómo se ve
- Formato: `m:ss` (`h:mm:ss` si pasa de una hora). Negativo: `-m:ss`.
- Barra = tiempo restante ÷ tiempo total (`bankMinutes` o `perTurnMinutes`), entre 0 y 100 %.
- Colores del reloj y la barra:
  - Corre y quedan **≥ 5 min**: color del jugador.
  - Corre o no, y quedan **< 5 min** (o es negativo): `--alert`.
  - No corre: reloj `--text-muted` y barra `--bar-idle`.
- Cuadro activo: `border: 2px solid <color del jugador>` y fondo teñido (§4). Cuadro inactivo: borde `--control` y fondo `--panel`. Animación de 150 ms al cambiar.

---

## 7. Pantallas

Ver capturas en el PDF (página indicada).

### 7.1 Nueva partida (PDF p. 3)
- **Jugadores:** pills 2 a 6 (por defecto 4).
- **Vida inicial:** pills 20, 30 y 40 (por defecto 40). La elegida usa `--selected-bg/fg`.
- **Reloj:** control segmentado con "Banco de tiempo", "Por turno" y "Sin reloj". Debajo, un texto de ayuda según el modo:
  - Banco: "Cada jugador tiene un total de minutos para toda la partida. Su reloj corre mientras su cuadro está activo: se toca para activarlo o pausarlo."
  - Por turno: "Cada turno tiene un límite. Al acabarse, el reloj avisa y la mesa decide."
  - Sin reloj: "Solo se mide cuánto dura la partida."
- **Steppers de tiempo:**
  - Banco: "Por jugador" (`20 min`) y "Bono al recibir turno" (`+30 s`).
  - Por turno: "Por turno" (`3 min`).
  - Sin reloj: no hay steppers.
- **Orden de juego:** una fila por jugador con número, punto de color, nombre y "Editar". "Editar" abre una hoja para cambiar el nombre (máx. 16 caracteres) y elegir el color entre los 6 (sin repetir). Las filas se pueden **arrastrar para reordenar**. Sirve para decidir dónde se sienta cada uno.
- **Empezar partida:** crea el `Game` y abre la Mesa. Si ya hay una partida en curso, primero pide confirmación: "¿Terminar la partida actual?".
- Recuerda los últimos ajustes y nombres usados.

### 7.2 Mesa (PDF p. 4 y p. 7 a 11)
- **Cuadro de jugador** (de arriba abajo):
  1. **Zona de reloj**: un `<button>` grande con nombre y reloj en una fila, la barra de tiempo y la vida grande. Tocarla aplica §6.1. `aria-label`: "Correr el reloj de {nombre}" o "Pausar el reloj de {nombre}". Sin efecto de "presionado" que tape la vida.
  2. **Fila −/+** (48 px de alto, dos botones iguales):
     - Un toque = ±1.
     - Mantener presionado: a los 500 ms aplica ±10 y repite ±10 cada 500 ms mientras siga presionado.
     - Los botones **no** cambian el reloj.
  3. **Chips** de contadores ≠ 0, en este orden: `VEN n`, `ENE n`, `EXP n`, `IMP +n`, `CMD n` (el mayor daño de comandante recibido de un solo rival), `MANÁ n` (total flotante).
     - Una sola línea de alto fijo (24 px). Si no caben, el último chip es `+N`.
     - Así los botones −/+ quedan a la misma altura en todos los cuadros. (En las capturas a veces bajan una línea; eso **no** se debe repetir.)
  4. **"Contadores y maná"**: abre el panel de ese jugador. En el cuadro compacto dice "Detalles".
- **Centro de la mesa:**
  - Botón **Menú** (ícono de tres líneas + texto) y, a su lado, "Partida" / duración (o "En pausa").
  - Alto: 64 px. No hay nada más.
- **Rotación:** los cuadros de la fila de arriba se giran 180° (`transform: rotate(180deg)` en el contenedor de la fila).

### 7.3 Panel del jugador (PDF p. 5)
Pantalla completa con desplazamiento vertical. Se abre sobre la Mesa (hoja o ruta `/jugador/:id`) y los relojes siguen corriendo.

- **Encabezado:** botón "‹ Mesa", punto de color con el nombre y "Vida" con el valor actual a la derecha.
- **Contadores** (cuadrícula de 2 columnas, tarjeta con etiqueta y fila [−] valor [+]):
  - Veneno: 0 a 10. Desde 7, el valor va en `--alert`.
  - Energía: ≥ 0.
  - Experiencia: ≥ 0.
  - Impuesto de comandante: de 2 en 2, ≥ 0. Se muestra como `+n`.
  - Los valores en 0 van en `--zero`.
- **Maná flotante:**
  - Título "Maná flotante · {total}" y botón "Vaciar" (todo a 0).
  - Cuadrícula de 3 columnas con W, U, B, R, G y C. Cada tarjeta tiene el círculo de color, el valor y [−] [+].
- **Daño de comandante recibido:**
  - Una fila por cada rival con punto de color, nombre, `n / 21`, una barra (n / 21) y [−] [+].
  - Desde 15, el valor y la barra van en `--alert`.
  - Interruptor **"Restar también de la vida"** (encendido por defecto, se guarda por jugador). Si está encendido, cada +1 de daño resta 1 de vida y cada −1 la devuelve.
- **Tokens:**
  - Título "Tokens · {total}" y botón "Agregar token".
  - Cada fila tiene nombre (14 px), descripción (12 px, `--text-muted`), cantidad y [−] [+].
  - "Agregar token" abre una hoja con nombre (obligatorio), descripción (opcional, por ejemplo "1/1 · Vuela") y cantidad inicial (1).
  - Tocar el nombre de un token permite editarlo o eliminarlo. Una fila en 0 se queda (no se borra sola).
  - En la mesa no hay chip de tokens.

### 7.4 Menú (PDF p. 6)
- Encabezado con "‹ Mesa" y el título "Menú".
- **Lanzar dados:**
  - Tarjeta de resultado (alto 196 px) con el nombre del dado, la figura de 120 × 120 con el número dentro y la línea "Antes: …" con los últimos 4 tiros (`d6: 4 · Moneda: Cara · …`).
  - Cuadrícula de 4 × 2 con los botones Moneda, d4, d6, d8, d10, d12, d20 y d100 (64 px de alto). El último usado va en `--selected-bg/fg`.
  - Texto de ayuda: "Toca un dado para lanzarlo. Tócalo otra vez para repetir."
- **Partida:** fila "Nueva partida ›", que lleva a Nueva partida (con la confirmación de §7.1).

---

## 8. Distribución de la mesa

Las posiciones son en coordenadas de pantalla, **sin rotar**. J1 = asiento 0 del orden de juego. Los asientos siguen el sentido de las agujas del reloj alrededor de la mesa.

| Jugadores | Fila de arriba (girada 180°), izq → der | Fila de abajo, izq → der | Tipo de cuadro |
|---|---|---|---|
| 2 | J2 (ancho completo) | J1 (ancho completo) | grande |
| 3 | J2 (ancho completo) | J1, J3 | grande arriba, normal abajo |
| 4 | J2, J3 | J1, J4 | normal |
| 5 | J2, J3 | J1, J5, J4 | normal arriba, compacto abajo |
| 6 | J2, J3, J4 | J1, J6, J5 | compacto |

Las dos filas reparten la altura por igual, y el centro mide 64 px entre ellas.

**Cuadro compacto** (5 y 6 jugadores):
- Nombre en una línea (con elipsis) y reloj debajo del nombre.
- Barra de 3 px, vida de 56 px, botones −/+ de 48 px de alto.
- Chips de 10 px y enlace "Detalles".

**Tablet horizontal** (PDF p. 11):
- La misma tabla de distribución.
- Cada cuadro se divide en dos zonas:
  - **Izquierda:** nombre arriba, y en el centro [−] vida [+], con botones de 64 × 120. Abajo, "Contadores y maná".
  - **Derecha:** columna de 200 px, con separador vertical. Muestra:
    - "Reloj · toca para usarlo", con el reloj de 30 px y la barra.
    - "Daño de comandante", con una línea por rival (punto, nombre, `n / 21`; los ceros en `--zero`).
    - "Contadores", con los chips ≠ 0.
- **En tablet, la zona táctil del reloj es esa columna derecha** (no la vida).
- Con 5 o 6 jugadores en tablet, usa cuadros compactos sin la columna derecha.

---

## 9. Dados

- **Azar:** usa `crypto.getRandomValues`. Caras de 1 a n. La moneda da "Cara" o "Cruz".
- **Figuras** (SVG `viewBox 0 0 100 100`, relleno `#22262E`, trazo `#C9CDD4` de 3 px, esquinas redondeadas):
  - Moneda: círculo r = 46.
  - d4: triángulo `50,8 93,84 7,84`. El número se coloca al 60 % del alto.
  - d6: cuadrado `14,14 86,14 86,86 14,86`.
  - d8: rombo `50,4 94,50 50,96 6,50`.
  - d10 y d100: cometa `50,4 93,42 50,96 7,42`. El número va al 46 % del alto.
  - d12: pentágono regular (r = 47, punta arriba).
  - d20: hexágono regular (r = 47, punta arriba).
- **Tamaño del número:** 42 px; 34 px en d100; 26 px para Cara o Cruz.
- **Animación (total < 2 s; objetivo unos 1,2 s):**
  1. Al tocar, la figura (con el número dentro) hace `rotate(0 → 720°)` con escala 0,8 → 1,06 (al 75 %) → 1, en 1,1 s con `cubic-bezier(.15, .6, .25, 1)`. La moneda usa `rotateY(0 → 1800°)` con `perspective: 400px`.
  2. A la vez, el número cambia a una cara al azar en estos intervalos (ms): 40, 45, 45, 50, 55, 60, 70, 80, 95, 115, 140, 170, 200. Mientras cambia va en `--text-muted`.
  3. Al terminar, muestra el resultado final en `--text-strong` con un "golpe" de escala 1,45 → 1 en 250 ms.
  4. Mientras gira, los toques en los dados se ignoran.
  5. El tiro anterior pasa al principio de "Antes:" (máx. 4).
  6. Con `prefers-reduced-motion: reduce`, sin animación: el resultado aparece directo.

---

## 10. Persistencia y robustez

- Guarda todo el estado en cada cambio: partida, ajustes recientes y estado de los dados.
- La partida sobrevive a recargas, cierres y caídas de la app.
- Pantalla siempre encendida mientras la Mesa está visible (wake lock). Libéralo al salir.
- Sin cuentas ni servidor: todo es local y funciona **sin internet**.

---

## 11. Accesibilidad

- Usa elementos reales: `<button>` para todo lo tocable y `aria-label` en los botones de ícono o −/+ (por ejemplo "Restar 1 de vida a Camila").
- Contraste: texto ≥ 4,5:1 (3:1 para números ≥ 24 px).
- `aria-live="polite"` en el resultado del dado.
- Respeta `prefers-reduced-motion`.

---

## 12. Estructura sugerida

```
src/
  app/            rutas: /nueva, /mesa, /jugador/:id, /menu
  state/          store Zustand (game, settings, dice), adaptador de storage, selectors
  logic/          clock.ts (§6), counters.ts, dice.ts (§9), layout.ts (§8) — funciones puras con tests
  components/
    PlayerTile/   variantes: large | normal | compact | tablet
    CenterHub.tsx
    Chips.tsx
    Stepper.tsx, Pills.tsx, Segmented.tsx
    DieFace.tsx
  screens/        NewGame, Table, PlayerPanel, Menu
  styles/         tokens.css (§4)
capacitor.config.ts
```

---

## 13. Orden de trabajo

1. Proyecto base (Vite + React + TS), tokens, fuentes locales, PWA.
2. `logic/` con tests: reloj (los 3 modos, bono, negativo, timestamps), contadores (límites, enlace de daño de comandante con la vida), distribución, dados.
3. Mesa de 4 jugadores funcionando con el reloj. Luego las variantes 2, 3, 5 y 6, y la de tablet.
4. Panel del jugador completo (con tokens).
5. Nueva partida (con editar y reordenar).
6. Menú y dados con la animación.
7. Persistencia y wake lock.
8. Capacitor: `npx cap add android` y `npx cap add ios`, orientación, ícono y splash con el fondo `#0E0F11`.
9. Pasar los criterios de §14.

---

## 14. Criterios de aceptación

**Reloj**
- [ ] Al empezar no corre ningún reloj y el centro dice "En pausa".
- [ ] Tocar el cuadro de A hace correr a A: el borde y el fondo de A toman su color y el reloj de A baja.
- [ ] Tocar otra vez el cuadro de A pausa: ningún cuadro queda resaltado y el centro dice "En pausa".
- [ ] Con A corriendo, tocar B detiene a A y hace correr a B. Nunca hay dos relojes corriendo.
- [ ] Banco: B recibe +`bonusSeconds` al pasar de A a B, pero no al reanudar B después de una pausa de B.
- [ ] Por turno: el contador se reinicia al pasar a un jugador distinto y continúa si se pausa y reanuda el mismo.
- [ ] Con < 5 min, el reloj y la barra van en rojo. En 0 vibra una vez y sigue en negativo.
- [ ] Recargar la página con un reloj corriendo conserva el tiempo real transcurrido.
- [ ] Los botones −/+ nunca cambian el reloj.

**Vida y contadores**
- [ ] El toque da ±1. Mantener presionado da ±10 a los 500 ms y repite cada 500 ms.
- [ ] Veneno queda entre 0 y 10. Impuesto va de 2 en 2. Ningún contador baja de 0 (la vida sí puede).
- [ ] El daño de comandante queda entre 0 y 21 y, con el interruptor encendido, cambia la vida en la misma cantidad.
- [ ] La mesa muestra solo los chips ≠ 0 en el orden de §7.2, en una línea, y los −/+ quedan alineados entre cuadros.
- [ ] "Vaciar" pone todo el maná en 0.
- [ ] Los tokens se pueden agregar, sumar, restar, editar y eliminar, y el total del título es correcto.

**Mesa**
- [ ] La distribución de 2 a 6 jugadores coincide con §8 y el PDF.
- [ ] La fila de arriba está girada 180°.
- [ ] Tablet: la columna derecha es la zona del reloj.
- [ ] No existen los botones "Pasar turno" ni "Pausa", ni las etiquetas "Su turno", "Respondiendo" o "En espera".

**Dados**
- [ ] Los 8 dados funcionan y dan valores en su rango.
- [ ] La animación dura menos de 2 s y termina en el resultado mostrado.
- [ ] "Antes:" guarda los últimos 4 tiros.
- [ ] Con movimiento reducido no hay animación.

**Plataformas**
- [ ] La web funciona instalada como PWA y sin conexión.
- [ ] El build de Android abre en un emulador; el de iOS, en un simulador.
- [ ] La pantalla no se apaga en la Mesa.

---

## 15. Textos de la interfaz (exactos)

Mesa: "Menú", "Partida", "En pausa", "Contadores y maná", "Detalles".
Panel: "Mesa", "Vida", "Contadores", "Veneno", "Energía", "Experiencia", "Impuesto de comandante", "Maná flotante", "Vaciar", "Daño de comandante recibido", "Restar también de la vida", "Tokens", "Agregar token".
Nueva partida: "Nueva partida", "Jugadores", "Vida inicial", "Reloj", "Banco de tiempo", "Por turno", "Sin reloj", "Por jugador", "Bono al recibir turno", "Orden de juego", "Editar", "Empezar partida".
Menú: "Menú", "Lanzar dados", "Moneda", "Cara", "Cruz", "Antes:", "Partida", "Nueva partida".

---

## 16. Decisiones abiertas (usa el valor por defecto y anótalo en el README)

| Tema | Por defecto |
|---|---|
| Reloj en 0 (Banco y Por turno) | Vibra una vez y sigue en negativo, en rojo. No elimina a nadie. |
| Cuándo se da el bono | Solo cuando el reloj pasa de otro jugador a este. |
| Vida ≤ 0, veneno 10 o daño de comandante 21 | Solo se ven los números (el veneno ≥ 7 y el daño ≥ 15 ya van en rojo). No hay pantalla de derrota. |
| Mantener presionado | ±10 a los 500 ms y luego cada 500 ms. |
| Tablet con 5 o 6 jugadores | Cuadros compactos sin columna derecha. |

---

## 17. Fuera de alcance (no hacer)

- Cuentas, sincronización en línea o multijugador en red.
- Fondos con arte de cartas, listas de mazos, búsqueda de cartas.
- Historial o deshacer, estadísticas, gráficos.
- Sonidos.
- Planechase, Archenemy, monarca o iniciativa.
- Tema claro.
- Botones o etiquetas de turno (ver §3).
