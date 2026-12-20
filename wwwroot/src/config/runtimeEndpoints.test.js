import fs from 'fs';
import path from 'path';
import { resolveAppBase, resolveExportDownloadUrl } from './endpoints';

describe('VIBuilder runtime endpoints', () => {
    test('routes local page files through the 8086 API service', () => {
        const source = fs.readFileSync(path.join(__dirname, '../../public/runtime-endpoints.js'), 'utf8');

        expect(source).toContain('localApiBase: `${window.location.protocol}//${window.location.hostname}:8086/api/local/`');
        expect(source).not.toContain('localApiBase: \'/api/local/\'');
    });

    test('preserves subpath prefix when hosted under /VIBuilder/', () => {
        expect(resolveAppBase({
            origin: 'http://192.168.1.100:8086',
            pathname: '/VIBuilder/index.html',
            publicUrl: '/VIBuilder',
        })).toBe('http://192.168.1.100:8086/VIBuilder');

        expect(resolveAppBase({
            origin: 'http://192.168.1.100:8086',
            pathname: '/VIBuilder/',
            publicUrl: '',
        })).toBe('http://192.168.1.100:8086/VIBuilder');

        expect(resolveAppBase({
            origin: 'http://localhost:8081',
            pathname: '/index.html',
            publicUrl: '',
        })).toBe('http://localhost:8081');
    });

    test('resolves exported zip download URL without duplicating /VIBuilder/ subpath', () => {
        const subBase = 'http://192.168.1.100:8086/VIBuilder/index.html';
        expect(resolveExportDownloadUrl('/VIBuilder/Images/exports/3d_123.zip', subBase))
            .toBe('http://192.168.1.100:8086/VIBuilder/Images/exports/3d_123.zip');
        expect(resolveExportDownloadUrl('VIBuilder/Images/exports/3d_123.zip', subBase))
            .toBe('http://192.168.1.100:8086/VIBuilder/Images/exports/3d_123.zip');
        expect(resolveExportDownloadUrl('/Images/exports/3d_123.zip', subBase))
            .toBe('http://192.168.1.100:8086/VIBuilder/Images/exports/3d_123.zip');
        expect(resolveExportDownloadUrl('Images/exports/3d_123.zip', subBase))
            .toBe('http://192.168.1.100:8086/VIBuilder/Images/exports/3d_123.zip');
        expect(resolveExportDownloadUrl('/Images/exports/3d_123.zip', 'http://localhost:8081/index.html'))
            .toBe('http://localhost:8081/Images/exports/3d_123.zip');
    });
});
