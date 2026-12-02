import { Inject, Injectable } from '@nestjs/common';
import { OBJECT_STORE, type ObjectStore } from 'shared';

import { CONTRACT_FILE_KEY_PREFIX } from './contract-file.constants';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Private objects, never served by the bucket or AssetServerPlugin: files leave only through ContractFileController.
@Injectable()
export class ContractFileStorageService {
    constructor(@Inject(OBJECT_STORE) private store: ObjectStore) {}

    async write(uuid: string, data: Buffer): Promise<void> {
        await this.store.put(this.key(uuid), data);
    }

    async read(uuid: string): Promise<Buffer | null> {
        return this.store.get(this.key(uuid));
    }

    async remove(uuid: string): Promise<void> {
        return this.store.delete(this.key(uuid));
    }

    private key(uuid: string): string {
        if (!UUID_RE.test(uuid)) throw new Error(`Invalid contract file uuid: ${uuid}`);
        return `${CONTRACT_FILE_KEY_PREFIX}${uuid.toLowerCase()}`;
    }
}
