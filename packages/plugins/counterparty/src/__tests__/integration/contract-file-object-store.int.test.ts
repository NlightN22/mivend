import fs from 'fs';
import {
    createObjectStore,
    createTestObjectBucket,
    type ObjectStore,
    type TestObjectBucket,
} from 'shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ContractFileStorageService } from '../../contract-file/contract-file-storage.service';

const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
let bucket: TestObjectBucket;
let store: ObjectStore;

beforeAll(async () => {
    bucket = await createTestObjectBucket(`mivend-it-${process.pid}-${Date.now()}`);
    store = createObjectStore(bucket.env);
});

afterAll(async () => {
    await bucket.remove();
});

const WRITERS = ['writeFile', 'appendFile', 'mkdir', 'rename', 'copyFile', 'open'] as const;

describe('ContractFileStorageService against the object store', () => {
    it('keeps the object private-keyed in the bucket and writes nothing to the container filesystem', async () => {
        const spies = [
            ...WRITERS.map(name => vi.spyOn(fs.promises, name)),
            vi.spyOn(fs, 'writeFileSync'),
            vi.spyOn(fs, 'mkdirSync'),
            vi.spyOn(fs, 'createWriteStream'),
        ];
        const service = new ContractFileStorageService(store);
        await service.write(UUID, Buffer.from('scan-bytes'));
        expect((await service.read(UUID))?.toString()).toBe('scan-bytes');
        expect(
            await store.head('contract-files/6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f'),
        ).toMatchObject({ size: 10 });
        for (const spy of spies) expect(spy).not.toHaveBeenCalled();
        await service.remove(UUID);
        expect(await service.read(UUID)).toBeNull();
        vi.restoreAllMocks();
    });
});
