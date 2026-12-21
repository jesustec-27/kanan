# Bitácora del skill `aws-amplify`

Registro de cada sesión de trabajo: qué se hizo y si se usó el skill del
Agent Toolkit for AWS. Es la prueba que pide el concurso.

| Fecha | Tarea | ¿Se usó el skill `aws-amplify`? | Evidencia |
| --- | --- | --- | --- |
| 2026-12-16 | Instalar AWS CLI 2.44.1 y el skill `aws-amplify` (v3) en Claude Code | Instalación | `01-add-skill-aws-amplify.txt`, `02-herramientas-y-skills.txt` |
| 2026-12-16 | Crear el proyecto Amplify Gen 2 con React + Vite + TypeScript, estructura del repo, linter y formateador | Sí: el skill decidió Gen 2 vs Gen 3 y dictó el orden de scaffolding (`npm create vite` → `npm create amplify@latest -y` → `ampx sandbox --once`) y las reglas de `.gitignore` | esta bitácora, `docs/arquitectura.md` |
| 2026-12-16 | Desplegar la página "próximamente" en Amplify Hosting conectada a `main` | Sí: el skill dictó la secuencia `create-app` → rol de servicio de IAM (con protección de confused deputy) → `create-branch` → `start-job`, y el `baseDirectory: dist` de Vite | `03-amplify-hosting-app.json`, <https://main.d1u13qwtnbl9gt.amplifyapp.com> |

## Notas de las sesiones

**2026-12-16.** El primer build falló: `npm ci` no se sincroniza con
`package-lock.json` por el árbol de dependencias de dev del CLI de Amplify
(`Missing @aws-cdk/toolkit-lib@1.19.0 from lock file`), ni regenerando el lock
desde cero. Se cambió `amplify.yml` a `npm install`. Segundo build: SUCCEED.

**2026-12-16 (segunda tarea).** Script `scripts/prueba-datos/prueba-aviso.ts`:
Diario Oficial → sumario → Textract → Bedrock (Nova Micro) → JSON. El skill
`aws-amplify` no se usó aquí: la tarea no toca recursos de Amplify, solo SDKs de
AWS. Resultado: 2 de 2 avisos con municipio, expediente y fechas correctos.

**2026-12-16 (ampliación a 9 ediciones).** Se corrieron las 7 ediciones restantes
de 2026. Aparecieron cuatro fallas del script, todas corregidas y verificadas
contra el texto del OCR: el renglón del sumario también viene en plural
("SE OTORGAN PLAZOS PARA CONSULTAS PÚBLICAS"), el sitio responde 200 con HTML
cuando el PDF no existe, un mismo día puede tener varias ediciones, y una
edición puede traer varios avisos. Resultado final: 11 avisos de 7 ediciones,
11 de 11 con municipio y expediente correctos.

**2026-12-16 (modelo de datos).** Esquema de Amplify Data con los modelos `Aviso`
y `Suscripcion`, y el grupo `admin` en Auth. Sí se usó el skill `aws-amplify`:
de ahí salieron las reglas de autorización (`allow.guest().to(['read'])` frente a
`allow.publicApiKey()`, que caduca y habría tumbado la app a mitad del juicio),
el modo `identityPool` por omisión y la advertencia de que el acceso de invitado
viene encendido de fábrica. Desplegado con `npx ampx sandbox --once` tras el
bootstrap de CDK, y verificado con `scripts/prueba-datos/prueba-permisos.ts`:
3 de 3 reglas se comportan como se esperaba contra el backend real.

**2026-12-16 (función diaria).** `ingesta-diaria`: función programada que lee el
Diario Oficial y guarda los avisos en Amplify Data. Sí se usó el skill
`aws-amplify`: de ahí salieron la forma de `defineFunction` (el `runtime` va como
número, el horario como cron en la misma propiedad), el patrón de
`getAmplifyDataClientConfig` para escribir desde el Lambda, y la pista de que el
permiso de datos va con `allow.resource()`. Verificado de punta a punta: 11
avisos de 7 ediciones de 2026 guardados, con coordenadas correctas, y cuatro
recargas sin duplicados.

**2026-12-16 (días inhábiles).** Calendario oficial de días inhábiles para
calcular la fecha límite, con su base legal. El skill `aws-amplify` no se usó
aquí: la tarea fue de investigación jurídica y de lógica de fechas, sin tocar
recursos de Amplify. Sí se usó el pipeline de la app para leer el acuerdo, que
viene escaneado en el Diario Oficial del 5 de diciembre de 2025.

**2026-12-17 (mapa y fichas, semana 2).** Mapa con MapLibre y Amazon Location,
lista con filtro por municipio, ficha con cuenta regresiva en días hábiles y
botón de compartir por WhatsApp. Sí se usó el skill `aws-amplify`. De ahí
salieron el despliegue del backend desde la rama (`ampx pipeline-deploy` en
`amplify.yml` y el rol de servicio con `AmplifyBackendDeployFullAccess`,
limitado a las ramas de esta app) y el patrón de geo en Gen 2: no hay
`defineGeo()`, va con `backend.createStack()` y `backend.addOutput()`.
Verificado en la URL pública: 11 avisos cargados por la función de
producción, mapa con mosaicos y fichas sin errores en la consola.

**2026-12-17 (el terreno en la ficha).** Imagen de satélite con el polígono del
aviso y lista de otros proyectos a menos de 10 km. No se usó el skill
`aws-amplify`: el cambio es solo del frontend y usa la llave de mapas que ya
existía (ya permitía `geo-maps:GetStaticMap`); no se tocó el backend.

**2026-12-17 (lo que hay en el terreno).** La función diaria mide con
ESA WorldCover las hectáreas de árboles y otras coberturas dentro del polígono
de cada aviso; nuevo campo `terreno` en `Aviso`. Sí se usó el skill
`aws-amplify` (referencia de funciones Gen 2: dependencias que empaqueta el
build, tiempo de espera y memoria). Probado primero en la sandbox
(`ampx sandbox --once` y recálculo de los 11 avisos) antes de subir a `main`.

**2026-12-18 (terreno en 3D).** La función diaria guarda también dónde están
los árboles (campo `terrenoCeldas`, cuadros de 10 m en corridas por fila) y la
app los levanta en 3D en computadora: mapa satelital, albarrada sobre la orilla
del terreno y el escenario rotulado «Si se desmonta». Se usó el skill
`aws-amplify` (Gen 2: campo nuevo en Amplify Data). Probado primero en la
sandbox (`ampx sandbox --once` y recálculo de los 11 avisos) antes de subir a
`main`.

**2026-12-18 (monte en juego y rediseño en widgets).** La función diaria mide
también una franja de 100 m alrededor de cada terreno (efecto de borde) y guarda
dónde están esos árboles; la app suma «monte en juego» (adentro + franja) como
estimación rotulada. Rediseño: mapa como tarjeta grande con controles de vidrio
y la información en widgets. Se usó el skill `aws-amplify` (Gen 2, sandbox
primero; hubo que renovar la sesión SSO) antes de subir a `main`.

**2026-12-18 (qué tan grave y qué preguntar en la MIA).** Cada ficha muestra un
nivel de impacto (bajo a muy alto) calculado con reglas fijas y sus razones
(tipo de proyecto, tamaño, árboles medidos, manglar o humedal), y una
explicación en palabras sencillas más 4 a 6 preguntas para la MIA, redactadas
por Bedrock (Nova Lite) con hechos por tipo de proyecto escritos a mano. Se usó
el skill `aws-amplify` (Gen 2: campo `impacto` en Amplify Data y permiso de
Bedrock para un segundo modelo). Probado en la sandbox (11 de 11 avisos
explicados) antes de subir a `main`.

## 2026-12-18 · Cenotes cerca y proyectos federales (rama `cenotes-y-semarnat`)

Cenotes conocidos (Cenote Atlas, ODbL) dentro o a 1 km de cada terreno, en la
ficha, el mapa 3D y el nivel de impacto. Segunda fuente: la Gaceta Ecológica de
Semarnat, con los proyectos de Yucatán que entran a evaluación federal, leídos
del PDF y pasados a JSON con Bedrock (Nova Lite, un renglón a la vez). Se usó el
skill `aws-amplify` (Gen 2: campos opcionales `cenotes`, `fuente` y `modalidad`
en Amplify Data, y la función diaria revisa también la gaceta). Probado en la
sandbox con las gacetas 55 a 62 de 2026; aún no se une a `main`.

## 2026-12-18 · Proyectos federales: zona aproximada y monte en juego

Los federales se ubican en la localidad que dice la gaceta (catálogo de 9,785
localidades de INEGI) o en la cabecera. Se mide con WorldCover un círculo de
2 km (o 5 km) alrededor, se lee el desmonte que la gaceta declara y, si no lo
dice, se estima con la superficie del predio, marcado como estimación. El mapa
vuela a la zona punteada al elegirlos. Se usó el skill `aws-amplify` (Gen 2:
campo opcional `entorno` en Amplify Data). Probado en la sandbox con las
gacetas 55 a 62; aún no se une a `main`.

## 2026-12-18 · Cenotes y proyectos federales en producción

Unión de `cenotes-y-semarnat` a `main` con `--no-ff` (c1d3db6; se deshace con
`git revert -m 1 c1d3db6`). Despliegue de Amplify Hosting (job 29) correcto.
En producción: terreno y cenotes recalculados (8 de 11 avisos con terreno),
gacetas de Semarnat 55 a 62 cargadas (24 proyectos) e impacto explicado en 35
de 35. Se usó el skill `aws-amplify` (Gen 2).

## 2026-12-18 · Alertas de desmonte y denuncia (rama `desmonte-y-denuncia`)

Cada mañana la función diaria consulta las alertas de pérdida de vegetación de
Global Forest Watch (UMD GLAD DIST-ALERT, alta confianza, desde media hectárea)
dentro del polígono de cada aviso, un año antes y después de publicado. La
ficha muestra «Posible desmonte» y una denuncia popular ante Profepa ya
escrita (art. 190 LGEEPA), que la persona revisa y envía. Se usó el skill
`aws-amplify` (Gen 2: secreto `GFW_API_KEY` con `secret()` en la función y
campo opcional `alertas` en Amplify Data). Probado en la sandbox: 8 terrenos
revisados, 2 con alertas. Aún no se une a `main`.

## 2026-12-18 · Alertas de desmonte y denuncia en producción

Unión de `desmonte-y-denuncia` a `main` con `--no-ff` (9be0570; se deshace con
`git revert -m 1 9be0570`). Despliegue de Amplify Hosting (job 31) correcto.
Secreto `GFW_API_KEY` de la rama main en Parameter Store (SecureString). La
ruta correcta la marca `AMPLIFY_SSM_ENV_CONFIG` de la función
(`…/main-branch-<hash>/…`). Revisión en producción: 8 terrenos, 2 con
alertas (030/2026 y 220/2025). Se usó el skill `aws-amplify` (Gen 2).

## 2026-12-19 · Mudanza de Gen 2 a Gen 3 (rama `gen3`)

Se usó el skill `aws-amplify` (Gen 3). `aws amplifygen3 local init --type fullstack`,
migración con la tabla `aviso`, la tabla `administrador` y sus reglas por fila (`anon`
lee; solo administradores escriben), cliente `@aws-amplifygen3/backend-client-js` en
la app y en la ingesta. La ingesta diaria pasó a una Lambda con regla de EventBridge
(`ingesta/plantilla.yaml`), porque Gen 3 no tiene tareas programadas. Probado en local:
la ingesta del 2026-06-01 (Textract + Bedrock) guardó 007/2026; `prueba-permisos.ts`,
4 de 4 reglas bien. `aws amplifygen3 create` y `deploy` a `preview`
(https://preview-bqoy--kanan-luum.amplify.app): migración aplicada, 35 avisos copiados
de DynamoDB, reglas bien contra el backend en la nube.

## 2026-12-19 · Gen 3 en producción; Gen 2 apagado

Se usó el skill `aws-amplify` (Gen 3). `aws amplifygen3 deploy -e production`:
<https://kanan-luum.amplify.app>, migración aplicada, 35 avisos copiados de DynamoDB,
`prueba-permisos.ts` 4 de 4 contra producción. Pila `kanan-ingesta` (CloudFormation):
la Lambda escribió 007/2026 en producción (13 s) y revisó alertas de desmonte (8
terrenos, 2 con alertas, igual que en Gen 2). Llave del mapa `kanan-mapa-gen3`: 200 desde
el sitio, 403 desde otro; su valor entra al build como `VITE_MAPA_LLAVE`. Gen 2: horario
de la ingesta desactivado y despliegue automático de `main` apagado; no se borró nada.
`gen3` unida a `main` (fd3d469).

## 2026-12-19 · Gen 3 conectado a GitHub

App de AWS Amplify instalada en GitHub, solo para `jesustec-27/kanan`.
`aws amplifygen3 app edit --git . --git-branch main`: production despliega cada push a
`main`; preview, cada push a otra rama. Se usó el skill `aws-amplify` (Gen 3).

## 2026-12-19 · Gen 2 borrado

Se borraron la app Gen 2 `d1u13qwtnbl9gt`, las pilas de su rama `main` y del sandbox
(DynamoDB, AppSync, Cognito sin usuarios, función diaria), sus dos llaves del mapa
(`delete-key --force-delete`: Location pide 90 días sin uso para borrar una llave sin
vencimiento), las copias de `GFW_API_KEY` en Parameter Store y el rol
`AmplifyBackendRole-d1u13qwtnbl9gt`. Queda `CDKToolkit` (bootstrap de CDK de la cuenta).
Corrida diaria completa de la Lambda en la nube: sábado sin edición del Diario Oficial,
la gaceta 63-2026 aún no sale, alertas en 8 terrenos (2 con alertas). 26 s.

## 2026-12-19 · Alarma por correo si falla la ingesta

`ingesta/plantilla.yaml`: tema de SNS con suscripción por correo y alarma de CloudWatch
`kanan-ingesta-fallo` (errores de la Lambda ≥ 1 en 5 minutos, incluido pasarse del
tiempo). También avisa cuando vuelve a estar bien. El correo entra como parámetro
(`CORREO_ALERTAS`) y no se guarda en el repo.

## 2026-12-20 · Generador de observaciones; WhatsApp Business descartado

Ficha de avisos estatales: "Escribe tus observaciones" arma el escrito para la SDS con lo
que la persona escribe y las preguntas para la MIA que marca (`src/observaciones.ts`).
Se consultó el skill `aws-amplify` (Gen 3, integración de Bedrock): una app Vite sin
código de servidor tendría que exponer un servicio público para llamar a Bedrock, así que
el generador reusa las preguntas que Bedrock ya redacta en la ingesta. Las alertas van
solo por correo; se quitó WhatsApp Business del plan.

## 2026-12-20 · Ficha: un solo bloque para participar

"Cómo pedir la consulta pública", "Cómo opinar", "Qué preguntar al revisar la MIA" y la
denuncia se juntaron en un bloque "Participa" justo después del plazo: una línea con qué
entregar, dónde y hasta cuándo; botón principal con el color del plazo para el escrito y
botón secundario para denunciar. Las razones del nivel de impacto quedan plegadas. Skill
`impeccable` (no se usó `aws-amplify`: no tocó Amplify).

## 2026-12-20 · Notificaciones del navegador por municipio

Se usó el skill `aws-amplify` (Gen 3): `aws amplifygen3 local migration create` para la
tabla `suscripcion_push` (el público solo hace insert; nadie lee; solo direcciones de
servicios de notificaciones), y despliegue de la rama `notificaciones` al entorno
`preview`. `prueba-permisos.ts` contra preview: 8 de 8. Hallazgo: con solo `insert`, el
público no puede hacer upsert (`ON CONFLICT` pide leer la tabla): la app hace insert
simple y toma el 409 como "ya estaba". Prueba de punta a punta en Chrome sin ventana
sobre preview: suscripción a Ucú, envío con `prueba-notificacion.ts` → FCM 201; después
de "Dejar de recibir" → 410. Llave privada VAPID en Parameter Store
(`/kanan/VAPID_PRIVADA`). Ícono propio (albarrada con árbol) en lugar del logo de Vite.

## 2026-12-20 · README para el jurado

`README.md` reescrito en inglés: problema, funciones, arquitectura, servicios de AWS,
confianza y privacidad, reglas de acceso, manejo de errores, metodología, cómo se
construyó (skill `aws-amplify` y evidencia), cómo correrlo, pruebas, fuentes de datos,
costo y límites. Capturas tomadas del sitio de producción (`docs/capturas/`). No tocó
Amplify; no se usó el skill.

## 2026-12-20 · La app aguanta el traductor del navegador

Para jueces que no hablan español: arreglos para que el traductor de Chrome no
tumbe la app ni congele textos, y para que el filtro y las notificaciones usen
el nombre real del municipio. Detalle en `docs/arquitectura.md`. No tocó
Amplify; no se usó el skill.

## 2026-12-21 · Interfaz en inglés para el jurado

Todos los textos de la app (`src/`), el título, el manifiesto, las razones del nivel de
impacto y el texto de las notificaciones pasan a inglés. Los escritos para la SDS,
Semarnat y Profepa siguen en español. La explicación y las preguntas de la IA se traducen
al inglés con Bedrock (Nova Lite) en la ingesta y se guardan en `impacto.en`, en la misma
columna JSON (sin migración); modo `{"traducirImpacto":true}` para los avisos que ya
estaban. README actualizado con capturas nuevas. No tocó la configuración de Amplify; no
se usó el skill.
