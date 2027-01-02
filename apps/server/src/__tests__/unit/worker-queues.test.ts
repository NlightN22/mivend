import { readdirSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../../../../..');
const QUEUE_CONSTANT = /export const [A-Z_]*QUEUE[A-Z_]* = '([a-z-]+)'/g;

function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
        return entry.name.endsWith('.ts') ? [path] : [];
    });
}

describe('worker job queues', () => {
    it('lists every plugin job queue in the worker, or its jobs never run', () => {
        const plugins = join(root, 'packages/plugins');
        const declared = readdirSync(plugins, { withFileTypes: true })
            .filter(entry => entry.isDirectory())
            .flatMap(entry => sources(join(plugins, entry.name, 'src')))
            .flatMap(file =>
                [...readFileSync(file, 'utf8').matchAll(QUEUE_CONSTANT)].map(m => m[1]),
            );
        const worker = readFileSync(join(root, 'apps/server/src/worker.ts'), 'utf8');
        expect(declared.length).toBeGreaterThan(0);
        for (const name of declared) expect(worker, name).toContain(`'${name}'`);
    });
});
