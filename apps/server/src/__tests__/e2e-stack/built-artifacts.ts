import { createHash } from 'crypto';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

import { REPO_ROOT, STACK_DIR } from './stack-env';

export const builtMode = process.env.E2E_BUILT === '1';

const SOURCES = [
    'apps/server/src',
    'packages/storefront',
    'packages/manager',
    'packages/ui-kit',
    'packages/shared',
];
// The storefront is built non-production: its demo-only pages and the stub payment buttons (import.meta.env.PROD) are what the specs drive.
const BUILDS: Array<{ label: string; args: string[]; env?: Record<string, string> }> = [
    { label: 'server', args: ['--filter', 'server', 'exec', 'tsc'] },
    {
        label: 'storefront',
        args: ['--filter', '@mivend/storefront', 'exec', 'vite', 'build'],
        env: { NODE_ENV: 'development' },
    },
    { label: 'manager', args: ['--filter', '@mivend/manager', 'exec', 'vite', 'build'] },
];

const ARTIFACTS = [
    'apps/server/dist/main.js',
    'packages/storefront/dist/index.html',
    'packages/manager/dist/index.html',
].map(file => resolve(REPO_ROOT, file));

function sourceHash(): string {
    const files = execFileSync(
        'git',
        ['ls-files', '-co', '--exclude-standard', '-z', '--', ...SOURCES],
        {
            cwd: REPO_ROOT,
            maxBuffer: 64 * 1024 * 1024,
        },
    )
        .toString()
        .split('\0')
        .filter(file => file && !file.includes('/__tests__/') && !file.endsWith('.md'))
        .sort();
    const hash = createHash('sha1');
    for (const file of files) {
        try {
            hash.update(file).update(readFileSync(resolve(REPO_ROOT, file)));
        } catch {
            // listed but deleted in the working tree
        }
    }
    return hash.digest('hex').slice(0, 16);
}

// The first shard builds once per source hash; followers wait for its marker.
export async function ensureBuilt(follower: boolean, waitMs: number): Promise<void> {
    const marker = resolve(STACK_DIR, `built2-${sourceHash()}`);
    if (follower) {
        for (
            let waited = 0;
            !(existsSync(marker) && ARTIFACTS.every(existsSync));
            waited += 2_000
        ) {
            if (waited > waitMs) throw new Error('the first shard never finished the build');
            await new Promise(done => setTimeout(done, 2_000));
        }
        return;
    }
    if (existsSync(marker) && ARTIFACTS.every(existsSync)) return;
    for (const { label, args, env } of BUILDS) {
        const started = Date.now();
        const result = spawnSync('pnpm', args, {
            cwd: REPO_ROOT,
            stdio: 'inherit',
            env: { ...process.env, ...env },
        });
        if (result.status !== 0) throw new Error(`e2e build of ${label} failed`);
        console.log(`e2e stack: built ${label} in ${((Date.now() - started) / 1000).toFixed(0)}s`);
    }
    writeFileSync(marker, String(Date.now()));
}
