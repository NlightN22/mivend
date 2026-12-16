import { describe, expect, it } from 'vitest';

import { parseArgs } from '../../scripts/partner-sweeps-args';

describe('partner sweeps arguments', () => {
    it('needs exactly one of --dry-run and --live', () => {
        expect(() => parseArgs([])).toThrow();
        expect(() => parseArgs(['--dry-run', '--live'])).toThrow();
        expect(() => parseArgs(['--live', '--live'])).toThrow();
    });

    it('defaults the ceilings and reads the options', () => {
        expect(parseArgs(['--dry-run'])).toEqual({ live: false, maxLinks: 200, maxPartners: 60 });
        expect(parseArgs(['--live', '--only=links', '--max-links=5', '--max-partners=1'])).toEqual({
            live: true,
            only: 'links',
            maxLinks: 5,
            maxPartners: 1,
        });
    });

    it('refuses unknown or malformed arguments', () => {
        expect(() => parseArgs(['--live', '--only=all'])).toThrow();
        expect(() => parseArgs(['--live', '--max-links=x'])).toThrow();
        expect(() => parseArgs(['--live', '--force'])).toThrow();
    });
});
