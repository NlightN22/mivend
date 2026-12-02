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

// Needs the dev Garage (make up). A private bucket and key per run keep the test server's files away from every contour's bucket.
export async function createTestObjectBucket(
    name: string,
    envPrefix: 'S3' | 'S3_FILES' = 'S3_FILES',
): Promise<TestObjectBucket> {
    const bucket = name.toLowerCase().replace(/_/g, '-');
    const keyId = `GK${randomBytes(12).toString('hex')}`;
    const secret = randomBytes(32).toString('hex');
    const script = resolve(__dirname, '../../../../infrastructure/scripts/garage-init.sh');
    await run('bash', [script, bucket, keyId, secret]);
    const endpoint = process.env.S3_ENDPOINT || 'http://localhost:3900';
    const client = new S3Client({
        endpoint,
        region: 'garage',
        forcePathStyle: true,
        credentials: { accessKeyId: keyId, secretAccessKey: secret },
    });
    const remove = async (): Promise<void> => {
        for (;;) {
            const page = await client.send(new ListObjectsV2Command({ Bucket: bucket }));
            const keys = (page.Contents ?? []).map(o => ({ Key: o.Key }));
            if (keys.length === 0) break;
            await client.send(
                new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys } }),
            );
        }
        await garage('bucket', 'delete', '--yes', bucket);
        await garage('key', 'delete', '--yes', keyId);
    };
    return {
        env: {
            S3_ENDPOINT: endpoint,
            S3_REGION: 'garage',
            [`${envPrefix}_BUCKET`]: bucket,
            [`${envPrefix}_ACCESS_KEY_ID`]: keyId,
            [`${envPrefix}_SECRET_ACCESS_KEY`]: secret,
        },
        remove,
    };
}
