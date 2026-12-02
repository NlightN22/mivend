import { createMemoryObjectStore } from 'shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ContractFileStorageService } from '../../contract-file/contract-file-storage.service';

const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
let store: ReturnType<typeof createMemoryObjectStore>;
let storage: ContractFileStorageService;

beforeEach(() => {
    store = createMemoryObjectStore();
    storage = new ContractFileStorageService(store);
});

describe('ContractFileStorageService', () => {
    it('stores the scan under its uuid key and reads it back', async () => {
        await storage.write(UUID.toUpperCase(), Buffer.from('scan'));
        expect(store.keys()).toEqual([`contract-files/${UUID}`]);
        expect((await storage.read(UUID))?.toString()).toBe('scan');
    });

    it('reads null for a missing or removed file', async () => {
        expect(await storage.read(UUID)).toBeNull();
        await storage.write(UUID, Buffer.from('x'));
        await storage.remove(UUID);
        expect(await storage.read(UUID)).toBeNull();
    });

    it('rejects a non-uuid so no key can be crafted', async () => {
        await expect(storage.read('../x')).rejects.toThrow('Invalid contract file uuid');
    });
});
