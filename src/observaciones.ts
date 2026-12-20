/**
 * Escrito de observaciones para la consulta pública estatal, armado con los
 * datos del aviso, las preguntas que propuso la IA (las que la persona marca)
 * y lo que la persona escribe con sus palabras. Kanan Lu'um no lo envía: se
 * imprime o se copia, se firma y se entrega en la SDS.
 */
export type DatosObservaciones = {
  expediente: string;
  nombre: string;
  municipio: string;
  localidad?: string | null;
  fechaPublicacion: string;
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

  return `SECRETARÍA DE DESARROLLO SUSTENTABLE DEL ESTADO DE YUCATÁN
Presente.

Asunto: Observaciones en la consulta pública del expediente ${d.expediente}

En la consulta pública del proyecto «${d.nombre}», en ${lugar}, Yucatán (expediente ${d.expediente}), cuyo aviso se publicó en el Diario Oficial del Gobierno del Estado de Yucatán del ${fecha(d.fechaPublicacion)}, página ${d.pagina}, presento las siguientes observaciones:

${lista}

Pido que estas observaciones se agreguen al expediente y se tomen en cuenta al resolver la autorización.

Publicación oficial: ${d.pdfUrl}

Nombre: ${d.firma.trim() || '[tu nombre completo]'}
Domicilio: [tu domicilio]
[Lugar y fecha]
[Firma]
`;
}
