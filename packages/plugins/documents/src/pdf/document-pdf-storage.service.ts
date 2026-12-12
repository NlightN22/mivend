import { Inject, Injectable } from '@nestjs/common';
import { OBJECT_STORE, type ObjectStore } from 'shared';

import { PRINT_FORMS, type PrintFormCode } from './print-forms';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DOCUMENT_PDF_KEY_PREFIX = 'document-pdfs/';

// Private objects, never served by the bucket or AssetServerPlugin: downloads go through DocumentPdfController.
@Injectable()
export class DocumentPdfStorageService {
    constructor(@Inject(OBJECT_STORE) private store: ObjectStore) {}

    async write(uuid: string, pdf: Buffer, form: PrintFormCode = 'invoice'): Promise<void> {
        await this.store.put(this.key(uuid, form), pdf, 'application/pdf');
    }

    async read(uuid: string, form: PrintFormCode = 'invoice'): Promise<Buffer | null> {
        return this.store.get(this.key(uuid, form));
    }

    // Removes every print form of the document.
    async remove(uuid: string): Promise<void> {
        for (const form of PRINT_FORMS) await this.store.delete(this.key(uuid, form.code));
    }

    private key(uuid: string, form: PrintFormCode): string {
        if (!UUID_RE.test(uuid)) throw new Error(`Invalid document uuid: ${uuid}`);
        const suffix = PRINT_FORMS.find(f => f.code === form)?.storageSuffix ?? '';
        return `${DOCUMENT_PDF_KEY_PREFIX}${uuid.toLowerCase()}${suffix}.pdf`;
    }
}
