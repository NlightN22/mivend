import { execFile } from 'child_process';
import { randomBytes } from 'crypto';
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { resolve } from 'path';
import { promisify } from 'util';

const run = promisify(execFile);
const garage = (...args: string[]): Promise<{ stdout: string }> =>
    run('docker', ['exec', process.env.GARAGE_CONTAINER ?? 'docker-garage-1', '/garage', ...args]);

export interface TestObjectBucket {
    env: Record<string, string>;
    remove: () => Promise<void>;
}

// Needs the dev Garage (make up). Per run: an asset bucket `name`, its files bucket `name-files` and one key for both.
export async function createTestObjectBucket(name: string): Promise<TestObjectBucket> {
    const assets = name.toLowerCase().replace(/_/g, '-');
    const buckets = [assets, `${assets}-files`];
    const keyId = `GK${randomBytes(12).toString('hex')}`;
    const secret = randomBytes(32).toString('hex');
    const script = resolve(__dirname, '../../../../infrastructure/scripts/garage-init.sh');
    for (const bucket of buckets) await run('bash', [script, bucket, keyId, secret]);
    const endpoint = process.env.S3_ENDPOINT || 'http://localhost:3900';
    const client = new S3Client({
        endpoint,
        region: 'garage',
        forcePathStyle: true,
        credentials: { accessKeyId: keyId, secretAccessKey: secret },
    });
    const remove = async (): Promise<void> => {
        for (const bucket of buckets) {
            for (;;) {
                const page = await client.send(new ListObjectsV2Command({ Bucket: bucket }));
                const keys = (page.Contents ?? []).map(o => ({ Key: o.Key }));
                if (keys.length === 0) break;
                await client.send(
                    new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys } }),
                );
            }
            await garage('bucket', 'delete', '--yes', bucket);
        }
        await garage('key', 'delete', '--yes', keyId);
    };
    return {
        env: {
            S3_ENDPOINT: endpoint,
            S3_REGION: 'garage',
            S3_BUCKET: assets,
            S3_ACCESS_KEY_ID: keyId,
            S3_SECRET_ACCESS_KEY: secret,
        },
        remove,
    };
}
