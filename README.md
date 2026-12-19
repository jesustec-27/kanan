# Kanan Lu'um

> _Kanan Lu'um_ significa "cuidar la tierra" en maya.

**Kanan Lu'um avisa a vecinos, ejidos y colectivos de Yucatán cuando un proyecto entra a
consulta pública de impacto ambiental, antes de que se venza el plazo.**

Cuando alguien pide un permiso ambiental en Yucatán (un fraccionamiento, una granja, un
banco de material), la Secretaría de Desarrollo Sustentable publica un aviso en el Diario
Oficial del Estado. Desde ese día corren **cinco días hábiles** para revisar la
Manifestación de Impacto Ambiental, y solo **en persona**, en las oficinas del centro de
Mérida. Casi nadie se entera a tiempo.

Kanan Lu'um lee el Diario Oficial cada mañana, extrae los avisos con IA, los pone en un mapa
con cuenta regresiva y le escribe a quien sigue ese municipio.

🔗 **App en línea:** <https://main.d1u13qwtnbl9gt.amplifyapp.com>

## Estado

En construcción. Diciembre de 2026 — enero de 2027. Hoy la URL muestra una página
"próximamente"; el plan semana a semana está en [`docs/PLAN.md`](docs/PLAN.md).

## Cómo funciona

Una función programada descarga la edición del día, busca en el sumario la línea
"SE OTORGA PLAZO PARA CONSULTA PÚBLICA", pasa esa página por **Amazon Textract**
(los avisos vienen escaneados) y manda el texto a **Amazon Bedrock**, que devuelve el
aviso como JSON: tipo de proyecto, municipio, expediente y plazo. El diagrama completo
está en [`docs/arquitectura.md`](docs/arquitectura.md).

Cada aviso guarda siempre la liga al PDF original y su número de página, y la interfaz
muestra: _"Información extraída automáticamente; verifica en el documento oficial"._

### Cómo se calculan las mediciones de la ficha

- **Monte en juego.** Se dibuja el terreno con las coordenadas del aviso y se cuentan
  los cuadros de 10 m donde el satélite ve árboles (ESA WorldCover 2021). Se hace lo
  mismo en una franja de 100 m alrededor: hasta esa distancia, el monte junto a un claro
  pierde árboles grandes y humedad (efecto de borde; Laurance et al. 2002, _Conservation
  Biology_ 16: 605-618). «Árboles» incluye monte que volvió a crecer: el satélite no
  distingue selva madura de vegetación joven. Es una estimación, no una predicción: el
  aviso no dice cuánto se desmontará; eso viene en la Manifestación de Impacto Ambiental.
- **Nivel de impacto** (bajo, medio, alto, muy alto). No lo pone la IA: reglas fijas en
  [`compartido/impacto.ts`](compartido/impacto.ts). Suma puntos por el tipo de
  proyecto (0 a 2), el tamaño (1 desde 10 ha, 2 desde 50 ha), los árboles en juego (1
  desde 5 ha, 2 desde 30 ha) y la presencia de manglar o humedal (2). 0-1 es bajo, 2-3
  medio, 4-5 alto y 6 o más muy alto. Son criterios del proyecto, no una norma oficial.
- **Explicación y preguntas para la MIA.** Las redacta Amazon Bedrock (Nova Lite) con los
  datos del aviso, lo medido y una lista de hechos por tipo de proyecto escrita a mano;
  tiene prohibido inventar cifras o lugares. Son texto de IA, no un dictamen.
- **Cenotes cerca.** Cenotes del _Cenote Atlas_ (2026, Zenodo
  10.5281/zenodo.19715058, licencia ODbL), que registra 1,369 de los miles de cenotes
  de Yucatán: puede haber más de los que se muestran.
- **Proyectos federales (Gaceta Ecológica de Semarnat).** La gaceta no publica
  coordenadas: el punto va al centro de la localidad que menciona o, si no, de la
  cabecera municipal, y en el mapa se dibuja un círculo con el área del predio. Primero
  se muestra el desmonte que la gaceta declara (cambio de uso de suelo forestal); si no
  lo dice, se estima: superficie del predio × parte arbolada de lo no construido en un
  círculo de 2 km (5 km si solo se sabe el municipio), según WorldCover. Esa estimación
  no sube el nivel de impacto. El plazo para pedir la consulta pública es de 10 días
  (Reglamento de la LGEEPA en materia de impacto ambiental, art. 40) y se cuenta con el
  calendario del Estado, por eso se marca como aproximado.

## Cómo correrlo

Necesitas Node 22.12+, Git, Docker, la AWS CLI más reciente (trae `aws amplifygen3`) y
credenciales de AWS en `us-east-1`.

```bash
npm install
aws amplifygen3 local run   # backend local en Docker (Postgres + login) y `npm run dev`
```

`local run` aplica las migraciones de `migrations/` y le pasa al dev server la URL y la
llave publicable del backend local. El backend local empieza vacío: para tener avisos,
corre la ingesta de un día contra él (ver `ingesta/handler.ts`).

Para publicar:

```bash
aws amplifygen3 deploy                  # entorno preview
aws amplifygen3 deploy -e production    # producción
sh ingesta/desplegar.sh                 # ingesta diaria y llave del mapa (CloudFormation)
```

`.secrets/`, `amplify.local.json` y `.salida/` **no se suben al repo**.

| Script                            | Qué hace                            |
| --------------------------------- | ----------------------------------- |
| `npm run dev`                     | Servidor de desarrollo (Vite)       |
| `npm run build`                   | Compila TypeScript y genera `dist/` |
| `npm run lint` / `lint:fix`       | Linter (oxlint)                     |
| `npm run format` / `format:check` | Formateador (Prettier)              |

## Cómo se construyó

- **Asistente:** Claude Code (Opus 5).
- **Skill del Agent Toolkit for AWS:** `aws-amplify` v3, instalado con
  `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` y cargado en
  cada tarea de Amplify. Empezó en Gen 2 y el 19 de diciembre se mudó a Gen 3 con el
  mismo skill: config (`amplify.jsonc`), migraciones con sus reglas de acceso, cliente
  de datos y despliegue.
- **Evidencia:** salida de `aws agent-toolkit list-installed-skills`, capturas y bitácora
  en [`docs/evidencia/`](docs/evidencia/).
- **IA dentro de la app:** Amazon Textract (OCR de páginas escaneadas) y Amazon Bedrock
  (texto → JSON).

## Stack

Amplify Gen 3 (hosting, Postgres administrado con login y reglas por fila) · React +
Vite + TypeScript · Lambda programada (EventBridge) · Textract · Bedrock · MapLibre con
Amazon Location Service · `us-east-1`.

## Límites conocidos y siguientes pasos

- La extracción es automática y puede equivocarse; por eso cada ficha liga al PDF
  oficial y a su página.
- La fecha límite solo salta sábados y domingos. **Falta el calendario de días
  inhábiles oficiales** de la SDS, que puede recorrerla uno o dos días.
- **Los PDFs no se guardan en S3.** Textract los procesa en memoria y la liga al
  documento original del Diario Oficial es pública y permanente. Si el Estado
  empieza a borrar ediciones, habría que archivarlas en Amplify Storage.
- La alerta por WhatsApp depende de la aprobación de Meta. El botón "Compartir por
  WhatsApp" (`wa.me`) funciona sin trámite y no tiene costo.
- Fuente secundaria pendiente: la Gaceta Ecológica de Semarnat, para proyectos
  federales.
- Kanan solo publica lo que ya es público en el Diario Oficial del Estado.

## Licencia

Pendiente.
