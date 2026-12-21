# Kanan Lu'um

> _Kanan Lu'um_ significa "cuidar la tierra" en maya. (Antes se llamaba solo Kanan; el código y los recursos de AWS conservan ese nombre.)

Kanan Lu'um es una app web que avisa a vecinos, ejidos y colectivos de Yucatán cuando un proyecto entra a **consulta pública de impacto ambiental**, antes de que se venza el plazo.

Este archivo da contexto al asistente de código en cada sesión. Léelo completo antes de cualquier tarea.

---

## 1. El problema que resolvemos

- La Secretaría de Desarrollo Sustentable de Yucatán (SDS) publica en el **Diario Oficial del Gobierno del Estado** un aviso cada vez que alguien pide un permiso ambiental (fraccionamientos, plazas, granjas, bancos de material).
- Desde ese día hay **5 días hábiles** para revisar la Manifestación de Impacto Ambiental (MIA), y solo **en persona**, en la SDS (calle 64 entre 47-A y 53, centro de Mérida).
- Casi nadie se entera a tiempo. Kanan lee el Diario Oficial cada mañana, extrae los avisos con IA, los muestra en un mapa con cuenta regresiva y avisa a quien sigue ese municipio.

Usuario principal: una persona de una comisaría, colonia o ejido, que usa sobre todo el celular y WhatsApp.

---

## 2. Concurso y reglas que afectan el código

Concurso: **Amplify Your Ideas** (AWS Builder Center), categoría `#social-good`.

- **Entrega: 14 de enero de 2027** (el cierre oficial es el 15 de enero, 23:59 hora del Pacífico).
- La app tiene que ser una **app web desplegada en AWS Amplify, dentro del plan gratuito**, y estar en línea durante todo el juicio (hasta finales de febrero de 2027).
- **Hay que probar que se instaló y se usó el skill `aws-amplify` del Agent Toolkit for AWS.** Usa siempre ese skill para todo lo de Amplify, y guarda evidencia (ver sección 8).
- Obra original y nunca publicada antes.
- Se evalúa: innovación técnica, ejecución (estabilidad, interfaz, manejo de errores, README), utilidad para un usuario concreto, y creatividad del video y el artículo.

---

## 3. Stack

- **Amplify Gen 3** (`amplify.jsonc`, `aws amplifygen3`), desde el 19 dic. Gen 2 (`ampx`, `amplify/backend.ts`) se borró de la cuenta el 19 dic. Nunca Gen 1 ni la CLI clásica `amplify`.
- **Frontend:** React + Vite + TypeScript. Diseño pensado primero para celular.
- **Auth:** login de Gen 3 solo para administradores (tabla `administrador`). **El público no inicia sesión** (decisión del 18 dic).
- **Datos:** backend de Gen 3 (Postgres administrado). El esquema y las reglas de acceso van en `migrations/`; nunca se edita una migración ya aplicada.
- **Archivos:** sin S3; cada ficha liga al PDF original del Diario Oficial.
- **Ingesta diaria:** Lambda + regla de EventBridge en `ingesta/plantilla.yaml` (Gen 3 no tiene tareas programadas y corta el código de servidor a los 60 s). Se despliega con `sh ingesta/desplegar.sh`.
- **OCR:** Amazon Textract (los avisos suelen venir como imagen escaneada).
- **IA:** Amazon Bedrock, para convertir el texto del aviso a JSON. Antes de elegir el modelo, revisa cuáles están habilitados en la cuenta; prefiere uno pequeño y barato.
- **Mapa:** MapLibre con Amazon Location Service.
- **Alertas:** notificaciones del navegador (Web Push), decisión del 20 dic: gratis, sin cuenta, sin correo ni dominio. Las manda la ingesta diaria con `web-push`; la llave privada VAPID está en Parameter Store (`/kanan/VAPID_PRIVADA`). En iPhone solo funcionan con Kanan agregada a la pantalla de inicio. Correo y WhatsApp Business se descartaron el 20 dic (costo o trámite). El botón "Compartir por WhatsApp" usa `wa.me`, sin trámite.
- **Región:** `us-east-1`.

---

## 4. Arquitectura

```
Cada mañana (7:00 en Mérida = 13:00 UTC)
Diario Oficial (PDF) → Función diaria → Textract → Bedrock → Amplify Data
                                                                 │
                          ┌──────────────────────────────────────┤
                          ▼                                      ▼
                   App web (mapa, fichas)          Notificaciones (en la ingesta)
                          │                                      │
                          ▼                                      ▼
                       Persona  ◄────────────────  Notificación del navegador
                          │
                          ▼
              Botón "Compartir por WhatsApp" → grupos de la colonia o ejido
```

---

## 5. Fuente de datos: Diario Oficial del Estado de Yucatán

- Patrón de URL de cada edición:
  `https://www.yucatan.gob.mx/docs/diario_oficial/diarios/AAAA/AAAA-MM-DD_N.pdf`
  `N` es el número de edición del día (1, 2, 3…). Hay que probar varios hasta que uno no exista.
- En el **sumario** (página 2) aparece la línea:
  `SECRETARÍA DE DESARROLLO SUSTENTABLE … SE OTORGA PLAZO PARA CONSULTA PÚBLICA ........ <página>`
- La página del aviso suele ser **imagen escaneada**: el texto extraído sale vacío. Para esa página se usa Textract.
- Datos que trae un aviso: tipo de proyecto, municipio y localidad (o comisaría y tablaje), número de expediente (por ejemplo `30/2026`), a veces la empresa promovente, y el plazo.
- **No trae coordenadas.** La ubicación se aproxima al centro de la localidad, con el catálogo de localidades de INEGI.
- Ediciones de prueba con aviso de la SDS confirmado: `2026-06-01` (página 6) y `2026-08-19` (página 6). Otras fechas de 2026 con avisos, según la prensa: 9 ene, 19 ene, 17 abr, 9 jun, 3 jul, 28 ago y 2 dic.

Fuente secundaria (después del MVP): la **Gaceta Ecológica** de Semarnat (proyectos federales):
`https://sinat.semarnat.gob.mx:8443/Gacetas/archivosAAAA/gaceta_NNNN-AA.pdf`

---

## 6. Modelo de datos (borrador)

- **Aviso**
  - `tipoProyecto`, `descripcion`, `municipio`, `localidad`, `expediente`, `promovente` (opcional)
  - `fechaPublicacion`, `fechaLimite` (5 días hábiles después; sin fines de semana ni días inhábiles oficiales)
  - `pdfUrl`, `pagina`, `textoOriginal`, `resumen`
  - `lat`, `lng` (aproximados), `estado` (`pendiente_revision` | `publicado`), `confianza`
- **suscripcion_push:** dirección de notificaciones del navegador (`endpoint`, `p256dh`, `auth`) y municipio, **sin cuenta de usuario ni datos personales**. Qué municipios sigue cada quien se guarda en su teléfono (localStorage).
- **Municipio / Localidad:** catálogo con coordenadas (carga inicial desde INEGI).

Reglas de lectura: cualquiera puede leer todos los avisos sin iniciar sesión, también los `pendiente_revision` (decisión del 17 dic: esperar la revisión de un admin se come días de un plazo de cinco); no hay revisión humana (decisión del 20 dic): los avisos se publican tal como los extrae la IA, y la ficha solo advierte cuando la `confianza` es `baja`. La tabla `administrador` y sus reglas siguen en la base, sin pantalla. Las suscripciones: el público solo puede darlas de alta (insert); nadie las lee desde la app; la ingesta las lee y borra las muertas (404/410).

---

## 7. Reglas de trabajo

1. **Usa el skill `aws-amplify`** para todo lo de Amplify. Si no lo encuentras, detente y avísame.
2. **Pregunta antes de** crear recursos de AWS que cuesten dinero fuera del plan gratuito, borrar recursos o tocar la configuración de facturación.
3. **Nunca subas secretos al repo** (llaves, `.env`, `.secrets/`, `amplify.local.json`). Revisa `.gitignore`.
4. Textos de la interfaz **en inglés** (decisión del 21 dic: el jurado tiene que entender lo que ve), claros y cortos; la versión en español va después del concurso. Los escritos para las autoridades (observaciones, solicitud, denuncia) siempre en español. Accesible: contraste suficiente, botones grandes en celular.
5. **No inventes datos.** Cada aviso muestra siempre la liga al PDF original y su página, y la leyenda "Automatically extracted; check the official document" (en español: "Información extraída automáticamente; verifica en el documento oficial").
6. Kanan solo publica lo que ya es público en el Diario Oficial. Sin datos personales adicionales.
7. Maneja errores visibles: PDF inexistente, OCR vacío, respuesta inválida de Bedrock, sin conexión.
8. Commits pequeños y descriptivos, en español. Explícame en pocas palabras qué hiciste y por qué al terminar cada tarea.
9. Si algo del plan no se puede hacer como está escrito, dímelo antes de improvisar.

---

## 8. Evidencia del skill (requisito del concurso)

Guarda todo en `docs/evidencia/`:

- La salida de `aws agent-toolkit list-installed-skills`, donde aparezca `aws-amplify`.
- Capturas de sesiones donde se carga el skill.
- Un registro breve en `docs/evidencia/BITACORA.md`: fecha, tarea y si se usó el skill.

---

## 9. Primera tarea: configurar el repositorio

Hazlo paso a paso y confírmame cada uno:

1. Verifica las herramientas: Node 20+, Git, AWS CLI 2.35+, credenciales de AWS configuradas y el skill `aws-amplify` instalado. Guarda la evidencia.
2. Crea el proyecto Amplify Gen 2 con React + Vite + TypeScript en esta carpeta.
3. Estructura:
   - `amplify/` (backend: auth, data, storage, functions)
   - `src/` (frontend)
   - `scripts/prueba-datos/` (pruebas con PDFs reales)
   - `docs/` (`PLAN.md`, `evidencia/`, `arquitectura.md`)
4. `.gitignore` adecuado (`node_modules`, `.env*`, `.amplify`, salidas locales).
5. Linter y formateador (ESLint + Prettier), con scripts en `package.json`.
6. `README.md` inicial: qué es Kanan, cómo correrlo (`npx ampx sandbox`, `npm run dev`) y una sección "Cómo se construyó".
7. Primer commit y conexión con el repositorio de GitHub que te indique.
8. Despliega una página "Kanan — próximamente" en Amplify Hosting conectada a la rama `main` y dame la URL pública.

**Segunda tarea (prueba de datos):** un script en `scripts/prueba-datos/` que:

1. Descargue las ediciones del `2026-06-01` y del `2026-08-19`.
2. Encuentre en el sumario la página del aviso de la SDS.
3. Pase esa página por Textract.
4. Mande el texto a Bedrock con un prompt que devuelva JSON con los campos del modelo `Aviso`.

Criterio de éxito: municipio, expediente y fecha correctos en ambos avisos.

---

## 10. Plan por semanas

| Semana | Fechas         | Meta                                                                                        |
| ------ | -------------- | ------------------------------------------------------------------------------------------- |
| 0      | 16–20 dic      | Herramientas, repo, despliegue inicial, prueba de datos                                     |
| 1      | 21–27 dic      | Ingesta automática diaria a Amplify Data                                                    |
| 2      | 28 dic – 3 ene | Mapa, fichas, botón "Compartir por WhatsApp"                                                |
| 3      | 4–10 ene       | Alertas sin cuenta (notificaciones del navegador), pruebas con usuarios                     |
| 4      | 11–14 ene      | Congelar funciones, README, video, artículo, entrega                                        |

El plan completo y actualizado está en `docs/PLAN.md`.
