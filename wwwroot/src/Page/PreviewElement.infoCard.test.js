import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import PreviewElement from './PreviewElement';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataVideo: jest.fn(), viewURL: () => '/platform/' }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('react-konva', () => ({ Group: jest.requireActual('react').forwardRef(({ children, onClick, onTap }, ref) => <div ref={ref} className="preview-group" onClick={onClick}><button className="tap" onClick={event => { event.stopPropagation(); onTap(event); }}>Tap</button>{jest.requireActual('react').Children.toArray(children).filter(child => child.type !== 'Text')}</div>), Rect: () => null }));
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));
jest.mock('./PreviewImage', () => () => null);
jest.mock('./PreviewGif', () => () => null);
jest.mock('./DataTextInfoCardDialog', () => ({ __esModule: true, default: ({ target, backgroundColor, onClose }) => <section role="dialog" data-background={backgroundColor}><span>{JSON.stringify(target)}</span><button onClick={onClose}>Close card</button></section> }), { virtual: true });
jest.mock('antd', () => ({ message: { error: jest.fn() }, Button: ({ children, onClick }) => <button onClick={onClick}>{children}</button> }));

let root, container;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks(); localStorage.clear();
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const shape = () => ({ id: 'data-text', x: 0, y: 0, moduleJson: { attrs: { infoCardEnabled: true, moduleAttr: [{ attrGroupContent: [{ attrCode: 'dataKey', attrType: 'hardwareInputNew' }] }], dataKey: [{ key: '7', name: 'Current', cmdtype: 'A1', sourceHost: '' }] }, children: [{ className: 'Text', attrs: { name: 'description', text: '12.3' } }] } });
const render = current => root.render(<PreviewElement shapeProps={current} id={current.id} wheight={650} wwidth={1100} wscale={1} />);

test('opens and closes history for a bound data text without requiring a configured click event', async () => {
    const current = shape(); current.moduleJson.attrs.popupBackgroundColor = '#f5eddb';
    await act(async () => render(current));
    act(() => Simulate.click(container.querySelector('.preview-group'), { button: 0 }));
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.querySelector('[role="dialog"]').getAttribute('data-background')).toBe('#f5eddb');
    expect(JSON.parse(container.querySelector('[role="dialog"] span').textContent)).toMatchObject({ deviceId: '7', name: 'Current', cmdtype: 'A1' });
    act(() => Simulate.click(container.querySelector('[role="dialog"] button')));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(httpsend.getData).not.toHaveBeenCalled();
});

test('does not open cards when disabled, unbound, or clicked with the right mouse button', async () => {
    const current = shape(); current.moduleJson.attrs.infoCardEnabled = false;
    await act(async () => render(current));
    act(() => Simulate.click(container.querySelector('.preview-group'), { button: 0 }));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    const unbound = shape(); unbound.moduleJson.attrs.dataKey = [];
    await act(async () => render(unbound));
    act(() => Simulate.click(container.querySelector('.preview-group'), { button: 0 }));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => render(shape()));
    act(() => Simulate.click(container.querySelector('.preview-group'), { button: 2 }));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
});

test('gives enabled information cards priority over existing navigation events and supports taps', async () => {
    const current = { ...shape(), clickEvnt: [{ weblink: 'page-id' }] };
    await act(async () => render(current));
    act(() => Simulate.click(container.querySelector('.tap'), { button: 0 }));
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(httpsend.getData).not.toHaveBeenCalled();
});

for (const legacy of [false, true]) {
    test('opens and closes both video channels in order via ' + (legacy ? 'legacy module tap' : 'element click'), async () => {
        const current = shape();
        current.moduleJson.attrs.infoCardEnabled = false;
        const ids = ['34020000001110000001_34020000001310000002', '34020000001110000001_34020000001310000001'];
        const target = legacy ? current.moduleJson : current;
        target.clickEvnt = ids.map(videoChannel => ({ videoChannel }));
        await act(async () => render(current));
        expect(container.querySelector('iframe')).toBeNull();
        act(() => Simulate.click(container.querySelector(legacy ? '.tap' : '.preview-group'), { button: 0 }));
        const player = container.querySelector('iframe');
        expect(player.getAttribute('src')).toBe('/platform/donghuan-dcim-video.html?ids=' + ids.join(','));
        expect(player.allowFullscreen).toBe(true);
        act(() => Simulate.click(container.querySelector('.layui-layer-setwin')));
        expect(container.querySelector('iframe')).toBeNull();
        expect(httpsend.getData).not.toHaveBeenCalled();
    });
}
