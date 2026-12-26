import { installDomTranslationGuard } from './domTranslationGuard';

describe('domTranslationGuard', () => {
  test('prevents NotFoundError when a child is reparented by browser translation wrappers', () => {
    expect(installDomTranslationGuard()).toBe(true);

    const parent = document.createElement('div');
    const wrapper = document.createElement('font');
    const text = document.createTextNode('translated');
    wrapper.appendChild(text);
    parent.appendChild(wrapper);

    // Simulates React attempting removeChild on a text node moved inside <font>
    expect(() => parent.removeChild(text)).not.toThrow();

    // Simulates React attempting insertBefore against a moved referenceNode
    const fresh = document.createElement('span');
    expect(() => parent.insertBefore(fresh, text)).not.toThrow();

    // Normal DOM operations still work as expected
    const normalChild = document.createElement('span');
    parent.appendChild(normalChild);
    expect(parent.contains(normalChild)).toBe(true);
    parent.removeChild(normalChild);
    expect(parent.contains(normalChild)).toBe(false);
  });
});
