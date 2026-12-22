// Konva can select a node before React has mounted its inspector.
let last = null;
export function pickCell(id, index) {
  last = { id, index };
  window.dispatchEvent(new CustomEvent('vi-thermal-cell', { detail: last }));
}
export function selectedCell(id) {
  return (last && last.id) === id ? last.index : 0;
}
