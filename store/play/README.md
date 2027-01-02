# Pulso en Google Play

Todo lo necesario para publicar Pulso en Google Play: textos de la ficha, gráficos y las respuestas de cada formulario de Play Console.

- Paquete: `com.angelzxz1.pulso` (no se puede cambiar después de la primera subida).
- Política de privacidad: `https://pulsotracker.com/privacidad`. La página está en `public/privacidad.html` y se publica con la web en Cloudflare.

---

## 1. Compilar el bundle firmado

```bash
# 1) Sube la versión en package.json ("version": "1.0.1", "1.1.0", …).
#    versionCode se calcula solo: MAYOR*10000 + MENOR*100 + PARCHE (1.0.0 → 10000).
# 2) Compila (requiere JAVA_HOME y ANDROID_HOME):
npm run android:release
# Resultado: android/app/build/outputs/bundle/release/app-release.aab
```

La firma sale de `android/keystore.properties` y `android/pulso-upload.jks`. **Los dos están fuera de Git: respáldalos** (gestor de contraseñas o almacenamiento cifrado). Si se pierden, Google permite registrar una clave de subida nueva desde Play Console (Configuración → Integridad de la app), pero tarda unos días.

## 2. Gráficos (en esta carpeta)

| Archivo | Uso en Play Console |
|---|---|
| `icon-512.png` | Ícono de la app (512×512) |
| `feature-graphic.png` | Gráfico destacado (1024×500). Fuente editable: `feature-graphic.html` |
| `screenshots/phone-*.png` | Capturas de teléfono (1080×1920), en el orden del nombre. Son 8, el máximo que acepta Google Play |
| `screenshots/tablet-*.png` | Capturas de tablet de 10" (1920×1200). Sirven también para tablet de 7" |

Para regenerarlos después de cambiar la app: `npm run store:assets`.

## 3. Ficha de la tienda (español)

**Nombre de la app** (máx. 30): `Pulso: vida y reloj`

**Descripción breve** (máx. 80):
`Vida, contadores y reloj por jugador para tus partidas de cartas en la mesa.`

**Descripción completa:**

```
Pulso lleva la vida y el tiempo de cada jugador en tus partidas de cartas. Pon el teléfono o la tablet en el centro de la mesa y juega: cada cuadro se ve al derecho para quien se sienta de ese lado.

RELOJ POR JUGADOR
• Toca tu cuadro para que corra tu reloj; tócalo otra vez para pausarlo. Al tocar el cuadro de otro jugador, el reloj pasa a él.
• Banco de tiempo por jugador, tiempo por turno o sin reloj.
• El borde del cuadro se enciende mientras corre su reloj.
• Aviso en rojo, con vibración y sonido opcionales, al quedar 1 minuto y cuando se acaba el tiempo.
• Cuenta de turnos y rondas.

VIDA Y CONTADORES
• Vida grande y fácil de leer, con tres tamaños. Un toque suma o resta 1; mantener presionado, de 10 en 10.
• Junto a la vida se ve cuánto sumaste o restaste, y desaparece a los pocos segundos.
• 12 colores para distinguir a cada jugador, y dos distribuciones: a los lados o arriba y abajo.
• Veneno, energía, experiencia e impuesto de comandante.
• Maná flotante por color.
• Daño de comandante por rival, que también puede restar vida.
• Tokens con nombre, descripción y cantidad.
• Deshacer el último cambio e historial de vida de cada jugador.
• Monarca e iniciativa, que se pasan con un toque.
• Los jugadores eliminados se apagan y su reloj deja de contar.

PARA TODA LA MESA
• De 2 a 6 jugadores, con distribución pensada para cada cantidad.
• Diseño para teléfono y para tablet en horizontal.
• Dados en 3D: moneda, d4, d6, d8, d10, d12, d20 y d100, hasta 6 a la vez y con la suma. También sacudiendo el teléfono.
• Sorteo de quién empieza.
• Partidas guardadas en tu dispositivo: quién ganó, cuánto duró y el tiempo de cada uno.
• Torneos de Commander: arma las mesas de cada ronda, suma los puntos y exporta la tabla.
• Torneos conectados: los jugadores entran con un código QR, cada mesa envía su resultado y la partida puede pasar a otro teléfono. Requiere internet.
• Ligas: varios torneos en una sola tabla, con las reglas que elijas y una mesa final opcional. Requiere internet.

SIMPLE Y PRIVADA
• Funciona sin internet, salvo los torneos conectados y las ligas.
• Sin cuentas, sin anuncios y sin rastreadores.
• La partida se guarda sola: si cierras la app, sigue donde la dejaste.
• La pantalla no se apaga mientras juegas.

Pensada para Commander y otros juegos de cartas coleccionables. Compatible con partidas de Magic: The Gathering.

Pulso es una app independiente. No está afiliada, respaldada ni patrocinada por Wizards of the Coast. Magic: The Gathering es una marca de Wizards of the Coast LLC.
```

**Categoría:** Aplicación → Entretenimiento. (No la publiques como "Juego": es una herramienta para jugar, y como juego entraría en otras reglas y otra competencia.)

**Etiquetas sugeridas:** juegos de mesa, juegos de cartas.

**Correo de contacto:** Play Console lo pide en "Detalles de contacto" y se muestra en la ficha. Puedes usar uno creado solo para la app.

**Sitio web:** `https://pulsotracker.com`

## 4. Formularios de "Contenido de la app"

| Formulario | Respuesta |
|---|---|
| Política de privacidad | `https://pulsotracker.com/privacidad` |
| Anuncios | No contiene anuncios |
| Acceso a la app | Toda la funcionalidad está disponible sin restricciones (no hay inicio de sesión) |
| Clasificación de contenido | Categoría: "Utilidad, productividad, comunicación u otra". Responder **No** a todo (violencia, sexo, lenguaje, drogas, apuestas, interacción entre usuarios, compartir ubicación, compras digitales), con una excepción: si pregunta si los usuarios pueden **interactuar o compartir contenido** entre ellos, responder **Sí** (en un torneo conectado los nombres y resultados los ven otras personas; no hay chat ni mensajes). Puede añadir el aviso "Interacción entre usuarios" |
| Público objetivo | 13 años o más (marcar solo 13-15, 16-17 y 18+). Elegir menores de 13 activa los requisitos del programa "Familias" |
| ¿Atrae a niños? | No |
| Seguridad de los datos | **Sí recopila** (por los torneos conectados y las ligas). Ver la tabla de abajo |
| App gubernamental | No |
| Funciones financieras | Ninguna |
| Salud | No es una app de salud |
| App de noticias | No |
| Permisos sensibles | Ninguno requiere declaración. Usa Internet, Vibración y Cámara (esta solo para leer códigos QR; se pide al abrir el lector) |

### Seguridad de los datos, desde la versión con torneos conectados

| Pregunta | Respuesta |
|---|---|
| ¿Recopila o comparte datos? | Sí |
| ¿Se cifran en tránsito? | Sí |
| ¿Permite crear una cuenta? | No |
| ¿Se puede pedir que se borren? | Sí. El organizador los borra desde la app; también se puede pedir por la página de contacto de `https://pulsotracker.com/privacidad` |
| Información personal → **Nombre** | Recopilado, no compartido. No efímero. **Opcional**. Finalidad: funcionalidad de la app |
| Actividad en la app → **Otro contenido generado por el usuario** | Recopilado, no compartido. No efímero. **Opcional**. Finalidad: funcionalidad de la app (nombre del torneo o la liga, partidas y resultados) |
| Fotos y videos | **No** se recopilan: la imagen de la cámara se analiza en el teléfono y no se guarda ni se envía |

"No compartido" porque Cloudflare actúa como proveedor de servicio y los resultados los publica el propio organizador después de un aviso en la app. Revisa las definiciones vigentes en el formulario antes de enviarlo.

## 5. Orden de publicación

1. **Crear la cuenta** de desarrollador en play.google.com/console (pago único) y verificar la identidad.
2. **Crear la app:** nombre "Pulso: vida y reloj", idioma predeterminado Español (es-419 o es-ES), tipo **Aplicación**, **Gratis**.
3. **Llenar la ficha** (sección 3) y **subir los gráficos** (sección 2).
4. **Llenar "Contenido de la app"** (sección 4).
5. **Prueba interna:** sube `app-release.aab`, acepta **Play App Signing** (Google guarda la clave final; la tuya es solo de subida) y agrégate como tester. Instala desde el enlace de prueba y revisa que todo funcione.
   **Importante, para que los QR abran la app:** en Play Console → Integridad de la app, copia la huella **SHA-256 del certificado de la clave de firma de la app** y agrégala a la lista de `public/.well-known/assetlinks.json` (sin quitar la que ya está). Después, push a `main`. Sin esto, los QR abren la web en quienes instalen desde Google Play.
6. **Prueba cerrada:** las cuentas personales nuevas tienen que tener al menos 12 testers inscritos durante 14 días seguidos antes de poder pedir acceso a producción. Invita a tu grupo de juego (cuentas de Google). Revisa en Play Console el número exacto vigente.
7. **Solicitar acceso a producción** desde el Panel, responder el cuestionario sobre la prueba y, cuando lo aprueben, **publicar en producción**.

## 6. Cada actualización

1. Subir `version` en `package.json`.
2. `npm run android:release`.
3. Play Console → Producción (o la pista de prueba) → Crear versión → subir el `.aab` → escribir las novedades → revisar y publicar.
