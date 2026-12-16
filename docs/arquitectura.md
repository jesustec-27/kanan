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
| PDFs descargados | Amplify Storage (S3) | `amplify/storage/resource.ts` |
| Ingesta diaria y alertas | Amplify Functions (Lambda) | `amplify/functions/` |
| OCR | Amazon Textract | desde la función diaria |
| Extracción a JSON | Amazon Bedrock | desde la función diaria |
| Mapa | MapLibre + Amazon Location Service | `src/` |
| Correo | Amazon SES | desde la función de alertas |

## Decisiones

- **Gen 2, no Gen 3.** El plan pide AppSync + DynamoDB, funciones programadas y
  Storage; eso es Gen 2. Gen 3 (`amplify.jsonc`) ya es el camino que AWS recomienda
  por defecto, pero su backend es Postgres administrado y no corresponde a este diseño.
- **La ubicación es aproximada.** Los avisos no traen coordenadas: se usa el centro de
  la localidad según el catálogo de INEGI. Cada ficha lo dice y liga al PDF original.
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
