// Backup and restore of the private files bucket (document PDFs, contract scans) as plain files (#442).
// Usage (cwd apps/server, S3_ENDPOINT, S3_BUCKET and the S3 key pair in the env; files bucket is S3_BUCKET-files): node sync-files-bucket.mjs backup|restore <dir> [--dry-run]
// backup mirrors every object into <dir>/<key>; restore puts every file under <dir> back. Both are idempotent,
// verify sha256 and never remove anything on either side.
import { createRequire } from 'node:module';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const { createObjectStore, sha256Hex } = createRequire(join(process.cwd(), 'package.json'))(
    'shared',
);

async function filesUnder(dir, prefix = '') {
    const found = [];
    for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
        const rel = `${prefix}${entry.name}`;
        if (entry.isDirectory()) found.push(...(await filesUnder(dir, `${rel}/`)));
        else found.push(rel);
    }
    return found;
}

async function localSha(path) {
    try {
        return sha256Hex(await readFile(path));
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

async function main() {
    const [mode, dir, flag] = process.argv.slice(2);
    if (!['backup', 'restore'].includes(mode) || !dir)
        throw new Error('usage: backup|restore <dir> [--dry-run]');
    const dryRun = flag === '--dry-run';
    const store = createObjectStore();
    const total = { copied: 0, present: 0, failed: 0 };
    const keys = mode === 'backup' ? await store.list('') : await filesUnder(dir);
    for (const key of keys) {
        const path = join(dir, key);
        try {
            if (mode === 'backup') {
                const head = await store.head(key);
                if (head?.sha256 && head.sha256 === (await localSha(path))) {
                    total.present += 1;
                    continue;
                }
            }
            const data = mode === 'backup' ? await store.get(key) : await readFile(path);
            const have = mode === 'backup' ? await localSha(path) : (await store.head(key))?.sha256;
            if (have === sha256Hex(data)) {
                total.present += 1;
                continue;
            }
            if (!dryRun) {
                if (mode === 'backup') {
                    await mkdir(dirname(path), { recursive: true });
                    await writeFile(path, data);
                } else {
                    await store.put(key, data);
                }
                const check =
                    mode === 'backup' ? await localSha(path) : (await store.head(key))?.sha256;
                if (check !== sha256Hex(data)) throw new Error('checksum mismatch after copy');
            }
            total.copied += 1;
            console.log(`${dryRun ? 'would-copy' : 'copied'} ${key}`);
        } catch (error) {
            total.failed += 1;
            console.error(`failed ${key}: ${error}`);
        }
    }
    console.log(`${dryRun ? 'dry-run ' : ''}${mode} summary: ${JSON.stringify(total)}`);
    if (total.failed > 0) process.exit(1);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
