import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
vi.mock('@aws-sdk/client-s3', () => {
    class Cmd {
        constructor(public input: Record<string, unknown>) {}
    }
    return {
        S3Client: class {
            send = send;
        },
        PutObjectCommand: class extends Cmd {},
        GetObjectCommand: class extends Cmd {},
        HeadObjectCommand: class extends Cmd {},
        DeleteObjectCommand: class extends Cmd {},
    };
});

import { createObjectStore, sha256Hex } from '../../object-store';

const env = {
    S3_ENDPOINT: 'http://s3.test',
    S3_BUCKET: 'b',
    S3_ACCESS_KEY_ID: 'k',
    S3_SECRET_ACCESS_KEY: 's',
};

beforeEach(() => send.mockReset());

describe('createObjectStore', () => {
    it('refuses to build without an endpoint and a bucket', () => {
        expect(() => createObjectStore({})).toThrow('S3_ENDPOINT and S3_BUCKET are required');
    });

    it('stores the sha256 as object metadata on put', async () => {
        send.mockResolvedValue({});
        await createObjectStore(env).put('k1', Buffer.from('abc'), 'application/pdf');
        const input = send.mock.calls[0][0].input;
        expect(input).toMatchObject({ Bucket: 'b', Key: 'k1', ContentType: 'application/pdf' });
        expect(input.Metadata).toEqual({ sha256: sha256Hex(Buffer.from('abc')) });
    });

    it('reads a missing object as null and rethrows other errors', async () => {
        const store = createObjectStore(env);
        send.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NoSuchKey' }));
        expect(await store.get('k')).toBeNull();
        send.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotFound' }));
        expect(await store.head('k')).toBeNull();
        send.mockRejectedValueOnce(new Error('boom'));
        await expect(store.get('k')).rejects.toThrow('boom');
    });

    it('reads the bytes through the stream and reports size and checksum on head', async () => {
        const store = createObjectStore(env);
        send.mockResolvedValueOnce({
            Body: (async function* () {
                yield Buffer.from('ab');
                yield Buffer.from('c');
            })(),
        });
        expect((await store.get('k'))?.toString()).toBe('abc');
        send.mockResolvedValueOnce({ ContentLength: 3, Metadata: { sha256: 'h' } });
        expect(await store.head('k')).toEqual({ size: 3, sha256: 'h' });
    });
});
