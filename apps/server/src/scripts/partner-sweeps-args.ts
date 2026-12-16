export interface SweepArgs {
    live: boolean;
    only?: 'links' | 'empty';
    maxLinks: number;
    maxPartners: number;
}

export const USAGE =
    'Usage: node dist/scripts/partner-sweeps.js (--dry-run | --live) [--only=links|empty] [--max-links=N] [--max-partners=N]';

function positive(value: string, flag: string): number {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) throw new Error(`${flag} needs a non-negative integer`);
    return n;
}

export function parseArgs(argv: string[]): SweepArgs {
    const modes = argv.filter(a => a === '--dry-run' || a === '--live');
    if (modes.length !== 1) throw new Error('Exactly one of --dry-run and --live is required');
    const out: SweepArgs = { live: modes[0] === '--live', maxLinks: 200, maxPartners: 60 };
    for (const arg of argv) {
        const [name, value = ''] = arg.split('=');
        if (name === '--dry-run' || name === '--live') continue;
        if (name === '--only' && (value === 'links' || value === 'empty')) out.only = value;
        else if (name === '--max-links') out.maxLinks = positive(value, name);
        else if (name === '--max-partners') out.maxPartners = positive(value, name);
        else throw new Error(`Unknown argument ${arg}`);
    }
    return out;
}
