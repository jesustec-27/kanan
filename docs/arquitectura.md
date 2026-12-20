# Arquitectura de Kanan

Desde el 19 de diciembre de 2026 la app vive en **Amplify Gen 3** (`amplify.jsonc`):
el hosting y un backend de Postgres administrado con login y reglas por fila. Lo que
Gen 3 no hace (la ingesta programada y la llave del mapa) vive en una pila de
CloudFormation aparte, `ingesta/plantilla.yaml`. Textract y Bedrock se llaman desde la
función diaria. Región: `us-east-1`. Ver «La mudanza a Gen 3» abajo; las secciones con
fecha anterior describen la versión en Gen 2.

```
Cada mañana (7:00 en Mérida = 13:00 UTC), automático:

  Diario Oficial (PDF)
         │  descarga 2026-MM-DD_N.pdf (prueba N = 1..5)
         ▼
  Función diaria (Lambda, programada)
         │  lee el sumario y busca "SE OTORGA PLAZO PARA CONSULTA PÚBLICA"
         ▼
  Textract  ──►  texto de la página del aviso (suele venir escaneada)
         ▼
  Bedrock (modelo pequeño)  ──►  JSON con los campos del modelo Aviso
         ▼
  Backend de Amplify Gen 3 (Postgres, tabla `aviso`)
         │
         ├──────────────────────────────┐
         ▼                              ▼
  App web (React + Vite)        Notificaciones (en la ingesta)
  mapa, fichas, cuenta              │
  regresiva                         ▼
         │                   Web Push (navegador)
         ▼                          │
      Persona  ◄────────────────────┘
         │
         ▼
  Botón "Compartir por WhatsApp" (liga wa.me) → grupos de la colonia o ejido
```

## Piezas

| Pieza | Servicio | Dónde vive en el repo |
| --- | --- | --- |
| Hosting | Amplify Gen 3 (entornos `preview` y `production`) | `amplify.jsonc` |
| Login por correo (solo administradores) | Backend de Gen 3 | `amplify.jsonc` (`backend.auth`) |
| Avisos y reglas de acceso | Backend de Gen 3 (Postgres + Data API) | `migrations/` |
| Ingesta diaria | Lambda + regla de EventBridge (CloudFormation) | `ingesta/` |
| Aviso si la ingesta falla | Alarma de CloudWatch + correo por SNS | `ingesta/plantilla.yaml` |
| Código común (ingesta y app) | — | `compartido/` |
| OCR | Amazon Textract | desde la función diaria |
| Extracción a JSON | Amazon Bedrock | desde la función diaria |
| Mapa | MapLibre + Amazon Location Service | `src/` |
| Correo | Amazon SES | desde la función de alertas |

## Decisiones

- **Gen 3 desde el 19 dic** (antes Gen 2). Ver «La mudanza a Gen 3».
- **Los avisos sí traen coordenadas UTM** (zona 16N), con la tabla de vértices del
  polígono: así salió en los 11 avisos de la prueba de datos. El mapa usa esas
  coordenadas, y el catálogo de localidades de INEGI queda solo como respaldo para
  los avisos que no las traigan.
- **Sin S3 en el MVP.** El plan original guardaba cada PDF en Amplify Storage.
  No hace falta: Textract acepta el PDF en bytes y el documento original ya es
  público y permanente en `yucatan.gob.mx`, que es justo la liga que cada ficha
  tiene que mostrar. Un bucket sería una copia de algo ya publicado, con sus
  permisos y su costo. Se agrega si el Diario Oficial empieza a borrar ediciones.
- **Sin rasterizar páginas.** Textract síncrono acepta un PDF de una sola hoja en
  bytes, así que se recorta la página del aviso con `pdf-lib` y se manda directo:
  ni S3 ni operación asíncrona ni convertir a imagen.
- **Modelos de Bedrock disponibles en la cuenta** (`us-east-1`, verificado el
  2026-12-16): `amazon.nova-micro-v1:0` y `amazon.nova-lite-v1:0` son on-demand;
  Claude Haiku 4.5 solo existe como *inference profile*, así que su id lleva
  prefijo: `us.anthropic.claude-haiku-4-5-20251001-v1:0`. No hay que solicitar
  acceso: en esta cuenta los modelos serverless ya vienen habilitados. Se
  empieza con Nova Micro (el más barato) y se compara con Haiku sobre el texto
  real de un aviso.
- **Nada se publica sin respaldo.** Cada aviso guarda `pdfUrl`, `pagina` y
  `textoOriginal`; la interfaz siempre muestra "Información extraída automáticamente;
  verifica en el documento oficial".

## Lo que enseñó la prueba de datos (2026-12-16)

Once avisos extraídos de 9 ediciones de 2026, verificados a mano contra el texto
del OCR. Lo que hay que respetar al escribir la función diaria:

- **El renglón del sumario cambia de número.** `SE OTORGA PLAZO PARA CONSULTA
  PÚBLICA` con un aviso, `SE OTORGAN PLAZOS PARA CONSULTAS PÚBLICAS` con varios.
  Buscar solo el singular perdía 4 de 7 ediciones, y en silencio.
- **Un día tiene varias ediciones** (`_1`, `_2`…) y el aviso no siempre está en la
  primera. Hay que revisarlas todas.
- **Una edición trae varios avisos**, hasta dos en la prueba, cada uno de dos
  páginas. El rango va del renglón de la SDS hasta la página anterior al
  siguiente renglón del sumario.
- **El sitio responde 200 con una página HTML** cuando el PDF no existe: hay que
  comprobar que los primeros bytes sean `%PDF-`.
- **El formato de expediente varía** (`007/2026`, `MIA-169/2025`) y su año no es
  el de publicación. Nada de validarlo con una expresión regular estricta.
- **El pie de página se cuela.** La dirección de la Secretaría (`Calle 64 núm.
  437 … Col. Centro`) aparecía como localidad del proyecto hasta que el prompt lo
  prohibió explícitamente.
- **El sumario se lee sin OCR**: solo las páginas del aviso vienen escaneadas. Son
  2 a 5 páginas de Textract por edición, no las 128 de la publicación.

El script `scripts/prueba-datos/prueba-aviso.ts` quedó como prueba de regresión
de los 11 avisos: correrlo después de cada cambio al prompt.

## Las coordenadas y el OCR (2026-12-16)

Los avisos traen la tabla de vértices del polígono en UTM zona 16N, pero el OCR
los estropea de cuatro maneras, las cuatro vistas en avisos reales de 2026:

| Falla | Ejemplo | Cómo se arregla |
| --- | --- | --- |
| Un dígito de más | `2205434` por `225434` | Se usa la mediana, no el promedio: un vértice malo movía el punto 70 km |
| La coma de miles se vuelve punto | `221.99318` por `221,993.18` | Se corrige la escala por potencias de diez |
| El punto decimal desaparece | `23885268` por `238852.68` | Igual, por escala |
| Columnas invertidas | la coordenada norte en X | Se detecta porque las franjas este y norte no se traslapan |

El orden en que se prueban las lecturas importa: un mismo par admite a veces dos
lecturas válidas, y la equivocada deja el punto 56 km al norte. Primero se agota
el orden normal de las columnas con el ajuste de escala más pequeño, y solo
después se considera que vienen invertidas.

Si no queda ningún vértice utilizable, el aviso se guarda **sin** latitud ni
longitud y con `confianza: baja`, para revisarlo a mano. Nunca se inventa un
punto. Los vértices crudos se guardan tal como los leyó el OCR, en
`coordenadasUtm`, para poder verificar contra el PDF.

`scripts/prueba-datos/prueba-coordenadas.ts` comprueba los ocho casos.

## La mudanza a Gen 3 (2026-12-19)

Gen 3 es lo que AWS recomienda hoy para una app web nueva. La app hace lo mismo que
en Gen 2; cambió dónde vive cada pieza:

| Antes (Gen 2) | Ahora (Gen 3) |
| --- | --- |
| `amplify/data/resource.ts` (AppSync + DynamoDB) | `migrations/*.sql` (Postgres) |
| `allow.guest().to(['read'])`, `allow.group('admin')` | políticas de fila: `anon` lee; solo quien está en `administrador` escribe |
| `amplify/auth` (Cognito, grupo `admin`) | login de Gen 3 + tabla `administrador` |
| `generateClient<Schema>()` y `amplify_outputs.json` | `createClient` de `@aws-amplifygen3/backend-client-js`; URL y llave publicable entran al build por `vite.config.ts` |
| `defineFunction` con `schedule` | Lambda + regla de EventBridge en `ingesta/plantilla.yaml` |
| `secret('GFW_API_KEY')` | Parameter Store, `/kanan/GFW_API_KEY` (SecureString) |
| `CfnAPIKey` + `custom.mapa` | `AWS::Location::APIKey` en la misma plantilla; el valor entra al build como `VITE_MAPA_LLAVE` (`aws amplifygen3 var set`) |
| `amplify.yml` + `ampx pipeline-deploy` | `aws amplifygen3 deploy` |

- **Por qué la ingesta no está dentro de Amplify.** Gen 3 no tiene tareas
  programadas y su código de servidor se corta a los 60 segundos; la ingesta tarda
  minutos (PDFs, OCR, Bedrock, satélite). Va en una Lambda propia que escribe en el
  backend de Gen 3 como `service_role`: firma con SigV4 usando su rol, que solo tiene
  `amplifygen3:Connect` sobre la rama de producción. No hay llave secreta que guardar.
- **Las columnas conservan los nombres de Gen 2** (`"tipoProyecto"`, entre comillas),
  para que la app y la ingesta leyeran y escribieran los mismos campos sin traducir.
- **Los campos JSON ahora son `jsonb` de verdad**: la ingesta guarda objetos, no
  texto serializado (lo de `AWSJSON` de abajo ya no aplica). `src/leeJson.ts` acepta
  los dos, por la copia guardada en los teléfonos.
- **Los 35 avisos se copiaron** de DynamoDB con `scripts/importar-de-gen2.ts`.
- **`Suscripcion` no se mudó**: no la usaba nada y el canal de alertas sigue por
  decidir (semana 3). Se agrega como migración nueva cuando se decida.
- `compartido/basedatos.ts` lo genera `aws amplifygen3 local gen-types`; hay que
  regenerarlo después de cada migración.

## La función diaria

`ingesta/handler.ts` (antes `amplify/functions/ingesta-diaria`) corre con `cron(0 13 * * ? *)` en UTC, que son
las 7:00 de Mérida (Yucatán no cambia de horario). Usa el mismo módulo que la
prueba de regresión, `compartido/diario-oficial.ts`: una sola implementación
del prompt y de la limpieza, para que lo que se prueba sea lo que corre.

- Se puede invocar a mano con `{"detail":{"fecha":"2026-06-01"}}` para recargar
  un día. Como el aviso se identifica por su expediente, repetir actualiza en vez
  de duplicar.
- El permiso para escribir viene de `allow.resource(ingestaDiaria)` **a nivel de
  esquema**. A nivel de modelo no inyecta las variables del cliente de datos y el
  despliegue falla con `AMPLIFY_DATA_DEFAULT_NAME is missing`.
- Textract y Bedrock no son recursos de Amplify: su permiso se agrega a mano en
  `backend.ts`, acotado a `textract:DetectDocumentText` y a `bedrock:InvokeModel`
  sobre el modelo que se usa.
- El campo `a.json()` es `AWSJSON` en AppSync: viaja serializado con
  `JSON.stringify`, no como arreglo, o la mutación falla con
  `Variable 'coordenadasUtm' has an invalid value`.
- Cada corrida: 11 s, 199 MB de memoria, 2 a 5 páginas de Textract y una llamada
  a Bedrock. El horario vive en EventBridge Scheduler, no en EventBridge Rules.

## La fecha límite (2026-12-16)

El plazo son cinco días hábiles, y de ahí depende todo lo que la app promete.
Las reglas salen de la **Ley de Actos y Procedimientos Administrativos del
Estado de Yucatán**:

- **Artículo 55:** son inhábiles los sábados, domingos, 1 de enero, primer lunes
  de febrero, martes de carnaval, tercer lunes de marzo, 1 de mayo, 16 de
  septiembre, tercer lunes de noviembre, 1 de diciembre cada seis años cuando hay
  transmisión del Ejecutivo Federal, y 25 de diciembre; "así como aquellos en que
  se suspendan labores por acuerdo del titular de la dependencia correspondiente,
  publicado en el Diario Oficial".
- **Artículo 58:** los términos se cuentan por días hábiles y empiezan a correr
  el día hábil siguiente.
- **Artículo 57:** si el último día cae inhábil, el plazo se recorre al siguiente
  hábil.

Ese "acuerdo del titular" es lo que manda en la práctica: cada diciembre, la
Secretaría de Administración y Finanzas publica el calendario del año siguiente
para todas las oficinas del gobierno estatal, y **agrega días que la ley no
menciona**. El de 2026 (oficio SAF/1301/2025, D.O. 2025-12-05, pág. 6) suma
Viernes Santo, el 5 de mayo, el 2 de noviembre y el 18 de diciembre.

Por eso `compartido/dias-inhabiles.ts` tiene dos caminos:

| Caso | Qué usa | `fechaLimiteAproximada` |
| --- | --- | --- |
| Año con calendario publicado (2026) | la lista oficial, tal cual | `false` |
| Año sin calendario (2027, al 16 de diciembre de 2026) | solo los días del artículo 55 | `true` |

Sin calendario, el cálculo **se queda corto, nunca largo**: faltan días
inhábiles, así que la fecha sale antes que la real. Decir "vence el 8" cuando
vence el 9 hace que la gente se apure; al revés sería dejarla fuera del plazo.

El calendario de 2026 se encontró con el mismo pipeline de la app: el aviso está
en el sumario como "DÍAS CONSIDERADOS INHÁBILES PARA EL AÑO 2026" y la página
viene escaneada, así que la leyó Textract.

`scripts/prueba-datos/prueba-dias-inhabiles.ts` comprueba 13 casos, incluidos
tres plazos que cruzan un día inhábil y el carnaval de 2027 derivado de la fecha
de Pascua.

## El mapa y las fichas (2026-12-17)

- **El backend se despliega con la rama `main`.** Hasta la semana 1, Amplify
  Hosting solo construía el frontend, y los datos vivían en el sandbox. Ahora
  `amplify.yml` corre `npx ampx pipeline-deploy`, con el rol
  `AmplifyBackendRole-d1u13qwtnbl9gt`, y la app publicada tiene su propio
  Cognito, AppSync, DynamoDB y función diaria. Los 11 avisos se recargaron
  invocando esa función con cada fecha.
- **Solo producción corre la ingesta sola.** La sandbox tenía su propio horario
  y la ingesta se pagaba dos veces cada mañana. Ahora `schedule` solo se define
  cuando existe `AWS_BRANCH`, que Amplify Hosting pone en su build; la función
  de la sandbox sigue ahí para invocarla a mano con una fecha.
- **Mapa base: Amazon Location, API de mapas v2.** No hace falta un recurso de
  mapa, solo una llave (`CfnAPIKey` en `backend.ts`) limitada a
  `geo-maps:GetTile` y a la URL de Amplify y `localhost:5173`. Desde otro
  sitio, los mosaicos responden 403. CloudFormation no devuelve el valor de la
  llave: un `AwsCustomResource` lo lee con `DescribeKey` y lo publica en
  `amplify_outputs.json` como `custom.mapa`. Estilo `Monochrome`, para que
  los puntos de colores resalten.
- **MapLibre 6 y Vite: el worker se importa a mano.** MapLibre arma en tiempo de
  ejecución la ruta de `maplibre-gl-worker.mjs`, Vite no la ve y no la copia.
  Sin el `import ...?url` + `setWorkerUrl` el mapa sale gris, sin ningún error
  visible, salvo "Worker failed to load" en la consola.
- **Se muestran todos los avisos**, también los `pendiente_revision`, con una
  línea que dice que aún no los revisa una persona. Esperar la aprobación de un
  admin se comería días de un plazo de cinco. Cambia la regla original de
  "solo los publicados".
- **Días que quedan:** `src/plazo.ts` cuenta los días hábiles desde hoy (en
  Mérida) hasta la fecha límite, con el mismo calendario de
  `compartido/dias-inhabiles.ts`. Comprobado en
  `scripts/prueba-datos/prueba-plazo.ts`.
- **Colores de urgencia** (contraste ≥4.5:1 sobre blanco): cenote `#0b6e78`
  (3 días o más), henequén `#8f5c00` (quedan 2), kankab `#9c2d17` (último
  día), piedra `#69726c` (cerró).

## Revisión de diseño (2026-12-17)

Revisión con el skill `impeccable` (26/40) y correcciones:

- **"Atrás" cierra la ficha.** Abrir una ficha agrega una entrada al historial
  (`pushState`) y `popstate` la cierra. Si la ficha se abrió desde una liga
  compartida no hay a dónde regresar, así que cerrar solo limpia la URL.
- **El mapa avisa cuando falla.** Un error antes del primer dibujo muestra "No
  se pudo cargar el mapa. La lista tiene la misma información.", y si el código
  del mapa no llega, la app no se cae.
- **Copia en el teléfono.** La última lista se guarda en `localStorage`, sin
  `textoOriginal`. Aparece al instante mientras llega la nueva (la primera
  respuesta tarda 2-3 s) y sirve sin conexión, con la fecha en que se guardó.
- **Nombres largos.** El aviso de Samahil pone entre comillas el título del
  trámite ("Manifiesto de Impacto Ambiental por la Operación de una Granja
  Avícola en el Municipio de Samahil"). Bedrock lo copió bien, así que no se
  toca el prompt: si el nombre pasa de 45 caracteres o repite el tipo, el
  título usa el tipo, y el nombre completo aparece en la ficha como "Nombre en
  el aviso".
- **Búsqueda** por nombre, expediente, empresa o lugar, sin acentos.
- **La fuente se sirve desde el mismo dominio** (`@fontsource`, solo latín,
  37 KB) en vez de Google Fonts.
- Sin borde lateral de color en la lista: el color de urgencia va en el número,
  que ahora dice "días". En avisos cerrados, el botón principal es el aviso
  original.

## El traductor del navegador (2026-12-20)

Para que el jurado pueda usar la app con el traductor de Chrome. Con un
simulador del traductor (cambia cada texto por `<font>`, como Chrome) se
recorrió la app con y sin traducir y se compararon los textos:

- **Se caía**: abrir un proyecto cercano desde una ficha dejaba la pantalla en
  blanco (`NotFoundError: removeChild`, facebook/react#11538).
- **Textos congelados**: contadores y textos que cambian se quedaban viejos,
  porque React actualiza el texto original, que el traductor ya sacó.
- **El filtro y «Avisarme» usaban el nombre traducido**: los `<option>` no
  tenían `value`, así que "Progreso" se volvía "Progress" y la suscripción no
  habría coincidido nunca con los avisos.

Arreglo: `src/traductor.ts` (cargado antes que React) anota qué `<font>`
sustituyó a cada texto; si React cambia, quita o inserta junto a un texto
sustituido, usa o devuelve el original. Los municipios llevan `value` y
`translate="no"`, igual que el nombre de la app y los escritos (se entregan en
español). `font { display: contents }` evita que el texto traducido se parta
en cajas dentro de los botones. Después del arreglo, el recorrido da cero
diferencias con las dos formas en que el traductor reemplaza los textos.
