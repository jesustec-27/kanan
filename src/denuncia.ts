/**
 * Texto de una denuncia popular ante Profepa (LGEEPA, art. 190), armado con
 * los datos del aviso. Kanan Lu'um no la envía: la persona la revisa, pone
 * sus datos y la manda ella misma.
 *
 * El art. 190 pide: nombre, domicilio y teléfono (si tiene) de quien
 * denuncia; los hechos; los datos para ubicar al presunto infractor o el
 * lugar; y las pruebas que ofrezca. Quien denuncia puede pedir que su
 * identidad se guarde en reserva.
 */
import type { Alertas } from '../amplify/shared/desmonte';

export const CORREO_PROFEPA = 'denuncias@profepa.gob.mx';

export type DatosDenuncia = {
  expediente: string;
  nombre: string;
  municipio: string;
  localidad?: string | null;
  promovente?: string | null;
  fechaPublicacion: string;
  fuente: 'diario_oficial' | 'gaceta_semarnat';
  lat?: number | null;
  lng?: number | null;
  ubicacionAproximada: boolean;
  pdfUrl: string;
  pagina: number;
  liga: string;
  alertas?: Alertas | null;
  reserva: boolean;
};

const fecha = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export function textoDenuncia(d: DatosDenuncia) {
  const lugar = [d.localidad, d.municipio].filter(Boolean).join(', ');
  const publicado =
    d.fuente === 'gaceta_semarnat'
      ? `la Gaceta Ecológica de Semarnat del ${fecha(d.fechaPublicacion)}`
      : `el Diario Oficial del Gobierno del Estado de Yucatán del ${fecha(d.fechaPublicacion)}`;
  const coords =
    d.lat != null && d.lng != null
      ? `${d.lat.toFixed(5)}, ${d.lng.toFixed(5)}${d.ubicacionAproximada ? ' (aproximadas)' : ''}`
      : null;
  const a = d.alertas;
  const satelite = [
    a?.antes &&
      `Global Forest Watch registra alertas de pérdida de vegetación en el terreno por ${a.antes.hectareas} ha entre el ${fecha(a.antes.primera)} y el ${fecha(a.antes.ultima)}, antes de que se publicara la solicitud de permiso.`,
    a?.despues &&
      `Global Forest Watch registra alertas de pérdida de vegetación en el terreno por ${a.despues.hectareas} ha entre el ${fecha(a.despues.primera)} y el ${fecha(a.despues.ultima)}, después de publicada la solicitud.`,
  ].filter(Boolean);

  return `Asunto: Denuncia popular por posible desmonte sin autorización en ${lugar}, Yucatán

PROCURADURÍA FEDERAL DE PROTECCIÓN AL AMBIENTE
Presente.

Con fundamento en los artículos 189 y 190 de la Ley General del Equilibrio Ecológico y la Protección al Ambiente, presento denuncia popular por los siguientes hechos.

I. Datos de quien denuncia
Nombre: [tu nombre completo]
Domicilio: [tu domicilio]
Teléfono: [tu teléfono, si tienes]${d.reserva ? '\nPido que mi identidad se mantenga en reserva, como lo permite el artículo 190.' : ''}

II. Hechos
[Describe lo que viste: qué, cuándo y dónde. Por ejemplo: «El 20 de diciembre vi maquinaria tumbando monte en el predio».]
El predio corresponde al proyecto «${d.nombre}» (expediente ${d.expediente})${d.promovente ? `, promovido por ${d.promovente}` : ''}, cuya solicitud de autorización de impacto ambiental se publicó en ${publicado}, página ${d.pagina}. No me consta que ya cuente con la autorización.${satelite.map((x) => `\n${x}`).join('')}

III. Ubicación
${lugar}, Yucatán.${coords ? `\nCoordenadas: ${coords}.` : ''}
Ficha del proyecto: ${d.liga}
Publicación oficial: ${d.pdfUrl}

IV. Pruebas
[Adjunta fotos o videos con fecha, si los tienes.]

Solicito que se realice la inspección correspondiente y, si procede, se apliquen las medidas de seguridad que la ley prevé.

[Lugar y fecha]
[Firma]
`;
}

/** Liga para abrir el correo de la persona con la denuncia ya escrita. */
export function ligaCorreo(texto: string) {
  const [primera, ...resto] = texto.split('\n');
  const asunto = primera.replace(/^Asunto:\s*/, '');
  return `mailto:${CORREO_PROFEPA}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(resto.join('\n').trim())}`;
}
