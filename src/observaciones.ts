/**
 * Escrito para participar en la consulta pública, armado con los datos del
 * aviso, las preguntas que propuso la IA (las que la persona marca) y lo que
 * la persona escribe con sus palabras. Kanan Lu'um no lo envía: se copia, se
 * firma y se entrega.
 *  - Estatal: observaciones para la SDS durante la consulta.
 *  - Federal: solicitud a Semarnat para que haya consulta (LGEEPA art. 34;
 *    su Reglamento, art. 40, pide la obra, las razones de la petición y el
 *    nombre y domicilio de quien la hace).
 */
export type DatosObservaciones = {
  expediente: string;
  nombre: string;
  municipio: string;
  localidad?: string | null;
  fechaPublicacion: string;
  fuente: 'diario_oficial' | 'gaceta_semarnat';
  pdfUrl: string;
  pagina: number;
  preguntas: string[];
  propias: string;
  firma: string;
};

const fecha = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export function textoObservaciones(d: DatosObservaciones) {
  const lugar = [d.localidad, d.municipio].filter(Boolean).join(', ');
  const propias = d.propias.trim();
  const puntos = [
    ...(propias ? [propias] : []),
    ...d.preguntas.map(
      (p) =>
        `Solicito que la Manifestación de Impacto Ambiental responda: ${p}`,
    ),
  ];
  const lista = puntos.length
    ? puntos.map((p, i) => `${i + 1}. ${p}`).join('\n')
    : '1. [Escribe aquí tus observaciones o las medidas que propones.]';
  const firma = `Nombre: ${d.firma.trim() || '[tu nombre completo]'}
Domicilio: [tu domicilio]
[Lugar y fecha]
[Firma]
`;

  if (d.fuente === 'gaceta_semarnat')
    return `SECRETARÍA DE MEDIO AMBIENTE Y RECURSOS NATURALES
Oficina de Representación en Yucatán
Presente.

Asunto: Solicitud de consulta pública del proyecto ${d.expediente}

Con fundamento en el artículo 34 de la Ley General del Equilibrio Ecológico y la Protección al Ambiente y el artículo 40 de su Reglamento en materia de evaluación del impacto ambiental, solicito que se lleve a cabo la consulta pública del proyecto «${d.nombre}», en ${lugar}, Yucatán (clave ${d.expediente}), publicado en la Gaceta Ecológica de Semarnat del ${fecha(d.fechaPublicacion)}.

Las razones de esta solicitud son:

${lista}

Publicación oficial: ${d.pdfUrl}

${firma}`;

  return `SECRETARÍA DE DESARROLLO SUSTENTABLE DEL ESTADO DE YUCATÁN
Presente.

Asunto: Observaciones en la consulta pública del expediente ${d.expediente}

En la consulta pública del proyecto «${d.nombre}», en ${lugar}, Yucatán (expediente ${d.expediente}), cuyo aviso se publicó en el Diario Oficial del Gobierno del Estado de Yucatán del ${fecha(d.fechaPublicacion)}, página ${d.pagina}, presento las siguientes observaciones:

${lista}

Pido que estas observaciones se agreguen al expediente y se tomen en cuenta al resolver la autorización.

Publicación oficial: ${d.pdfUrl}

${firma}`;
}
