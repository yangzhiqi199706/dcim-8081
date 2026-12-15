import { detailFavoriteKey, readDetailFavorites, writeDetailFavorites, DETAIL_FAVORITES_KEY } from './dataDetailsFavorites';

const parameter = { kind: 'device', sourceHost: '192.168.0.22', deviceId: '1', cmdtype: 'A1', name: 'Current' };
test('distinguishes sources, devices and commands while canonicalizing source addresses', () => {
    const key = detailFavoriteKey(parameter);
    expect(key).toBe(detailFavoriteKey({ ...parameter, sourceHost: '192.168.0.22:8086', deviceName: 'Renamed UPS' }));
    ['sourceHost', 'deviceId', 'cmdtype', 'name'].forEach(field => {
        expect(detailFavoriteKey({ ...parameter, [field]: field === 'sourceHost' ? '192.168.0.23' : 'other' })).not.toBe(key);
    });
    expect(detailFavoriteKey({ ...parameter, sourceHost: 'localhost:8086' })).toBe(detailFavoriteKey({ ...parameter, sourceHost: '' }));
    expect(detailFavoriteKey(null)).toBe('');
    expect(detailFavoriteKey({ ...parameter, deviceId: '' })).toBe('');
});
test('custom parameters retain favorites when renamed and do not mix with device parameters', () => {
    const custom = { kind: 'custom', sourceHost: '192.168.0.22', paramId: '1', name: 'Total' };
    expect(detailFavoriteKey(custom)).toBe(detailFavoriteKey({ ...custom, name: 'Renamed' }));
    expect(detailFavoriteKey(custom)).not.toBe(detailFavoriteKey(parameter));
});
test('stores only unique identity strings, survives malformed JSON and reports inaccessible storage', () => {
    const storage = { getItem: jest.fn(() => '["a","a",null,{},3]'), setItem: jest.fn() };
    expect(readDetailFavorites(storage)).toEqual({ keys: ['a'], failed: false });
    expect(writeDetailFavorites(['a', 'a', 'b'], storage)).toBe(true);
    expect(storage.setItem).toHaveBeenCalledWith(DETAIL_FAVORITES_KEY, '["a","b"]');
    storage.getItem.mockReturnValue('{bad');
    expect(readDetailFavorites(storage)).toEqual({ keys: [], failed: true });
    storage.getItem.mockImplementation(() => { throw new Error('denied'); });
    expect(readDetailFavorites(storage).failed).toBe(true);
    storage.setItem.mockImplementation(() => { throw new Error('quota'); });
    expect(writeDetailFavorites(['a'], storage)).toBe(false);
});
