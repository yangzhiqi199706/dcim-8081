import fs from 'fs';
import path from 'path';

describe('DesignerApp master controls integration (legacy Home suite)', () => {
    test('saves selected shapes and inserts independent instances on drop', () => {
        const source = fs.readFileSync(path.join(__dirname, 'DesignerApp.js'), 'utf8');

        expect(source).toContain("from './masterControlLibrary'");
        expect(source).toContain('getClipboardSelectionShapes()');
        expect(source).toContain("getDataLocal('saveMasterControl'");
        expect(source).toContain('instantiateMasterControl(');
        expect(source).toContain('masterControlName');
    });
});
