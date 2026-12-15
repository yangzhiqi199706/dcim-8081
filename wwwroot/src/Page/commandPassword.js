import bcrypt from 'bcryptjs';

export const hasCommandPassword = value => value !== undefined && value !== null;

export async function prepareCommandPassword(password, existing, cleared = false) {
    if (!password) return cleared || !hasCommandPassword(existing) ? null : existing;
    if (bcrypt.truncates(password)) throw new Error('commandPassword.tooLong');
    return { algorithm: 'bcrypt', hash: await bcrypt.hash(password, 10) };
}

export async function verifyCommandPassword(password, credential) {
    // Restrict saved work factors as page files are editable, untrusted input.
    if (!credential || credential.algorithm !== 'bcrypt' || typeof credential.hash !== 'string'
        || !/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(credential.hash)
        || !password || bcrypt.truncates(password)) return false;
    try { return await bcrypt.compare(password, credential.hash); }
    catch (error) { return false; }
}
