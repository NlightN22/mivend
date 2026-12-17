import { Inject, Injectable } from '@nestjs/common';
import { OBJECT_STORE, type ObjectStore } from 'shared';

export const DOCUMENT_TEMPLATE_KEY_PREFIX = 'document-templates/';

// Private objects in the files bucket; the body is read only through the template service.
@Injectable()
export class DocumentTemplateStorageService {
    constructor(@Inject(OBJECT_STORE) private store: ObjectStore) {}

    async write(key: string, body: Buffer): Promise<void> {
        await this.store.put(key, body, 'text/html; charset=utf-8');
    }

    read(key: string): Promise<Buffer | null> {
        return this.store.get(key);
    }

    remove(key: string): Promise<void> {
        return this.store.delete(key);
    }
}
