export interface InitialLimitsArgs {
    live: boolean;
    partnerIds?: number[];
}

export const USAGE =
    'Usage: node dist/scripts/initial-limits.js (--dry-run | --live) [--partner=ID]...';

export function parseArgs(argv: string[]): InitialLimitsArgs {
    const modes = argv.filter(a => a === '--dry-run' || a === '--live');
    if (modes.length !== 1) throw new Error('Exactly one of --dry-run and --live is required');
    const out: InitialLimitsArgs = { live: modes[0] === '--live' };
    for (const arg of argv) {
        const [name, value = ''] = arg.split('=');
        if (name === '--dry-run' || name === '--live') continue;
        const id = Number(value);
        if (name !== '--partner' || !Number.isInteger(id) || id < 1)
            throw new Error(`Unknown or invalid argument ${arg}`);
        out.partnerIds = [...(out.partnerIds ?? []), id];
    }
    return out;
}
