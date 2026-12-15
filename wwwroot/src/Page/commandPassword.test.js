import bcrypt from 'bcryptjs';
import { hasCommandPassword, prepareCommandPassword, verifyCommandPassword } from './commandPassword';

test('old configurations stay password-free and explicit clearing removes a saved digest', async () => {
    expect(hasCommandPassword(undefined)).toBe(false);
    expect(hasCommandPassword(null)).toBe(false);
    expect(await prepareCommandPassword('', undefined)).toBeNull();
    const saved = await prepareCommandPassword('control-code');
    expect(await prepareCommandPassword('', saved)).toBe(saved);
    expect(await prepareCommandPassword('', saved, true)).toBeNull();
});

test('salts hashes independently, preserves significant whitespace, and verifies serialized data', async () => {
    const first = await prepareCommandPassword(' control-code ');
    const second = await prepareCommandPassword(' control-code ');
    expect(first.hash).not.toBe(second.hash);
    expect(JSON.stringify(first)).not.toContain('control-code');
    expect(await verifyCommandPassword(' control-code ', JSON.parse(JSON.stringify(first)))).toBe(true);
    expect(await verifyCommandPassword('control-code', first)).toBe(false);
    expect(await verifyCommandPassword('', first)).toBe(false);
});

test('rejects byte truncation and refuses malformed or excessive-work-factor stored credentials', async () => {
    await expect(prepareCommandPassword('x'.repeat(73))).rejects.toThrow('commandPassword.tooLong');
    await expect(prepareCommandPassword('\u00e9'.repeat(37))).rejects.toThrow('commandPassword.tooLong');
    const compare = jest.spyOn(bcrypt, 'compare');
    try {
        for (const credential of [{}, false, 'bad', { algorithm: 'bcrypt', hash: '$2b$31$' + 'A'.repeat(53) }, { algorithm: 'bcrypt', hash: 'bad' }]) {
            expect(hasCommandPassword(credential)).toBe(true);
            expect(await verifyCommandPassword('control-code', credential)).toBe(false);
        }
        expect(compare).not.toHaveBeenCalled();
    } finally { compare.mockRestore(); }
});
