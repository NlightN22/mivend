import { afterEach, describe, expect, it, vi } from 'vitest';

import { MAX_UPLOAD_BYTES } from 'shared/src/upload-limits';

import { uploadMultipart } from '../../api/contractFiles';

const file = (size: number): File => {
    const f = new File(['x'], 'scan.pdf', { type: 'application/pdf' });
    Object.defineProperty(f, 'size', { value: size });
    return f;
};

describe('uploadMultipart size limit', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('refuses a file over the limit before sending it and names the limit', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        await expect(
            uploadMultipart('mutation X { x }', {}, file(MAX_UPLOAD_BYTES + 1)),
        ).rejects.toMatchObject({
            code: 'CONTRACT_FILE_TOO_LARGE',
            message: expect.stringContaining('20'),
        });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('turns a proxy 413 into the same readable error', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 413 }));

        await expect(
            uploadMultipart('mutation X { x }', {}, file(3_800_000)),
        ).rejects.toMatchObject({ code: 'CONTRACT_FILE_TOO_LARGE' });
    });
});
