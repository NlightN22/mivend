import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const IV_BYTES = 12;
const KEY_BYTES = 32;

export function parseTokenKey(base64: string): Buffer {
    const key = Buffer.from(base64.trim(), 'base64');
    if (key.length !== KEY_BYTES) throw new Error(`a ${KEY_BYTES}-byte base64 key is required`);
    return key;
}

export function sealToken(key: Buffer, plain: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [VERSION, iv, cipher.getAuthTag(), body]
        .map(p => (typeof p === 'string' ? p : p.toString('base64')))
        .join(':');
}

// Null for a value that is tampered, sealed with another key or of an unknown version.
export function openToken(key: Buffer, sealed: string): string | null {
    const [version, iv, tag, body] = sealed.split(':');
    if (version !== VERSION || !iv || !tag || body === undefined) return null;
    try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        return Buffer.concat([
            decipher.update(Buffer.from(body, 'base64')),
            decipher.final(),
        ]).toString('utf8');
    } catch {
        return null;
    }
}
