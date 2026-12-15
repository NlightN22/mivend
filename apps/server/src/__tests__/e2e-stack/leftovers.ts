import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';

import { deleteVhost, listVhosts } from '../access/harness/rabbit-vhost';
import { dropDatabase, listDatabases } from '../access/harness/test-database';
import { deleteIndices } from './search-indices';
import { E2E_PREFIX, E2E_SLOT, STACK_DIR } from './stack-env';

const stateFile = (slot: string): string => resolve(STACK_DIR, `process-groups${slot}.json`);
const STATE_FILE = stateFile(E2E_SLOT);

export function recordGroups(pgids: number[]): void {
    writeFileSync(STATE_FILE, JSON.stringify(pgids));
}

// Also the last teardown step: a group whose leader exited can still hold Playwright or Chrome.
export function killRecordedGroups(file: string = STATE_FILE): void {
    if (!existsSync(file)) return;
    for (const pgid of JSON.parse(readFileSync(file, 'utf8')) as number[]) {
        try {
            process.kill(-pgid, 'SIGKILL');
        } catch {
            // already gone
        }
    }
    rmSync(file);
}

// Runs hold the e2e lock, so anything left with the prefix belongs to a killed run.
// Only the first shard of a parallel night run sweeps, before the others boot.
export async function sweepLeftovers(env: Record<string, string>): Promise<void> {
    for (const file of readdirSync(STACK_DIR).filter(f => /^process-groups.*\.json$/.test(f)))
        killRecordedGroups(resolve(STACK_DIR, file));
    for (const name of await listDatabases(E2E_PREFIX)) await dropDatabase(name);
    for (const name of (await listVhosts()).filter(n => n.startsWith(E2E_PREFIX)))
        await deleteVhost(name);
    await deleteIndices(env, E2E_PREFIX);
}
