import type { ChildProcess } from 'child_process';
import { readFileSync } from 'fs';
import { basename } from 'path';

import { exited, logPathOf } from '../access/harness/server-process';

function describe(child: ChildProcess): string {
    const path = logPathOf(child);
    if (!path) return `stack process ${child.pid}`;
    let tail = '';
    try {
        tail = readFileSync(path, 'utf8').trimEnd().split('\n').slice(-8).join('\n');
    } catch {
        tail = '(log unreadable)';
    }
    return `stack process ${child.pid} (${basename(path)})\n${tail}\n`;
}

// Calls onFail once: when a stack process dies while tests run, or when the run outlives timeoutMs.
export function watchStack(
    stack: ChildProcess[],
    timeoutMs: number,
    onFail: (reason: string) => void,
): () => void {
    let fired = false;
    const fail = (reason: string): void => {
        if (fired) return;
        fired = true;
        cancel();
        onFail(reason);
    };
    const listeners = stack.map(child => {
        const listener = (code: number | null, signal: string | null): void =>
            fail(`${describe(child)} exited (${code ?? signal}) during the run`);
        child.once('exit', listener);
        if (exited(child)) fail(`${describe(child)} was already gone`);
        return { child, listener };
    });
    const timer = setTimeout(() => fail(`run exceeded ${timeoutMs / 60_000} min`), timeoutMs);
    function cancel(): void {
        clearTimeout(timer);
        for (const { child, listener } of listeners) child.off('exit', listener);
    }
    return cancel;
}
