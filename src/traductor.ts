/**
 * Que la app aguante el traductor del navegador (Chrome, Edge).
 *
 * El traductor cambia cada texto de la página por un `<font>` con la
 * traducción. React no se entera: sigue guardando el texto original, ya fuera
 * de la página. Entonces (facebook/react#11538):
 *  - un texto que cambia (un contador, «Copiar» → «Copiado») se queda viejo;
 *  - quitar o insertar junto a ese texto truena con `NotFoundError` y la app
 *    queda en blanco.
 *
 * Aquí se anota qué elemento sustituyó a cada texto. Si React cambia un texto
 * sustituido, se vuelve a poner en su lugar con el valor nuevo (y el traductor
 * lo traduce otra vez); si lo quita o inserta junto a él, se usa el sustituto.
 * Sin traductor, nada de esto se activa.
 */
const sustituto = new WeakMap<Node, Element>();

new MutationObserver((cambios) => {
  for (const c of cambios)
    c.removedNodes.forEach((n, i) => {
      if (n.nodeType !== Node.TEXT_NODE) return;
      // Chrome lo reemplaza en un paso, o inserta el <font> antes y luego
      // quita el texto.
      const s =
        c.addedNodes[i] ??
        (c.previousSibling?.nodeName === 'FONT' ? c.previousSibling : null);
      if (s instanceof Element) sustituto.set(n, s);
    });
}).observe(document, { childList: true, subtree: true });

const vivo = (n: Node) => {
  const s = sustituto.get(n);
  return s?.isConnected ? s : null;
};

const valor = Object.getOwnPropertyDescriptor(Node.prototype, 'nodeValue')!;
Object.defineProperty(Node.prototype, 'nodeValue', {
  ...valor,
  set(this: Node, v: string | null) {
    valor.set!.call(this, v);
    if (!this.parentNode) vivo(this)?.replaceWith(this);
  },
});

const quita = Node.prototype.removeChild;
Node.prototype.removeChild = function <T extends Node>(this: Node, hijo: T) {
  if (hijo.parentNode !== this) {
    const s = vivo(hijo);
    if (s?.parentNode === this) quita.call(this, s);
    return hijo;
  }
  return quita.call(this, hijo) as T;
};

const inserta = Node.prototype.insertBefore;
Node.prototype.insertBefore = function <T extends Node>(
  this: Node,
  nuevo: T,
  antes: Node | null,
) {
  if (antes && antes.parentNode !== this) {
    const s = vivo(antes);
    antes = s?.parentNode === this ? s : null;
  }
  return inserta.call(this, nuevo, antes) as T;
};
