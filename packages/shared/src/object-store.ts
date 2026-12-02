import { createHash } from 'crypto';
import {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    S3Client,
} from '@aws-sdk/client-s3';
import type { Readable } from 'stream';

export interface ObjectHead {
    size: number;
    sha256: string | null;
}

export interface ObjectStore {
    put(key: string, body: Buffer, contentType?: string): Promise<void>;
    get(key: string): Promise<Buffer | null>;
    getStream(key: string): Promise<Readable | null>;
    head(key: string): Promise<ObjectHead | null>;
    delete(key: string): Promise<void>;
    list(prefix: string): Promise<string[]>;
}

export const sha256Hex = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

const isMissing = (e: unknown): boolean => {
    const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    return (
        err.name === 'NoSuchKey' || err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404
    );
};

export function createObjectStore(env: NodeJS.ProcessEnv = process.env): ObjectStore {
    const bucket = env.S3_FILES_BUCKET;
    const accessKeyId = env.S3_FILES_ACCESS_KEY_ID;
    const secretAccessKey = env.S3_FILES_SECRET_ACCESS_KEY;
    if (!env.S3_ENDPOINT || !bucket || !accessKeyId || !secretAccessKey)
        throw new Error(
            'S3_ENDPOINT, S3_FILES_BUCKET, S3_FILES_ACCESS_KEY_ID and S3_FILES_SECRET_ACCESS_KEY are required',
        );
    // The asset server serves any key of the asset bucket without an access check.
    if (bucket === env.S3_BUCKET)
        throw new Error('S3_FILES_BUCKET must be a private bucket, not the asset bucket S3_BUCKET');
    const client = new S3Client({
        endpoint: env.S3_ENDPOINT,
        region: env.S3_REGION ?? 'garage',
        forcePathStyle: env.S3_FORCE_PATH_STYLE !== 'false',
        credentials: { accessKeyId, secretAccessKey },
    });
    const getObject = async (key: string): Promise<Readable | null> => {
        try {
            const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
            return (out.Body as Readable | undefined) ?? null;
        } catch (e) {
            if (isMissing(e)) return null;
            throw e;
        }
    };
    return {
        async put(key, body, contentType) {
            await client.send(
                new PutObjectCommand({
                    Bucket: bucket,
                    Key: key,
                    Body: body,
                    ContentType: contentType,
                    Metadata: { sha256: sha256Hex(body) },
                }),
            );
        },
        async get(key) {
            const stream = await getObject(key);
            if (!stream) return null;
            const chunks: Buffer[] = [];
            for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
            return Buffer.concat(chunks);
        },
        getStream: getObject,
        async head(key) {
            try {
                const out = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
                return { size: out.ContentLength ?? 0, sha256: out.Metadata?.sha256 ?? null };
            } catch (e) {
                if (isMissing(e)) return null;
                throw e;
            }
        },
        async list(prefix) {
            const keys: string[] = [];
            let token: string | undefined;
            do {
                const out = await client.send(
                    new ListObjectsV2Command({
                        Bucket: bucket,
                        Prefix: prefix,
                        ContinuationToken: token,
                    }),
                );
                for (const o of out.Contents ?? []) if (o.Key) keys.push(o.Key);
                token = out.IsTruncated ? out.NextContinuationToken : undefined;
            } while (token);
            return keys;
        },
        async delete(key) {
            await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
        },
    };
}

export const OBJECT_STORE = Symbol('OBJECT_STORE');
