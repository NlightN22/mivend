import { createHash } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { MAX_CONTRACT_FILE_BYTES } from '@mivend/plugin-counterparty';

import { downloadContractFile, PermanentFileError } from '../../contract-file-download';

const BODY = Buffer.from('%PDF-1.4 scan');
const SHA256 = createHash('sha256').update(BODY).digest('hex');
const answering = (response: () => Response): typeof fetch =>
    vi.fn(async () => response()) as unknown as typeof fetch;
const ok = answering(() => new Response(BODY));
const URL_OK = 'https://files.example/scan';

describe('downloadContractFile', () => {
    it('accepts a matching sha256 digest', async () => {
        await expect(downloadContractFile(URL_OK, SHA256, ok)).resolves.toEqual(BODY);
    });

    it.each(['http://files.example/scan', 'file:///etc/passwd', 'not a url'])(
        'refuses %s without a request',
        async url => {
            const fetchImpl = answering(() => new Response(BODY));
            await expect(downloadContractFile(url, SHA256, fetchImpl)).rejects.toThrow(
                PermanentFileError,
            );
            expect(fetchImpl).not.toHaveBeenCalled();
        },
    );

    it.each([403, 404, 410])('treats HTTP %s as permanent', async status => {
        const refused = answering(() => new Response('', { status }));
        await expect(downloadContractFile(URL_OK, SHA256, refused)).rejects.toThrow(
            PermanentFileError,
        );
    });

    it.each([301, 302, 307])('treats a redirect (HTTP %s) as permanent', async status => {
        const fetchImpl = answering(
            () => new Response(null, { status, headers: { location: 'https://files.example/x' } }),
        );
        await expect(downloadContractFile(URL_OK, SHA256, fetchImpl)).rejects.toThrow(
            PermanentFileError,
        );
        expect(fetchImpl).toHaveBeenCalledWith(
            URL_OK,
            expect.objectContaining({ redirect: 'manual' }),
        );
    });

    it('keeps a server error retryable', async () => {
        const failing = answering(() => new Response('', { status: 503 }));
        const error = await downloadContractFile(URL_OK, SHA256, failing).catch(e => e);
        expect(error).not.toBeInstanceOf(PermanentFileError);
        expect(error.message).toContain('503');
    });

    it('rejects a hash mismatch', async () => {
        await expect(downloadContractFile(URL_OK, '0'.repeat(64), ok)).rejects.toThrow(
            'content hash mismatch',
        );
    });

    it('rejects a declared or an actual size over the limit', async () => {
        const declared = answering(
            () =>
                new Response(BODY, {
                    headers: { 'content-length': String(MAX_CONTRACT_FILE_BYTES + 1) },
                }),
        );
        const actual = answering(() => new Response(Buffer.alloc(MAX_CONTRACT_FILE_BYTES + 1)));
        for (const fetchImpl of [declared, actual]) {
            await expect(downloadContractFile(URL_OK, SHA256, fetchImpl)).rejects.toThrow(
                'size limit',
            );
        }
    });
});
