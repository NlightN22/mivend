import { Inject, Injectable } from '@nestjs/common';
import { OBJECT_STORE, type ObjectStore } from 'shared';

export const REBATE_DOCUMENT_KEY_PREFIX = 'rebate-agreement-documents/';

// Private objects in the files bucket; downloads go through RebateAgreementDocumentController after the access check.
@Injectable()
export class RebateDocumentStorageService {
    constructor(@Inject(OBJECT_STORE) private store: ObjectStore) {}

    async write(key: string, pdf: Buffer): Promise<void> {
        await this.store.put(key, pdf, 'application/pdf');
    }

    read(key: string): Promise<Buffer | null> {
        return this.store.get(key);
    }

    remove(key: string): Promise<void> {
        return this.store.delete(key);
    }
}
