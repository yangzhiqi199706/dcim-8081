import { loadCabinetSnapshot, loadCabinetCatalog, cabinetAssetRequest, loadCabinetAssetDetail, createCabinetRequestQueue, readCabinetSnapshot, invalidateCabinetSnapshot } from './cabinetAssetsApi';
import httpsend from '../Assets/httpsend';
jest.mock('../Assets/httpsend', () => ({ getData: jest.fn() }));
beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); });

test('uses existing asset authentication and only sends whitelisted read requests', async () => {
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    await expect(cabinetAssetRequest('GetCabinetListKey', {})).rejects.toThrow('cabinetAssets.authRequired');
    expect(httpsend.getData).not.toHaveBeenCalled();
    localStorage.setItem('token', 'test-session');
    await cabinetAssetRequest('GetCabinetListKey', { ComboBox: 'all' });
    expect(httpsend.getData).toHaveBeenCalledWith('GetCabinetListKey', { ComboBox: 'all', token: 'test-session' }, expect.objectContaining({ timeout: 20000 }));
    await expect(cabinetAssetRequest('ChangeCabinetKey', {})).rejects.toThrow();
    expect(httpsend.getData).toHaveBeenCalledTimes(1);
});

test('limits the 25-cabinet burst and starts queued reads only when a transport slot is available', async () => {
    const queue=createCabinetRequestQueue(6);
    let active=0,peak=0;
    const tasks=Array.from({length:75},()=>queue(async()=>{
        active++;peak=Math.max(peak,active);await Promise.resolve();active--;return true;
    }));
    expect(await Promise.all(tasks)).toHaveLength(75);expect(peak).toBeLessThanOrEqual(6);expect(peak).toBeGreaterThan(1);
});

test('loads the cabinet, exact U grid and authoritative RatedU without changing the backend', async () => {
    const request = jest.fn(async route => ({ code: 100, data: route === 'GetCabinetDetailKey' ? { id: '7', column: 'A', position: '1' }
        : route === 'GetCabinetUKey' ? [{ CabinetId: '7', ULocation: '1', AssetsId: null, UStatus: null }] : { RatedU: '1' } }));
    const result = await loadCabinetSnapshot('7', request);
    expect(result.summary).toMatchObject({ valid: true, free: 1, rate: 0 });
    expect(request.mock.calls.map(call => call[0])).toEqual(['GetCabinetDetailKey', 'GetCabinetUKey', 'GetAssetVisualizationKey']);
    expect(request.mock.calls[2][1]).toEqual({ CabinetId: '7' });
});

test('failed capacity metadata stays unknown but returned assets remain inspectable', async () => {
    const request = async route => {
        if (route === 'GetAssetVisualizationKey') throw new Error('unavailable');
        return { code: 100, data: route === 'GetCabinetDetailKey' ? { id: '7' }
            : [{ CabinetId: '7', ULocation: '1', AssetsId: '12', UStatus: '0' }] };
    };
    const result = await loadCabinetSnapshot('7', request);
    expect(result.summary.valid).toBe(false); expect(result.summary.assets[0].id).toBe('12');
    await expect(loadCabinetAssetDetail('13', ['12'], request)).rejects.toThrow();
    await expect(loadCabinetCatalog(async () => ({ code: 300 }))).rejects.toThrow('cabinetAssets.authRequired');
});
test('a successful asset mutation invalidates old in-flight reads before sharing new cabinet data',async()=>{
    localStorage.setItem('token','mutation-cache-test');let finish;
    httpsend.getData.mockImplementation(route=>route==='GetCabinetDetailKey'?new Promise(resolve=>{finish=resolve;}):Promise.resolve({code:100,data:route==='GetCabinetUKey'?[{CabinetId:'91',ULocation:1,UStatus:null,AssetsId:null}]:{RatedU:1}}));
    const stale=readCabinetSnapshot('91');for(let i=0;i<8&&!finish;i++)await Promise.resolve();
    invalidateCabinetSnapshot('91');finish({code:100,data:{id:'91'}});
    await expect(stale).rejects.toThrow('cabinetAssets.operationChanged');
    httpsend.getData.mockImplementation(async route=>({code:100,data:route==='GetCabinetDetailKey'?{id:'91'}:route==='GetCabinetUKey'?[{CabinetId:'91',ULocation:1,UStatus:null,AssetsId:null}]:{RatedU:1}}));
    expect((await readCabinetSnapshot('91')).summary.free).toBe(1);
    expect(httpsend.getData).toHaveBeenCalledTimes(6);
});
