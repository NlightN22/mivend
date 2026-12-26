export interface LimitReconcileArgs {
    live: boolean;
    maxPerRun?: number;
}

export const USAGE =
    'Usage: node dist/scripts/limit-reconcile.js (--dry-run | --live) [--max-per-run=N]';

export function parseArgs(argv: string[]): LimitReconcileArgs {
    const modes = argv.filter(a => a === '--dry-run' || a === '--live');
    if (modes.length !== 1) throw new Error('Exactly one of --dry-run and --live is required');
    const out: LimitReconcileArgs = { live: modes[0] === '--live' };
    for (const arg of argv) {
        const [name, value = ''] = arg.split('=');
        if (name === '--dry-run' || name === '--live') continue;
        const n = Number(value);
        if (name !== '--max-per-run' || !Number.isInteger(n) || n < 1)
            throw new Error(`Unknown or invalid argument ${arg}`);
        out.maxPerRun = n;
    }
    return out;
}
