import { createHash } from 'crypto';
import { MAX_CONTRACT_FILE_BYTES } from '@mivend/plugin-counterparty';

const DOWNLOAD_TIMEOUT_MS = 60_000;

// A failure no retry can fix (expired link, wrong content); only a newer event helps.
export class PermanentFileError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PermanentFileError';
    }
}

export async function downloadContractFile(
    url: string,
    expectedHash: string,
    fetchImpl: typeof fetch = fetch,
): Promise<Buffer> {
    if (!URL.canParse(url) || new URL(url).protocol !== 'https:') {
        throw new PermanentFileError('download link is not https');
    }
    // A redirect could leave https, and a presigned link never needs one: retrying cannot help.
    const response = await fetchImpl(url, {
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
        redirect: 'manual',
    });
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        throw new PermanentFileError('download link redirects');
    }
    if ([403, 404, 410].includes(response.status)) {
        throw new PermanentFileError(`download refused with HTTP ${response.status}`);
    }
    if (!response.ok) throw new Error(`download failed with HTTP ${response.status}`);
    if (Number(response.headers.get('content-length') ?? 0) > MAX_CONTRACT_FILE_BYTES) {
        throw new PermanentFileError('file exceeds the size limit');
    }
    const body = await readCapped(response);
    if (body.length === 0) throw new PermanentFileError('file is empty');
    if (createHash('sha256').update(body).digest('hex') !== expectedHash.toLowerCase()) {
        throw new PermanentFileError('content hash mismatch');
    }
    return body;
}

async function readCapped(response: Response): Promise<Buffer> {
    if (!response.body) return Buffer.alloc(0);
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        total += chunk.length;
        if (total > MAX_CONTRACT_FILE_BYTES) {
            throw new PermanentFileError('file exceeds the size limit');
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}
