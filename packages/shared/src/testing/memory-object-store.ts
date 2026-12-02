import { Readable } from 'stream';

import { sha256Hex, type ObjectStore } from '../object-store';

export function createMemoryObjectStore(): ObjectStore & { keys(): string[] } {
    const objects = new Map<string, Buffer>();
    return {
        async put(key, body) {
            objects.set(key, Buffer.from(body));
        },
        async get(key) {
            return objects.get(key) ?? null;
        },
        async getStream(key) {
            const body = objects.get(key);
            return body ? Readable.from([body]) : null;
        },
        async head(key) {
            const body = objects.get(key);
            return body ? { size: body.length, sha256: sha256Hex(body) } : null;
        },
        async delete(key) {
            objects.delete(key);
        },
        async list(prefix) {
            return [...objects.keys()].filter(k => k.startsWith(prefix));
        },
        keys: () => [...objects.keys()],
    };
}
