import { spawnSync } from 'child_process';
import { resolve } from 'path';

export interface InboxMessage {
    stream: string;
    entityId: string;
    version?: string;
    fields?: Record<string, unknown>;
}

const REPO_ROOT = resolve(__dirname, '../../..');

// Delivers ERP messages into the stack database's inbox and waits until the worker has applied them; the encoding lives in the server package.
export function deliverToInbox(messages: InboxMessage[], allowNoop = false): void {
    if (messages.length === 0) return;
    const result = spawnSync(
        'pnpm',
        [
            '--filter',
            'server',
            'exec',
            'ts-node',
            '--transpile-only',
            'src/__tests__/seed-delivery/cli.ts',
        ],
        { cwd: REPO_ROOT, input: JSON.stringify({ messages, allowNoop }), encoding: 'utf8' },
    );
    if (result.status !== 0)
        throw new Error(`Inbox delivery failed: ${result.stderr || result.stdout}`);
}
