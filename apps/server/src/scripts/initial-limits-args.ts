export interface InitialLimitsArgs {
    live: boolean;
    partnerIds?: number[];
    maxPartners?: number;
    placeholderTerm: boolean;
    groupErpIds: string[];
    reportDir?: string;
}

export const USAGE =
    'Usage: node dist/scripts/initial-limits.js (--dry-run | --live) [--partner=ID]... [--max-partners=N] [--placeholder-term] --group=ERP_ID... [--report-dir=DIR]  (--live needs --partner or --max-partners, and --report-dir)';

function positive(value: string, flag: string): number {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) throw new Error(`${flag} needs a positive integer`);
    return n;
}

export function parseArgs(argv: string[]): InitialLimitsArgs {
    const modes = argv.filter(a => a === '--dry-run' || a === '--live');
    if (modes.length !== 1) throw new Error('Exactly one of --dry-run and --live is required');
    const out: InitialLimitsArgs = {
        live: modes[0] === '--live',
        placeholderTerm: false,
        groupErpIds: [],
    };
    for (const arg of argv) {
        const [name, value = ''] = arg.split('=');
        if (name === '--dry-run' || name === '--live') continue;
        if (name === '--placeholder-term') out.placeholderTerm = true;
        else if (name === '--partner')
            out.partnerIds = [...(out.partnerIds ?? []), positive(value, name)];
        else if (name === '--group' && value) out.groupErpIds.push(value);
        else if (name === '--report-dir' && value) out.reportDir = value;
        else if (name === '--max-partners') out.maxPartners = positive(value, name);
        else throw new Error(`Unknown argument ${arg}`);
    }
    if (out.groupErpIds.length === 0)
        throw new Error('--group=ERP_ID is required: the group whose subtree is in scope');
    if (out.live && !out.reportDir)
        throw new Error('--live needs --report-dir=DIR for the before and after lists');
    if (out.live && !out.partnerIds && !out.maxPartners)
        throw new Error('--live needs --partner=ID or --max-partners=N, never an open run');
    return out;
}
