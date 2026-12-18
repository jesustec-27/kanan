# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Vecinos de comisarías, colonias y ejidos de Yucatán**, sobre todo en celular y WhatsApp. Necesitan enterarse a tiempo de que un proyecto cercano entró a consulta pública ambiental, entender qué se perdería y saber cómo ir a revisarlo en persona en la SDS antes de que venzan los 5 días hábiles.
- **Jurado del concurso Amplify Your Ideas (AWS, #social-good)**, en computadora: evalúa innovación técnica, ejecución, utilidad y creatividad. Decisión del 18 dic 2026: la vista 3D se diseña **primero para computadora** (demo y jurado), con una versión más simple y ligera en celular.

## Product Purpose

Kanan ("cuidar" en maya) lee cada mañana el Diario Oficial de Yucatán, extrae con IA los avisos de consulta pública de impacto ambiental y los muestra con cuenta regresiva en días hábiles. El éxito es que una persona afectada llegue a tiempo a la SDS con datos para escribir una observación.

## Positioning

Ningún otro servicio cruza el polígono exacto que trae cada aviso con datos de satélite: Kanan muestra el terreno real y cuántas hectáreas de árboles hay hoy dentro (ESA WorldCover), en vez de solo el texto del trámite.

## Operating Context

- Plazo de 5 días hábiles desde la publicación; la MIA solo se consulta en persona en la SDS (calle 64 núm. 437 entre 53 y 47-A, Centro, Mérida).
- La gente comparte avisos por WhatsApp en grupos de la colonia o el ejido.
- La función diaria corre a las 7:00 en Mérida; Amplify Gen 2 en us-east-1, dentro del plan gratuito.

## Capabilities and Constraints

- Mapa MapLibre con Amazon Location (estilos Monochrome, Satellite, Hybrid; imagen fija con GetStaticMap).
- Por aviso: tipo, nombre, municipio, localidad, expediente, promovente, superficie, polígono UTM, fecha límite, PDF y página.
- Terreno medido por satélite (WorldCover 2021, 10 m) solo si el polígono pasa la comprobación de área y de lados cruzados; 8 de 11 avisos de 2026 la pasan.
- **Daño:** se muestra lo medido hoy. Decisión del 18 dic 2026: se permite un **escenario rotulado** ("Si se desmonta") que retira los árboles medidos, siempre presentado como escenario posible, nunca como predicción.
- Interfaz en español, accesible, con manejo visible de errores y sin conexión.

## Brand Commitments

- Nombre: Kanan, "cuidar" en maya.
- Cada aviso muestra siempre la liga al PDF original con su página y la leyenda "Información extraída automáticamente; verifica en el documento oficial".
- Solo se publica lo que ya es público en el Diario Oficial; sin datos personales adicionales.

## Evidence on Hand

- 11 avisos reales de 2026 en producción, con polígonos y cobertura medida (docs/investigacion-impacto.md).
- Imágenes de satélite de Amazon Location (HERE/Maxar) con atribución.
- No hay testimonios, usuarios ni cifras de uso: no se inventan.

## Product Principles

1. Cada número sale de un dato público, con su fuente y año a la vista.
2. Mejor no mostrar un dato que mostrar uno falso (polígonos dudosos no se dibujan ni se miden).
3. El plazo manda: lo urgente se ve primero.
4. Lo que se ve debe servir para actuar: ir a la SDS, compartir, escribir una observación.

## Accessibility & Inclusion

Contraste suficiente, botones grandes en celular, respeto a `prefers-reduced-motion`, todo lo del mapa también disponible como texto en la lista; personas con poca experiencia digital y datos limitados.
