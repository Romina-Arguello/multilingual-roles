// Calcula el total del carrito
export function calcularTotal(productos) {
  let total = 0;
  for (const producto of productos) {
    total += producto.precio * producto.cantidad;
  }
  return total;
}
