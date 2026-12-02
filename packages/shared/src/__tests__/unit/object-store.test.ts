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
        ListObjectsV2Command: class extends Cmd {},
    };
});

import { createObjectStore, filesBucketName, sha256Hex } from '../../object-store';

const env = {
    S3_ENDPOINT: 'http://s3.test',
    S3_BUCKET: 'assets',
    S3_ACCESS_KEY_ID: 'k',
    S3_SECRET_ACCESS_KEY: 's',
};

beforeEach(() => send.mockReset());

describe('createObjectStore', () => {
    it('refuses to build without an endpoint, a bucket and a key pair', () => {
        expect(() => createObjectStore({})).toThrow('are required');
        expect(() => createObjectStore({ ...env, S3_BUCKET: '' })).toThrow('are required');
        expect(() => createObjectStore({ ...env, S3_ACCESS_KEY_ID: '' })).toThrow('are required');
        expect(() => createObjectStore({ ...env, S3_SECRET_ACCESS_KEY: undefined })).toThrow(
            'are required',
        );
    });

    it('uses the derived files bucket, never the asset bucket the asset server serves', async () => {
        expect(filesBucketName(env)).toBe('assets-files');
        send.mockResolvedValue({});
        await createObjectStore(env).put('k1', Buffer.from('x'));
        expect(send.mock.calls[0][0].input.Bucket).toBe('assets-files');
    });

    it('stores the sha256 as object metadata on put', async () => {
        send.mockResolvedValue({});
        await createObjectStore(env).put('k1', Buffer.from('abc'), 'application/pdf');
        const input = send.mock.calls[0][0].input;
        expect(input).toMatchObject({
            Bucket: 'assets-files',
            Key: 'k1',
            ContentType: 'application/pdf',
        });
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

    it('lists every key under a prefix across pages', async () => {
        const store = createObjectStore(env);
        send.mockResolvedValueOnce({
            Contents: [{ Key: 'p/a' }],
            IsTruncated: true,
            NextContinuationToken: 't',
        });
        send.mockResolvedValueOnce({ Contents: [{ Key: 'p/b' }], IsTruncated: false });
        expect(await store.list('p/')).toEqual(['p/a', 'p/b']);
        expect(send.mock.calls[1][0].input.ContinuationToken).toBe('t');
    });
});
