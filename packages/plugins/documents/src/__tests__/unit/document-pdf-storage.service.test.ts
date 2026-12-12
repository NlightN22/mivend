import { createMemoryObjectStore } from 'shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { DocumentPdfStorageService } from '../../pdf/document-pdf-storage.service';

const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
let store: ReturnType<typeof createMemoryObjectStore>;
let storage: DocumentPdfStorageService;

beforeEach(() => {
    store = createMemoryObjectStore();
    storage = new DocumentPdfStorageService(store);
});

describe('DocumentPdfStorageService', () => {
    it('stores the object under the document uuid, never the number', async () => {
        await storage.write(UUID.toUpperCase(), Buffer.from('%PDF-1'));
        expect(store.keys()).toEqual([`document-pdfs/${UUID}.pdf`]);
        expect((await storage.read(UUID))?.toString()).toBe('%PDF-1');
    });

    it('overwrites a re-rendered file and reads null once removed', async () => {
        await storage.write(UUID, Buffer.from('v1'));
        await storage.write(UUID, Buffer.from('v2'));
        expect((await storage.read(UUID))?.toString()).toBe('v2');
        await storage.remove(UUID);
        await storage.remove(UUID);
        expect(await storage.read(UUID)).toBeNull();
    });

    it('keeps the offer next to the invoice file and removes both together', async () => {
        await storage.write(UUID, Buffer.from('inv'));
        await storage.write(UUID, Buffer.from('off'), 'offer');
        expect(store.keys().sort()).toEqual([
            `document-pdfs/${UUID}.offer.pdf`,
            `document-pdfs/${UUID}.pdf`,
        ]);
        expect((await storage.read(UUID, 'offer'))?.toString()).toBe('off');
        await storage.remove(UUID);
        expect(store.keys()).toEqual([]);
    });

    it('rejects anything that is not a uuid, so no key can be crafted', async () => {
        await expect(storage.read('../../etc/passwd')).rejects.toThrow('Invalid document uuid');
        await expect(storage.write('100-01-1', Buffer.from('x'))).rejects.toThrow();
        expect(store.keys()).toEqual([]);
    });
});
