// Protect React DOM reconciliation from browser auto-translate / extension DOM mutations
// (e.g. Edge/Chrome translating text nodes into <font> wrappers and triggering NotFoundError).

export function installDomTranslationGuard() {
  if (typeof Node !== 'function' || !Node.prototype) return false;
  if (Node.prototype.__domTranslationGuardInstalled) return true;

  const originalRemoveChild = Node.prototype.removeChild;
  if (typeof originalRemoveChild === 'function') {
    Node.prototype.removeChild = function guardedRemoveChild(child) {
      if (child && child.parentNode !== this) {
        return child;
      }
      return originalRemoveChild.apply(this, arguments);
    };
  }

  const originalInsertBefore = Node.prototype.insertBefore;
  if (typeof originalInsertBefore === 'function') {
    Node.prototype.insertBefore = function guardedInsertBefore(newNode, referenceNode) {
      if (referenceNode && referenceNode.parentNode !== this) {
        return newNode;
      }
      return originalInsertBefore.apply(this, arguments);
    };
  }

  Node.prototype.__domTranslationGuardInstalled = true;
  return true;
}
