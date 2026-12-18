# Investigación: mostrar el daño posible de cada proyecto

17 de diciembre de 2026. Pregunta: ¿qué datos se pueden cruzar con cada aviso
para que la gente vea **qué se perdería** si el proyecto se construye?

## La idea, en una frase

Climate TRACE no mide emisiones directamente: detecta en imágenes de satélite la
**actividad** (una planta que opera, un humo, un desmonte) y la convierte en
emisiones con **factores conocidos**. Kanan puede hacer lo mismo con algo que ya
tiene y casi nadie aprovecha: **el polígono exacto de cada proyecto**, que viene
en el aviso (los vértices UTM que ya guardamos en `coordenadasUtm`). Con el
polígono se le pregunta a cada capa de datos: ¿qué hay hoy dentro de este
terreno, y qué hay alrededor?

Todo lo que se muestre se **calcula** con datos públicos, no lo escribe la IA. La
IA (Bedrock) solo redacta en palabras sencillas números que ya están calculados,
igual que hoy con el aviso.

## Qué se puede calcular, de más a menos valioso

| Pregunta para la gente | Dato | Fuente | Estado |
| --- | --- | --- | --- |
| ¿Cuánta selva hay hoy en el terreno? | Hectáreas por tipo de cobertura dentro del polígono | **ESA WorldCover 10 m** (2021), en AWS Open Data, `s3://esa-worldcover`, CC-BY 4.0 | Verificado: están los mosaicos `N18W090` y `N21W090` que cubren Yucatán |
| ¿Ya empezaron a desmontar antes de tener permiso? | Cambio de vegetación (NDVI) dentro del polígono, antes y ahora | **Sentinel-2 L2A** en AWS, catálogo STAC Earth Search (`sentinel-2-c1-l2a`), gratis | Verificado: 6 imágenes con menos de 20 % de nubes sobre Conkal en las últimas 6 semanas |
| ¿Cuánto se ha perdido ya en este municipio? | Hectáreas de cobertura arbórea perdidas desde 2001 | **Hansen / Global Forest Change** v1.12 (2024), CC-BY 4.0, también en la API de Global Forest Watch | Documentado; no probado |
| ¿Cuánta gente vive cerca? | Habitantes de las localidades a menos de 1 y 2 km | **INEGI, Censo 2020 por localidad (ITER)**, trae latitud y longitud | Por confirmar el archivo; es el catálogo que ya pensábamos usar |
| ¿Está sobre el agua que bebemos? | Dentro o fuera de la Reserva Geohidrológica del Anillo de Cenotes; distancia al cenote más cercano | Decreto 117/2013 (modificado por el 88/2025); **Atlas de cenotes** en Zenodo (1,369 cenotes, abril 2026) | El polígono de la reserva solo está como imagen en el decreto: hay que digitalizarlo o pedirlo. El atlas no es oficial y está incompleto (la SDS registra ~2,241) |
| ¿Cuánto carbono se liberaría? | Toneladas de CO₂ en la biomasa del terreno | Mapa de biomasa de la península de Yucatán, 30 m (CEDA, 2010) | Viejo (2010); serviría como orden de magnitud, con esa advertencia |
| ¿Es el único proyecto aquí? | Otros avisos de Kanan a menos de X km y en el mismo municipio | **Nuestra propia base** | Listo para usarse: no requiere datos nuevos |
| ¿Qué dice el ordenamiento ecológico? | La UGA del POETY y su política (conservación, aprovechamiento…) | El **propio aviso** a veces la cita (Samahil: "UGA059-APROV-CHO"); fichas en PDF de la bitácora del POETY | No hay shapefile público; se puede extraer del texto con Bedrock |
| ¿De qué ejido es la tierra? | Núcleo agrario que se traslapa con el polígono | Registro Agrario Nacional (servicio WMS de perímetros); copia en IDEFOR (CONAFOR) | Solo como imagen (WMS) o copia de terceros; difícil para el MVP |

Contexto que vale para todo el estado y se puede citar tal cual: el acuífero de
la Península de Yucatán tiene "vulnerabilidad extremadamente alta" a la
contaminación según el propio acuerdo de disponibilidad de CONAGUA en el DOF.

## Por qué esto también arregla que la interfaz se vea genérica

Hoy la ficha muestra texto sobre un fondo neutro: podría ser de cualquier app de
trámites. Con el polígono, la ficha puede abrir con **el terreno mismo**:

1. **El polígono dibujado sobre la imagen de satélite** (Amazon Location tiene
   estilos `Satellite` e `Hybrid`; ya usamos su llave). Se ve la selva, el
   cenote, el pueblo al lado. Esto se puede hacer ya, solo en el navegador.
2. **Lo que hay hoy ahí**, en un número grande junto a la cuenta regresiva:
   "Aquí hay 38 hectáreas de selva", "1,240 personas viven a menos de 2 km".
3. **Lo que dice el promovente frente a lo que se ve.** El aviso de Samahil
   declara 80.7 % de "áreas verdes": se puede poner al lado de lo que mide el
   satélite.

Eso es algo que ninguna otra herramienta hace para los avisos de la SDS, y es
justo lo que la gente necesita para escribir una observación con datos.

## Cómo se integra en la arquitectura

- Un paso nuevo en la función diaria, después de guardar el aviso:
  **análisis del terreno**. Lee solo la ventana del polígono de cada mapa
  (los COG permiten pedir un pedazo por HTTP sin bajar el archivo entero) y
  guarda los resultados en el `Aviso` (un campo `impacto`, con la fuente y el
  año de cada número).
- Las capas pequeñas (localidades, cenotes, reserva) van como GeoJSON junto
  con la función o en Amplify Storage.
- Bedrock redacta el resumen "qué se perdería" **solo a partir de esos
  números**, con la misma regla de hoy: si un dato no está, no se dice.
- Costo: los datos son gratuitos (AWS Open Data y portales públicos); el cálculo
  son segundos de Lambda por aviso. No aparece ningún servicio de pago nuevo.

## Límites que hay que decir siempre

- Es el daño **posible** (lo que hay hoy en el terreno), no una evaluación de
  impacto. La ficha lo dice así.
- WorldCover es de 2021 y la biomasa de 2010: cada número lleva su fuente y su
  año.
- "Cobertura arbórea" de satélite no distingue selva madura de vegetación
  secundaria.
- Los conteos de cenotes están incompletos: "el cenote registrado más cercano",
  nunca "no hay cenotes".

## Resultado de la prueba (17 dic 2026)

Se leyó solo la ventana de cada polígono en WorldCover 2021 y en Hansen GFC
v1.12, por HTTP: **3.8 MB en total** para los dos avisos (cabe de sobra en
una Lambda).

| | Tágora, Conkal (017/2026) | Granja avícola, Samahil (MIA-043/2026) |
| --- | --- | --- |
| Área del polígono vs. la que declara el aviso | 50.0 ha / 50.0 ha | 224.2 ha / 224.1 ha |
| Árboles hoy (WorldCover 2021) | 35.4 ha (71 %) | 187.6 ha (84 %) |
| Otras coberturas | pastizal 11.3 ha, construido 2.8 ha | construido 28.7 ha, pastizal 6.6 ha |
| Cobertura arbórea perdida 2001-2024 (Hansen) | 26.6 ha, sobre todo en 2009 y 2016 | 4.9 ha |

Lo que se aprende:

- **Los vértices del aviso son confiables:** el área calculada coincide con la
  declarada en los dos casos. El polígono sirve como base.
- Tágora perdió árboles en 2009 y 2016 y en 2021 vuelve a tener 71 %: es
  vegetación que volvió a crecer (secundaria). Hay que decirlo así, no "selva
  intacta".
- Samahil es la **operación** de una granja que ya existe: las 28.7 ha
  "construidas" son probablemente las naves. Lo que está en juego es sobre todo
  el agua (Anillo de Cenotes), no el desmonte.
- La librería avisó un error de decodificación en un mosaico de Hansen al leer
  Samahil: el dato de Hansen de ese aviso hay que repetirlo antes de mostrarlo.
- Falta la comparación a ojo contra la imagen de satélite.

## Orden propuesto

1. **Hecho (17 dic):** polígono sobre satélite en la ficha y "otros
   proyectos cerca" con nuestra base. La imagen es una sola foto fija de
   Amazon Location (`GetStaticMap`, estilo `Satellite`), cargada solo al abrir
   la ficha. El terreno se dibuja únicamente si el área del polígono se parece a
   la superficie que declara el aviso (entre 75 % y 133 %): 9 de 11 avisos
   pasan; los otros 2 (MIA-169/2025 y 245/2025, tablas revueltas por el OCR)
   muestran solo la zona aproximada y lo dicen. La misma comprobación deberá
   usarse antes de medir vegetación en un polígono.
2. **Hecho (17 dic):** la función diaria mide la cobertura con WorldCover
   (`amplify/shared/terreno.ts`) y la guarda en `Aviso.terreno`; la ficha
   muestra las hectáreas de árboles y el resto de coberturas, con fuente y año.
   Para recalcular los avisos ya guardados: invocar la función con
   `{"detail":{"recalcularTerreno":true}}`. Se midieron 8 de 11: además de los
   dos revueltos, 110/2026 traía la tabla de coordenadas repetida y, sin la
   repetición, su área no cuadra con la declarada. Hansen (pérdida previa)
   queda pendiente hasta resolver el error de lectura de su mosaico.
3. Si la prueba sale bien: personas cerca (INEGI), cenotes y reserva, y el paso
   automático en la función diaria.
4. Después: cambio reciente con Sentinel-2 (desmonte antes del permiso),
   carbono, UGA y ejido.

## Fuentes

- ESA WorldCover en AWS: <https://registry.opendata.aws/esa-worldcover-vito/>
- Sentinel-2 L2A COG y Earth Search: <https://registry.opendata.aws/sentinel-2-l2a-cogs/>, <https://github.com/Element84/earth-search>
- Global Forest Change v1.12: <https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/download.html>
- Alertas integradas de GFW (incluye DIST-ALERT): <https://www.globalforestwatch.org/blog/data-and-tools/global-vegetation-disturbance-deforestation-alerts>
- Atlas de cenotes (Zenodo, 2026): <https://zenodo.org/records/19715058>
- Reserva Geohidrológica del Anillo de Cenotes, Decreto 88/2025: <https://www.yucatan.gob.mx/docs/diario_oficial/diarios/2025/2025-09-19_2.pdf>
- Fichas de UGA del POETY: <https://bitacoraordenamiento.yucatan.gob.mx/archivos/poety/Ficha_UGAs_POETY.PDF>
- INEGI, uso de suelo y vegetación serie VII: <https://inegi.org.mx/contenidos/temas/usosuelo/doc/USV_250K_SVII.pdf>
- Biomasa de Yucatán 30 m (CEDA): <https://catalogue.ceda.ac.uk/uuid/32274aca008b4f7799e8cea69ad3508e/>
- MapBiomas México (cobertura anual 1985-2025): <https://www.gaceta.unam.mx/mexico-perdio-41-millones-de-hectareas-de-vegetacion-nativa-en-los-ultimos-40-anos-mapbiomas-mexico/>
- Acuífero Península de Yucatán, DOF: <https://sidof.segob.gob.mx/notas/docFuente/5312870>
- Greenpeace, megagranjas porcícolas y cenotes (2026): <https://www.greenpeace.org/static/planet4-mexico-stateless/2026/10/4cf00584-megagranjas_porcicolas_informe_final_gpmx.pdf>
- Cómo funciona Climate TRACE: <https://climatetrace.org/news/what-are-artificial-intelligence-ai-and-machine-learning-ml>
