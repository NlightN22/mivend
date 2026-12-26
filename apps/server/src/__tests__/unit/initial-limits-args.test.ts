import { describe, expect, it } from 'vitest';

import { parseArgs } from '../../scripts/initial-limits-args';

describe('initial limits arguments', () => {
    it('needs exactly one mode', () => {
        expect(() => parseArgs([])).toThrow();
        expect(() => parseArgs(['--dry-run', '--live'])).toThrow();
        expect(parseArgs(['--dry-run'])).toEqual({ live: false, placeholderTerm: false });
        expect(parseArgs(['--dry-run', '--placeholder-term']).placeholderTerm).toBe(true);
        expect(parseArgs(['--live', '--max-partners=1']).live).toBe(true);
    });

    it('collects partner ids and refuses anything else', () => {
        expect(parseArgs(['--dry-run', '--partner=3', '--partner=7']).partnerIds).toEqual([3, 7]);
        expect(() => parseArgs(['--dry-run', '--partner=0'])).toThrow();
        expect(() => parseArgs(['--dry-run', '--partner=x'])).toThrow();
        expect(() => parseArgs(['--dry-run', '--all'])).toThrow();
    });

    it('never runs live without a partner or a cap', () => {
        expect(() => parseArgs(['--live'])).toThrow('never an open run');
        expect(parseArgs(['--live', '--max-partners=5']).maxPartners).toBe(5);
        expect(parseArgs(['--live', '--partner=9']).partnerIds).toEqual([9]);
        expect(() => parseArgs(['--live', '--max-partners=0'])).toThrow();
    });
});
