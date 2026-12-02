// One-time copy of document PDFs and contract scans from the old volumes into the object store (#442).
// Usage (cwd apps/server, S3_ENDPOINT, S3_BUCKET and the S3 key pair in the env; files bucket is S3_BUCKET-files):
//   node migrate-files-to-object-store.mjs [--dry-run] [--documents-dir <dir>] [--contracts-dir <dir>]
// Idempotent; never deletes or changes the source; exits 1 when any file failed.
import { createRequire } from 'node:module';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { createObjectStore, sha256Hex } = createRequire(join(process.cwd(), 'package.json'))(
    'shared',
);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCES = [
    { flag: '--documents-dir', prefix: 'document-pdfs/', suffix: '.pdf', type: 'application/pdf' },
    { flag: '--contracts-dir', prefix: 'contract-files/', suffix: '', type: undefined },
];

function parseArgs(argv) {
    const dryRun = argv.includes('--dry-run');
    const dirs = SOURCES.map(source => {
        const at = argv.indexOf(source.flag);
        return at === -1 ? null : argv[at + 1];
    });
    if (dirs.every(dir => !dir)) throw new Error('give --documents-dir and/or --contracts-dir');
    return { dryRun, dirs };
}

function uuidOf(name, suffix) {
    if (!name.endsWith(suffix)) return null;
    const uuid = name.slice(0, name.length - suffix.length);
    return UUID_RE.test(uuid) ? uuid.toLowerCase() : null;
}

async function copyOne(store, key, data, source, dryRun) {
    const sha = sha256Hex(data);
    const head = await store.head(key);
    if (head && head.size === data.length && head.sha256 === sha) return 'present';
    if (dryRun) return 'would-copy';
    await store.put(key, data, source.type);
    const after = await store.head(key);
    const stored = await store.get(key);
    if (!after || after.size !== data.length || !stored || sha256Hex(stored) !== sha)
        return 'failed';
    return 'copied';
}

async function main() {
    const { dryRun, dirs } = parseArgs(process.argv.slice(2));
    const store = createObjectStore();
    const total = { copied: 0, 'would-copy': 0, present: 0, failed: 0, ignored: 0 };
    for (const [index, source] of SOURCES.entries()) {
        if (!dirs[index]) continue;
        for (const name of await readdir(dirs[index])) {
            const uuid = uuidOf(name, source.suffix);
            if (!uuid) {
                total.ignored += 1;
                console.log(`ignored  ${dirs[index]}/${name}`);
                continue;
            }
            const key = `${source.prefix}${uuid}${source.suffix}`;
            let result;
            try {
                result = await copyOne(
                    store,
                    key,
                    await readFile(join(dirs[index], name)),
                    source,
                    dryRun,
                );
            } catch (error) {
                result = 'failed';
                console.error(`error    ${key}: ${error}`);
            }
            total[result] += 1;
            console.log(`${result.padEnd(8)} ${key}`);
        }
    }
    console.log(`${dryRun ? 'dry-run ' : ''}summary: ${JSON.stringify(total)}`);
    if (total.failed > 0) process.exit(1);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
