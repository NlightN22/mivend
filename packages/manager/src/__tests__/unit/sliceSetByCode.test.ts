import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchSliceSetByCode } from '../../api/salesSlices';

const answer = (body: unknown): void => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => body }));
};
const failure = (code: string): unknown => ({
    errors: [{ message: code, extensions: { code } }],
});

describe('fetchSliceSetByCode', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('returns the set the single read answers', async () => {
        answer({ data: { salesSliceSet: { id: '1', code: 'key-brands' } } });
        await expect(fetchSliceSetByCode('key-brands')).resolves.toMatchObject({ id: '1' });
    });

    it('maps not-found to null and keeps every other failure', async () => {
        answer(failure('ENTITY_NOT_FOUND'));
        await expect(fetchSliceSetByCode('gone')).resolves.toBeNull();
        answer(failure('FORBIDDEN'));
        await expect(fetchSliceSetByCode('gone')).rejects.toThrow('FORBIDDEN');
    });
});
