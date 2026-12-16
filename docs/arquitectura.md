# Arquitectura de Kanan

Todo vive en un solo proyecto de **Amplify Gen 2**: el hosting, el login, la base de
datos, los archivos y las funciones. Textract y Bedrock se llaman desde la función
diaria. Región: `us-east-1`.

```
Cada mañana (7:00 en Mérida = 13:00 UTC), automático:

  Diario Oficial (PDF)
         │  descarga 2026-MM-DD_N.pdf (prueba N = 1..5)
         ▼
  Función diaria (Lambda, programada)
         │  1. lee el sumario y busca "SE OTORGA PLAZO PARA CONSULTA PÚBLICA"
         │  2. guarda el PDF en S3 (Amplify Storage)
         ▼
  Textract  ──►  texto de la página del aviso (suele venir escaneada)
         ▼
  Bedrock (modelo pequeño)  ──►  JSON con los campos del modelo Aviso
         ▼
  Amplify Data (AppSync + DynamoDB)
         │
         ├──────────────────────────────┐
         ▼                              ▼
  App web (React + Vite)        Función de alertas
  mapa, fichas, cuenta              │
  regresiva                         ▼
         │                   SES (correo) / WhatsApp
         ▼                          │
      Persona  ◄────────────────────┘
         │
         ▼
  Botón "Compartir por WhatsApp" (liga wa.me) → grupos de la colonia o ejido
```

## Piezas

| Pieza | Servicio | Dónde vive en el repo |
| --- | --- | --- |
| Hosting y CI/CD | Amplify Hosting (rama `main`) | consola de Amplify |
| Login por correo | Amplify Auth (Cognito) | `amplify/auth/resource.ts` |
| Avisos y suscripciones | Amplify Data (AppSync + DynamoDB) | `amplify/data/resource.ts` |
| Ingesta diaria y alertas | Amplify Functions (Lambda) | `amplify/functions/` |
| OCR | Amazon Textract | desde la función diaria |
| Extracción a JSON | Amazon Bedrock | desde la función diaria |
| Mapa | MapLibre + Amazon Location Service | `src/` |
| Correo | Amazon SES | desde la función de alertas |

## Decisiones

- **Gen 2, no Gen 3.** El plan pide AppSync + DynamoDB, funciones programadas y
  Storage; eso es Gen 2. Gen 3 (`amplify.jsonc`) ya es el camino que AWS recomienda
  por defecto, pero su backend es Postgres administrado y no corresponde a este diseño.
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
