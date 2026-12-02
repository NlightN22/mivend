import { Inject, Injectable } from '@nestjs/common';
import { OBJECT_STORE, type ObjectStore } from 'shared';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DOCUMENT_PDF_KEY_PREFIX = 'document-pdfs/';

// Private objects, never served by the bucket or AssetServerPlugin: downloads go through DocumentPdfController.
@Injectable()
export class DocumentPdfStorageService {
    constructor(@Inject(OBJECT_STORE) private store: ObjectStore) {}

    async write(uuid: string, pdf: Buffer): Promise<void> {
        await this.store.put(this.key(uuid), pdf, 'application/pdf');
    }

    async read(uuid: string): Promise<Buffer | null> {
        return this.store.get(this.key(uuid));
    }

    async remove(uuid: string): Promise<void> {
        return this.store.delete(this.key(uuid));
    }

    private key(uuid: string): string {
        if (!UUID_RE.test(uuid)) throw new Error(`Invalid document uuid: ${uuid}`);
        return `${DOCUMENT_PDF_KEY_PREFIX}${uuid.toLowerCase()}.pdf`;
    }
}
