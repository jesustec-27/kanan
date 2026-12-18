---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/Mapa.tsx","src/Terreno.tsx","src/index.css"]
---

# Kanan: pantalla principal (mapa, lista y ficha)

Modo: operate. Audiencia: jurado en computadora primero; vecinos en celular con una versión más ligera. Tarea: ver qué proyectos están en consulta, cuánto plazo queda, qué hay en el terreno y actuar (ir a la SDS, compartir, ver el PDF).

## Direction contract

THESIS: Cada proyecto encerrado en su albarrada: el terreno en vista oblicua 3D, cercado por un muro de piedra caliza, con los árboles medidos por satélite de pie dentro. Rechaza el tablero oscuro de vidrio sobre satélite que trae toda la categoría.

OWN-WORLD: Piedra caliza fría (#e4e6e1) como suelo de la interfaz, verde monte (#17321f) para texto y selección, rojo kankab (#a3361c) para lo urgente y para la tierra desmontada, gris piedra (#8a8f88) para lo cerrado o no elegido, cenote (#0b6e78) para plazo holgado. Atkinson Hyperlegible Next. Cifras tabulares. Bordes de 10-16 px, sin vidrio esmerilado.

STORY: La persona ve de un vistazo qué está en consulta y cuánto queda; al elegir un proyecto la cámara baja al terreno y ve los árboles que hoy existen; "Si se desmonta" los retira y deja tierra roja, rotulado como escenario. Termina compartiendo o yendo a la SDS.

FIRST VIEWPORT: Escritorio 1440: riel izquierdo de 360 px en piedra (marca, búsqueda, filtro En consulta / Cerradas, municipios, tarjetas con cinta de 5 días). El resto es el mapa satelital a sangre. Sin selección: panel flotante derecho con el total de árboles medidos en los terrenos. Con selección: la cámara vuela a 60° sobre el terreno, albarrada 3D y árboles extruidos; panel derecho de 380 px con plazo grande, hectáreas, conmutador Hoy / Si se desmonta y acciones; tira inferior izquierda con los vértices. Celular: lista y mapa apilados, ficha como hoja con la imagen satelital fija.

FORM: Albarrada (muros de piedra seca, sascab y kankab), posición 3 de 7 en mi lista; seed: 65074a32c8a8f763. Movimiento firma: la albarrada 3D con los árboles de pie y el conmutador que los retira.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Levantadas: cifras exactas y tabulares (campo de datos); solo lo elegido a todo color, lo demás en piedra (funda de catálogo); color reservado al plazo y al terreno (léxico); cada número con su prueba (producto monocromo); el plazo como cinta fija de 5 días (casete); tamaño del marcador según hectáreas de árboles (atlas).
