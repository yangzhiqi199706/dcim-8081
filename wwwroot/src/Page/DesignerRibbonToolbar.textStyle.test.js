import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import DesignerRibbonToolbar from './DesignerRibbonToolbar';
import { t } from '../i18n';

jest.mock('antd', () => ({
    Button: ({ children, icon, ...props }) => <button {...props}>{children}</button>,
    Tooltip: ({ children }) => children,
    Dropdown: ({ children }) => children,
}));

test('enables style commands only for compatible selections and an available clipboard', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'), root = createRoot(container);
    const handlers = { copyTextStyle: jest.fn(), pasteTextStyle: jest.fn() };
    const render = props => root.render(<DesignerRibbonToolbar selectedCount={1} commandHandlers={handlers} snapThreshold={6} {...props} />);
    const button = key => container.querySelector('[aria-label="' + t('textStyle.' + key) + '"]');
    try {
        act(() => render({}));
        expect(button('copy').disabled).toBe(true); expect(button('paste').disabled).toBe(true);
        act(() => render({ canCopyTextStyle: true }));
        expect(button('copy').disabled).toBe(false); expect(button('paste').disabled).toBe(true);
        act(() => button('copy').click()); expect(handlers.copyTextStyle).toHaveBeenCalledTimes(1);
        act(() => render({ canPasteTextStyle: true, selectedCount: 3 }));
        expect(button('copy').disabled).toBe(true); expect(button('paste').disabled).toBe(false);
        act(() => button('paste').click()); expect(handlers.pasteTextStyle).toHaveBeenCalledTimes(1);
        act(() => render({ canCopyTextStyle: true, canPasteTextStyle: true, simulationEnabled: true }));
        expect(button('copy').disabled).toBe(true); expect(button('paste').disabled).toBe(true);
    } finally { act(() => root.unmount()); }
});
