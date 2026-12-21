# Plan del hackathon: Kanan

Dec 16, 2026 @Jesús

## Resumen y fechas clave

Kanan ("cuidar" en maya) es una app web que avisa a vecinos y organizaciones de Yucatán cuando un proyecto entra a consulta pública de impacto ambiental, antes de que se venza el plazo de cinco días hábiles. Se presenta en [Amplify Your Ideas](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas-competition), categoría _social good_.

**El problema.** La Secretaría de Desarrollo Sustentable (SDS) publica cada solicitud de permiso ambiental en el Diario Oficial del Estado. Desde ese día corren cinco días hábiles para revisar la Manifestación de Impacto Ambiental (MIA), y solo en persona, en sus oficinas del centro de Mérida. Casi nadie se entera a tiempo.

**Qué hace la app:** lee el Diario Oficial cada día, extrae los avisos con IA, los pone en un mapa con cuenta regresiva y avisa a quien sigue ese municipio.

| Fecha                                | Qué pasa                                           |
| ------------------------------------ | -------------------------------------------------- |
| 16–20 dic 2026                       | Preparación y prueba con PDFs reales               |
| 21 dic – 10 ene                      | Construcción en tres semanas                       |
| 14 ene 2027                          | Entrega propia (un día de margen)                  |
| 15 ene 2027, 23:59 hora del Pacífico | Cierre oficial (01:59 del 16 ene en Mérida)        |
| Semana del 18 ene                    | Filtro 1: top 100                                  |
| Semana del 25 ene                    | Filtro 2: 50 finalistas                            |
| Semana del 1 feb                     | Una semana para corregir con comentarios de jueces |
| Semana del 22 feb                    | Ganadores                                          |

**Requisitos de entrega:**

- App web desplegada en AWS Amplify, dentro del plan gratuito.
- La app tiene que funcionar en su URL pública durante todo el juicio.
- Prueba de que el skill de Amplify del Agent Toolkit for AWS se instaló y se usó para construirla.
- Repositorio en GitHub con README.
- Video de menos de 3 minutos con la app funcionando.
- Artículo de más de 500 palabras.
- Etiqueta `#social-good`, obra original y nunca publicada.

**Evaluación:** innovación técnica, ejecución, utilidad para un usuario concreto, y creatividad del video y el artículo. Cada criterio vale 25 %.

## Quién hace qué: tú, la IA de AWS y Claude

La "IA de AWS" que exige el concurso no construye la app sola. Es un complemento para el asistente de programación que tú manejes; tú decides qué se construye y revisas lo que escribe.

**1. Agent Toolkit for AWS: la IA que te ayuda a construir.** Es un paquete de _skills_ (instrucciones expertas) y un servidor MCP que se instala dentro de un asistente de código: [Kiro, Claude Code, Cursor o Codex](https://aws.amazon.com/products/developer-tools/agent-toolkit-for-aws/). El skill [aws-amplify](https://www.skills.sh/aws/agent-toolkit-for-aws/aws-amplify) le enseña al asistente a usar bien Amplify Gen 2: login, base de datos, archivos, funciones y despliegue. Tú le pides algo ("agrega suscripciones por municipio"), él escribe el código y tú lo pruebas y corriges.

**2. Amazon Bedrock y Textract: la IA dentro de tu app.** Es otra cosa. Textract lee el texto de las páginas escaneadas del Diario Oficial. Bedrock (un modelo de lenguaje) convierte ese texto en datos: municipio, expediente, tipo de proyecto y fecha límite. Esto corre en la nube cada día, ya con la app publicada.

**3. Claude (este chat): tu copiloto de planeación.** Investigo, armo el plan y te ayudo a redactar los prompts del asistente y de Bedrock. También reviso código y errores que me pegues, y te ayudo con el guion del video y el artículo. No tengo acceso a tu cuenta de AWS ni a tu computadora, así que no ejecuto nada ahí.

**4. Tú: el responsable del proyecto.** Creas las cuentas, instalas las herramientas, guías al asistente, pruebas cada función, hablas con usuarios reales, grabas el video y entregas.

**Qué asistente usar.** Kiro es el asistente de AWS; usarlo luce bien ante jueces de AWS. Claude Code también es compatible oficialmente. Elige el que puedas pagar o ya tengas, y no lo cambies a mitad del proyecto.

**Cómo probar que usaste el skill.** Las reglas no dicen en qué formato. Guarda evidencia desde el primer día:

- Captura del comando `aws agent-toolkit list-installed-skills` donde aparezca `aws-amplify`.
- Capturas de sesiones donde el asistente carga el skill.
- Una sección "Cómo se construyó" en el README y en el artículo.
- Pregunta en el foro o canal del concurso qué formato esperan.

## Arquitectura

Desde el 19 dic todo vive en Amplify Gen 3 (hosting, base de datos y login), salvo la función programada, que es una Lambda aparte porque Gen 3 no tiene tareas programadas (ver `docs/arquitectura.md`). Textract y Bedrock se llaman desde la función diaria.

```
Cada mañana (7:00 en Mérida), automático:
Diario Oficial (PDF) → Función diaria (Lambda) → Textract → Bedrock → Amplify Data
                                                                         │
                         ┌───────────────────────────────────────────────┤
                         ▼                                               ▼
                  App web (mapa, fichas)               Notificaciones (en la ingesta)
                         │                                               │
                         ▼                                               ▼
                      Persona  ◄───────────────────────────  Notificación del navegador
                         │
                         ▼
             Compartir por WhatsApp → grupos locales (colonia, ejido)
```

La fila de arriba corre sola cada mañana. La de abajo es lo que ve la gente: el mapa, la alerta y el botón para reenviar el aviso a los grupos del pueblo.

## Plan semana a semana

El orden protege lo más riesgoso: primero se comprueba que los datos se pueden leer, y solo después se construye la app. Cada semana cierra con algo funcionando en la URL pública.

### Semana 0 · 16–20 dic · Preparación y prueba de datos

Meta: saber si la idea es viable antes de invertir tres semanas.

- [x] Revisar en la pestaña Rules del concurso que México sea elegible.
- [x] Crear o revisar el perfil en builder.aws.com.
- [x] Crear la cuenta de AWS y una alerta de presupuesto de 10 USD (AWS Budgets).
- [x] Instalar Node 20+, Git, AWS CLI 2.35 o más reciente y el asistente de código. **Hecho:** AWS CLI 2.44.1 por Homebrew, Claude Code como asistente.
- [x] Correr `aws configure agent-toolkit`, instalar `aws-amplify` y guardar la captura de prueba. **Hecho:** `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` (v3); salida guardada en `docs/evidencia/`.
- [x] Activar en Bedrock el acceso a un modelo (por ejemplo, Claude Haiku o Amazon Nova) en us-east-1. **Hecho:** no hubo que solicitar acceso, en esta cuenta los modelos serverless ya venían habilitados. Verificados con una llamada real: `amazon.nova-micro-v1:0`, `amazon.nova-lite-v1:0` y `us.anthropic.claude-haiku-4-5-20251001-v1:0` (este último solo existe como inference profile, de ahí el prefijo `us.`).
- [x] Descargar 8–10 ediciones del Diario Oficial con avisos de la SDS (lista en la sección de pendientes). **Hecho: 9 ediciones**, 7 de ellas con avisos de la SDS. El script las baja solas: `npx tsx scripts/prueba-datos/prueba-aviso.ts`.
- [x] Prueba manual: pasar 3 páginas por Textract en la consola y pegar el texto en Bedrock con un prompt de extracción. **Hecho, pero automatizado:** 4 páginas por Textract desde el script, no a mano en la consola.
- [x] Decisión: si 3 de 3 avisos salen con municipio, expediente y fecha correctos, se sigue. Si no, ver plan B. **Se sigue:** 2 de 2 avisos correctos (municipio, expediente y fechas). Falta ampliar a las otras 7 ediciones.
- [x] Crear el repo en GitHub y el proyecto Amplify Gen 2 (React + Vite) con el asistente; primer despliegue a la URL pública. **Hecho:** <https://github.com/jesustec-27/kanan> y <https://main.d1u13qwtnbl9gt.amplifyapp.com>.
- [ ] Vigilar el Diario Oficial hasta fin de diciembre: en cuanto la Secretaría de Administración y Finanzas publique el **calendario de días inhábiles 2027**, agregarlo a `compartido/dias-inhabiles.ts` con su edición y página. Hasta entonces, los plazos de 2027 salen marcados como aproximados.
- [ ] ~~Empezar el trámite de WhatsApp Business en Meta.~~ **Descartado el 20 dic:** demasiado trámite para el plazo. Las alertas van por notificaciones del navegador; el botón "Compartir por WhatsApp" (`wa.me`) se queda.

### Semana 1 · 21–27 dic · Ingesta automática

Meta: que cada mañana los avisos nuevos lleguen solos a la base de datos. Cuenta con 24–25 dic perdidos por Navidad.

**Hecha completa el 16 de diciembre, cinco días antes de lo planeado.**

- [x] Modelo de datos en Amplify Data: `Aviso` y `Suscripcion`. **Cambios frente a este borrador:** se quitó `resumen` (`descripcion` ya lo cubre) y se agregaron `coordenadasUtm`, `lat`, `lng`, `tablajes`, `superficieM2` y `confianza`, porque la prueba de datos demostró que los avisos sí traen esa información. El `Aviso` se identifica por su expediente, así que recargar un día actualiza en vez de duplicar.
- [x] Función programada diaria (Amplify Function con horario, 7:00 en Mérida). **Sin S3:** Textract acepta el PDF en bytes y el documento original ya es público y permanente en el sitio del Estado, así que guardarlo otra vez sería una copia de algo ya publicado (ver `docs/arquitectura.md`).
- [x] Detectar en el índice la línea "SE OTORGA PLAZO PARA CONSULTA PÚBLICA" y su número de página. **Ojo:** también viene en plural, "SE OTORGAN PLAZOS PARA CONSULTAS PÚBLICAS", cuando la edición trae varios avisos; buscar solo el singular perdía 4 de 7 ediciones, y en silencio.
- [x] Textract sobre esa página, y Bedrock para devolver JSON con los campos del modelo. El aviso ocupa dos páginas, no una: el expediente está en la segunda.
- [x] Calcular la fecha límite contando cinco días hábiles (sin fines de semana ni días inhábiles oficiales). **Hecho con el calendario oficial:** el de 2026 sale del oficio SAF/1301/2025 (D.O. 2025-12-05, pág. 6) y las reglas generales del artículo 55 de la Ley de Actos y Procedimientos Administrativos. El de 2027 **aún no se publica**: mientras tanto, los avisos de 2027 llevan la fecha marcada como aproximada y la ficha lo dirá.
- [x] Cargar los avisos de 2026 ya conocidos para tener datos de demo. **No hizo falta a mano:** se invocó la misma función diaria con cada fecha. Hay 11 avisos en la base, de 7 ediciones.
- [x] Guardar siempre la liga al PDF original y la página, para verificar. También se guarda el texto completo del OCR en `textoOriginal`.

### Semana 2 · 28 dic – 3 ene · Mapa y fichas

Meta: que una persona entre y entienda en 10 segundos qué está en consulta cerca de ella.

**Lo principal, hecho el 17 de diciembre.** Ya está en la URL pública, con su propio backend.

- [ ] ~~Ubicación aproximada con el catálogo de INEGI.~~ **No hizo falta por ahora:** los 11 avisos traen coordenadas UTM. Un aviso sin coordenadas sale en la lista, pero no en el mapa. El catálogo se agrega si aparece uno así.
- [x] Mapa (MapLibre con Amazon Location Service) con un punto por aviso, en color según los días hábiles que quedan. Al filtrar por municipio, el mapa se encuadra en sus avisos.
- [x] Ficha de cada proyecto: qué es, dónde, cuántos días hábiles quedan, dónde consultar la MIA y la liga al aviso original con su página. **El horario no viene en los avisos:** en vez de inventarlo, la ficha da el teléfono de la SDS que sí viene en el pie del aviso.
- [x] Botón "Compartir por WhatsApp" con mensaje listo para reenviar (`wa.me`). La liga abre directo la ficha (`?aviso=<expediente>`).
- [x] Lista y filtro por municipio; diseño pensado primero para celular.
- [x] Aviso visible: "Información extraída automáticamente; verifica en el documento oficial". Sin revisión humana (decisión del 20 dic): la ficha solo advierte cuando la IA leyó el aviso con confianza baja.
- [x] Pasada de animación (skill `genjutsu`, modo `cast`) y revisión final de diseño (skill `impeccable`). **Hecho:** la ficha sube y baja como hoja y el mapa vuela al municipio. Se corrigieron todos los hallazgos de la revisión: el botón atrás, el mapa que fallaba en silencio, búsqueda, copia sin conexión y nombres largos (ver `docs/arquitectura.md`).

### Semana 3 · 4–10 ene · Alertas y pulido

Meta: cerrar el ciclo completo, del aviso publicado a la notificación.

- [x] **Decisión del 18 dic: sin login para el público.** Cualquiera entra y lee todo desde su celular, sin cuenta ni contraseña. Amplify Auth se queda solo porque da el acceso de invitado (`allow.guest()`) y el grupo `admin`; no hay pantalla de login.
- [x] Alertas sin cuenta: **notificaciones del navegador** (decisión y construcción del 20 dic). La persona elige su municipio y toca "Avisarme"; la ingesta diaria avisa de cada proyecto nuevo con plazo abierto. Gratis, sin cuenta, sin correo ni dominio. El correo se descartó: un remitente de Gmail o Outlook por SES cae en spam, y un dominio propio cuesta. **Límite:** en iPhone solo funciona con Kanan agregada a la pantalla de inicio. Prueba: `scripts/prueba-datos/prueba-notificacion.ts`.
- [x] Generador de observaciones. **Hecho el 20 dic, sin llamar a Bedrock desde la app:** la persona escribe con sus palabras y marca las preguntas para la MIA que Bedrock ya redactó en la ingesta; la ficha arma el escrito para la SDS y lo copia (`src/observaciones.ts`). En los avisos federales arma la solicitud de consulta pública a Semarnat (LGEEPA art. 34; Reglamento, art. 40). Así no hay un servicio público que cualquiera pueda usar para gastar Bedrock.
- [ ] Contador público de impacto: avisos detectados, personas suscritas, alertas enviadas.
- [ ] Pruebas con 3–5 personas reales (vecinos, alguien de un colectivo); anotar qué no entienden y corregir.
- [ ] Manejo de errores: PDF que no existe, OCR vacío, respuesta inválida de Bedrock.

### Semana 4 · 11–14 ene · Entregables

Meta: entregar el 14 de enero con la app estable.

- [ ] Congelar funciones el 11 de enero; solo corregir errores.
- [x] README completo (ver sección de entregables). **Hecho el 20 dic, en inglés para el jurado**, con capturas reales del sitio publicado (`docs/capturas/`). Licencia MIT.
- [x] **Decisión del 21 dic: la interfaz, en inglés.** El jurado tiene que entender lo que ve desde que entra. Los escritos a las autoridades siguen en español. La explicación y las preguntas de la IA se redactan en español y Bedrock (Nova Lite) las traduce al inglés en la ingesta (`impacto.en`); los avisos que ya estaban se tradujeron con `{"traducirImpacto":true}`. Capturas del README tomadas otra vez.
- [ ] Versión en español de la interfaz, con selector de idioma (después del concurso).
- [ ] Grabar el video de menos de 3 minutos.
- [ ] Escribir el artículo de más de 500 palabras.
- [ ] Revisar que la app funcione en celular y computadora, sin sesión iniciada.
- [ ] Enviar el proyecto en Builder Center con `#social-good` el 14 de enero.
- [ ] Dejar la app encendida y vigilada hasta el anuncio de ganadores (semana del 22 feb).

## Pendientes que solo puedes hacer tú

Ninguna IA puede crear tus cuentas, aceptar términos ni hablar con los usuarios por ti. Estos son los primeros, en orden.

**Cuentas y trámites**

- [x] Confirmar la elegibilidad de México en la pestaña Rules.
- [x] Cuenta de AWS con tarjeta; MFA en el usuario raíz y trabajo con un usuario de IAM Identity Center (`jesus`, rol `Admin`, sesión de 12 horas; se renueva con `aws sso login`).
- [x] Alerta de presupuesto de 10 USD. Bedrock y Textract no son gratis, aunque a esta escala cuestan centavos.
- [x] Perfil en builder.aws.com con la etiqueta del concurso.

**Instalación**

- [x] Node 20+, Git, AWS CLI 2.35+ y el asistente elegido. **Hecho:** Node 24.14, Git 2.51, AWS CLI 2.44.1, Claude Code.
- [x] Skill instalado con `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` (v3). No hizo falta `aws configure agent-toolkit`.
- [x] Salida de `aws agent-toolkit list-installed-skills` guardada en `docs/evidencia/02-herramientas-y-skills.txt`, con la bitácora de cada sesión en `docs/evidencia/BITACORA.md`.

**Datos de prueba**

Estas fechas de 2026 tuvieron avisos de consulta de la SDS. El archivo sigue el patrón `yucatan.gob.mx/docs/diario_oficial/diarios/2026/2026-MM-DD_N.pdf`, donde `N` es el número de edición del día (prueba 1, 2, 3…):

- [x] 9 ene, 19 ene, 17 abr, 1 jun, 9 jun, 3 jul, 19 ago, 28 ago, 2 dic. **Las 9 revisadas.** Siete traen avisos (11 en total); el 3 de julio y el 2 de diciembre no tienen a la SDS en el sumario de ninguna de sus ediciones.

**Personas**

- [ ] Hablar con 3–5 usuarios posibles: un vecino de una comisaría, alguien de un colectivo ambiental, alguien de un ejido. Pregunta cómo se enteran hoy de los proyectos y por dónde les gustaría recibir el aviso.
- [ ] Pedir permiso para usar una frase suya en el video.

## Riesgos y plan B

El riesgo más grande es la lectura automática de los avisos; por eso se prueba en la semana 0.

| Riesgo                                                             | Señal                                  | Plan B                                                                                           |
| ------------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| México no es elegible                                              | No aparece en Rules                    | Buscar otro concurso con la misma app; el trabajo no se pierde                                   |
| El OCR o Bedrock leen mal los avisos                               | Menos de 3 de 3 correctos en la prueba | Revisión humana: la IA propone, un administrador confirma con un clic antes de publicar          |
| Cambia la URL del Diario Oficial o falta una edición               | La función no encuentra el PDF         | Reintentar con `_1` a `_5`, registrar el error y permitir carga manual                           |
| Costos fuera del plan gratuito                                     | Alerta de presupuesto                  | Bajar la frecuencia, usar un modelo pequeño y procesar solo páginas de la SDS                    |
| La IA inventa un dato                                              | Campo sin respaldo en el texto         | Mostrar siempre la liga a la página original y marcar "verificar"                                |
| La revisión de finalistas (1–7 feb) choca con tu llegada a Granada | —                                      | Dejar el código ordenado y una lista de mejoras lista antes de viajar                            |

Por ética, la app solo publica lo que ya es público en el Diario Oficial, sin datos personales adicionales.

## Entregables finales

Los tres entregables cuentan la misma historia: un plazo de cinco días que nadie ve, y una app que lo hace visible.

**README del repositorio**

1. Qué problema resuelve, en dos frases, con la liga a la app.
2. Captura del mapa y de una ficha.
3. Arquitectura (el diagrama de este documento).
4. Cómo se construyó: asistente usado, skill `aws-amplify` y capturas de prueba.
5. Cómo correrlo localmente (`npx ampx sandbox`, `npm run dev`).
6. Límites conocidos (ubicación aproximada, avisos que hay que verificar) y siguientes pasos.

**Video de menos de 3 minutos**

1. 0:00–0:25 · El problema: el aviso en el Diario Oficial, cinco días hábiles, consulta solo en persona.
2. 0:25–0:45 · La persona: un vecino o colectivo que se entera cuando ya pasó el plazo.
3. 0:45–2:05 · Demo: mapa, ficha con cuenta regresiva, desmonte y denuncia, compartir por WhatsApp y la notificación en el celular.
4. 2:05–2:35 · Cómo funciona por dentro: Textract, Bedrock y Amplify, y el agente con el skill.
5. 2:35–2:55 · Impacto medido y siguiente paso.

**Artículo de más de 500 palabras.** Tiene que cubrir lo que piden las reglas:

- [ ] Cómo se construyó.
- [ ] El problema.
- [ ] Un momento "ajá" (por ejemplo, descubrir que los avisos vienen escaneados).
- [ ] Un consejo o recurso útil.
- [ ] Lo aprendido.
- [ ] Cuánto cuesta mantenerla al mes (con cifras reales de tu factura de AWS).
