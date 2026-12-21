# Research: showing the possible damage of each project

December 17, 2026. Question: what data can be crossed with each notice so people can see
**what would be lost** if the project gets built?

## The idea, in one sentence

Climate TRACE doesn't measure emissions directly: it detects **activity** in satellite
images (a plant operating, smoke, land clearing) and turns it into emissions with
**known factors**. Kanan can do the same with something it already has and almost
nobody uses: **the exact polygon of each project**, which comes in the notice (the UTM
vertices we already store in `coordenadasUtm`). With the polygon we ask each data layer:
what is inside this plot today, and what is around it?

Everything shown is **computed** from public data, not written by the AI. The AI
(Bedrock) only puts numbers that are already computed into plain words, just like it
does with the notice today.

## What can be computed, from most to least valuable

| Question for people | Data | Source | Status |
| --- | --- | --- | --- |
| How much forest is on the plot today? | Hectares by land-cover type inside the polygon | **ESA WorldCover 10 m** (2021), on AWS Open Data, `s3://esa-worldcover`, CC-BY 4.0 | Verified: the `N18W090` and `N21W090` tiles covering Yucatán are there |
| Have they already started clearing before getting a permit? | Vegetation change (NDVI) inside the polygon, before and now | **Sentinel-2 L2A** on AWS, Earth Search STAC catalog (`sentinel-2-c1-l2a`), free | Verified: 6 images with less than 20% cloud over Conkal in the last 6 weeks |
| How much has already been lost in this municipality? | Hectares of tree cover lost since 2001 | **Hansen / Global Forest Change** v1.12 (2024), CC-BY 4.0, also in the Global Forest Watch API | Documented; not tested |
| How many people live nearby? | Inhabitants of the localities within 1 and 2 km | **INEGI, 2020 Census by locality (ITER)**, includes latitude and longitude | File to be confirmed; it's the catalog we already planned to use |
| Is it over the water we drink? | Inside or outside the Ring of Cenotes Geohydrological Reserve; distance to the nearest cenote | Decree 117/2013 (amended by 88/2025); **Cenote Atlas** on Zenodo (1,369 cenotes, April 2026) | The reserve's polygon is only an image in the decree: it has to be digitized or requested. The atlas is not official and is incomplete (the SDS records ~2,241) |
| How much carbon would be released? | Tonnes of CO₂ in the plot's biomass | Biomass map of the Yucatán peninsula, 30 m (CEDA, 2010) | Old (2010); would work as an order of magnitude, with that warning |
| Is it the only project here? | Other Kanan notices within X km and in the same municipality | **Our own database** | Ready to use: needs no new data |
| What does the ecological zoning say? | The POETY's UGA (environmental management unit) and its policy (conservation, use…) | The **notice itself** sometimes cites it (Samahil: "UGA059-APROV-CHO"); PDF sheets from the POETY log | No public shapefile; it can be extracted from the text with Bedrock |
| Which ejido does the land belong to? | Agrarian nucleus overlapping the polygon | National Agrarian Registry (perimeter WMS service); copy at IDEFOR (CONAFOR) | Only as an image (WMS) or a third-party copy; hard for the MVP |

Context that applies to the whole state and can be quoted as is: the Yucatán Peninsula
aquifer has "vulnerabilidad extremadamente alta" (extremely high vulnerability) to
pollution according to CONAGUA's own availability agreement in the DOF (Federal Official
Gazette).

## Why this also fixes the interface looking generic

Today the card shows text on a neutral background: it could belong to any paperwork
app. With the polygon, the card can open with **the plot itself**:

1. **The polygon drawn over the satellite image** (Amazon Location has `Satellite` and
   `Hybrid` styles; we already use its key). You see the forest, the cenote, the town
   next to it. This can be done now, in the browser only.
2. **What is there today**, as a big number next to the countdown: "There are 38
   hectares of forest here", "1,240 people live within 2 km".
3. **What the developer says versus what you see.** The Samahil notice declares 80.7%
   "green areas": that can be put next to what the satellite measures.

No other tool does this for SDS notices, and it's exactly what people need to write a
comment backed by data.

## How it fits into the architecture

- A new step in the daily function, after saving the notice: **plot analysis**. It reads
  only the polygon's window from each map (COGs let you request a piece over HTTP
  without downloading the whole file) and stores the results in the `Aviso` (an
  `impacto` field, with the source and year of each number).
- The small layers (localities, cenotes, reserve) go as GeoJSON alongside the function
  or in Amplify Storage.
- Bedrock writes the "what would be lost" summary **only from those numbers**, with
  today's same rule: if a piece of data isn't there, it isn't said.
- Cost: the data is free (AWS Open Data and public portals); the computation is seconds
  of Lambda per notice. No new paid service appears.

## Limits that must always be stated

- It is the **possible** damage (what is on the plot today), not an impact assessment.
  The card says so.
- WorldCover is from 2021 and the biomass from 2010: every number carries its source and
  year.
- Satellite "tree cover" doesn't distinguish mature forest from secondary vegetation.
- Cenote counts are incomplete: "the nearest recorded cenote", never "there are no
  cenotes".

## Test result (Dec 17, 2026)

Only each polygon's window was read from WorldCover 2021 and Hansen GFC v1.12, over
HTTP: **3.8 MB in total** for the two notices (fits easily in a Lambda).

| | Tágora, Conkal (017/2026) | Poultry farm, Samahil (MIA-043/2026) |
| --- | --- | --- |
| Polygon area vs. the area the notice declares | 50.0 ha / 50.0 ha | 224.2 ha / 224.1 ha |
| Trees today (WorldCover 2021) | 35.4 ha (71%) | 187.6 ha (84%) |
| Other land cover | grassland 11.3 ha, built-up 2.8 ha | built-up 28.7 ha, grassland 6.6 ha |
| Tree cover lost 2001–2024 (Hansen) | 26.6 ha, mostly in 2009 and 2016 | 4.9 ha |

What we learn:

- **The notice's vertices are reliable:** the computed area matches the declared one in
  both cases. The polygon works as a base.
- Tágora lost trees in 2009 and 2016 and in 2021 is back to 71%: it's vegetation that
  grew back (secondary). It has to be said that way, not "intact forest".
- Samahil is the **operation** of a farm that already exists: the 28.7 "built-up" ha are
  probably the barns. What's at stake is mainly the water (Ring of Cenotes), not the
  clearing.
- The library reported a decoding error in a Hansen tile when reading Samahil: the Hansen
  figure for that notice has to be redone before showing it.
- The by-eye comparison against the satellite image is still missing.

## Proposed order

1. **Done (Dec 17):** polygon over satellite on the card and "other projects nearby"
   from our database. The image is a single still from Amazon Location
   (`GetStaticMap`, `Satellite` style), loaded only when the card opens. The plot is
   drawn only if the polygon's area resembles the surface the notice declares (between
   75% and 133%): 9 of 11 notices pass; the other 2 (MIA-169/2025 and 245/2025, tables
   scrambled by the OCR) show only the approximate area and say so. The same check must
   be used before measuring vegetation in a polygon.
2. **Done (Dec 17):** the daily function measures land cover with WorldCover
   (`compartido/terreno.ts`) and stores it in `Aviso.terreno`; the card shows the
   hectares of trees and the rest of the land cover, with source and year. To recompute
   the notices already stored: invoke the function with
   `{"detail":{"recalcularTerreno":true}}`. 8 of 11 were measured: besides the two
   scrambled ones, 110/2026 had its coordinate table repeated and, without the
   repetition, its area doesn't match the declared one. Hansen (prior loss) stays
   pending until its tile's reading error is solved.
3. If the test goes well: people nearby (INEGI), cenotes and reserve, and the automatic
   step in the daily function.
4. Later: recent change with Sentinel-2 (clearing before the permit), carbon, UGA and
   ejido.

## Sources

- ESA WorldCover on AWS: <https://registry.opendata.aws/esa-worldcover-vito/>
- Sentinel-2 L2A COG and Earth Search: <https://registry.opendata.aws/sentinel-2-l2a-cogs/>, <https://github.com/Element84/earth-search>
- Global Forest Change v1.12: <https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/download.html>
- GFW integrated alerts (includes DIST-ALERT): <https://www.globalforestwatch.org/blog/data-and-tools/global-vegetation-disturbance-deforestation-alerts>
- Cenote Atlas (Zenodo, 2026): <https://zenodo.org/records/19715058>
- Ring of Cenotes Geohydrological Reserve, Decree 88/2025: <https://www.yucatan.gob.mx/docs/diario_oficial/diarios/2025/2025-09-19_2.pdf>
- POETY UGA sheets: <https://bitacoraordenamiento.yucatan.gob.mx/archivos/poety/Ficha_UGAs_POETY.PDF>
- INEGI, land use and vegetation series VII: <https://inegi.org.mx/contenidos/temas/usosuelo/doc/USV_250K_SVII.pdf>
- Yucatán biomass 30 m (CEDA): <https://catalogue.ceda.ac.uk/uuid/32274aca008b4f7799e8cea69ad3508e/>
- MapBiomas Mexico (annual land cover 1985–2025): <https://www.gaceta.unam.mx/mexico-perdio-41-millones-de-hectareas-de-vegetacion-nativa-en-los-ultimos-40-anos-mapbiomas-mexico/>
- Yucatán Peninsula aquifer, DOF: <https://sidof.segob.gob.mx/notas/docFuente/5312870>
- Greenpeace, industrial pig farms and cenotes (2026): <https://www.greenpeace.org/static/planet4-mexico-stateless/2026/10/4cf00584-megagranjas_porcicolas_informe_final_gpmx.pdf>
- How Climate TRACE works: <https://climatetrace.org/news/what-are-artificial-intelligence-ai-and-machine-learning-ml>
