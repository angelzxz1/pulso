/**
 * Pila de acciones para el botón atrás de Android: lo que se abrió último (una hoja)
 * se cierra primero. Si la pila está vacía, decide la ruta (ver HardwareBack en App).
 */
const handlers: (() => void)[] = [];

export function pushBackHandler(fn: () => void): () => void {
  handlers.push(fn);
  return () => {
    const i = handlers.lastIndexOf(fn);
    if (i >= 0) handlers.splice(i, 1);
  };
}

/** Ejecuta la acción de más arriba; devuelve false si no había ninguna. */
export function runBackHandler(): boolean {
  const fn = handlers[handlers.length - 1];
  if (!fn) return false;
  fn();
  return true;
}
