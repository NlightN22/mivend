import { describe, expect, it } from 'vitest';

import { parseArgs } from '../../scripts/initial-limits-args';

const G = '--group=g1';
const LIVE = ['--live', G, '--report-dir=/tmp/r'];

describe('initial limits arguments', () => {
    it('needs exactly one mode and a group', () => {
        expect(() => parseArgs([G])).toThrow();
        expect(() => parseArgs(['--dry-run', '--live', G])).toThrow();
        expect(() => parseArgs(['--dry-run'])).toThrow('--group');
        expect(parseArgs(['--dry-run', G])).toEqual({
            live: false,
            placeholderTerm: false,
            groupErpIds: ['g1'],
        });
        expect(parseArgs(['--dry-run', G, '--group=g2']).groupErpIds).toEqual(['g1', 'g2']);
        expect(parseArgs(['--dry-run', G, '--placeholder-term']).placeholderTerm).toBe(true);
    });

    it('collects partner ids and refuses anything else', () => {
        expect(parseArgs(['--dry-run', G, '--partner=3', '--partner=7']).partnerIds).toEqual([
            3, 7,
        ]);
        expect(() => parseArgs(['--dry-run', G, '--partner=0'])).toThrow();
        expect(() => parseArgs(['--dry-run', G, '--partner=x'])).toThrow();
        expect(() => parseArgs(['--dry-run', G, '--all'])).toThrow();
    });

    it('never runs live without a partner or a cap, nor without the report directory', () => {
        expect(() => parseArgs(LIVE)).toThrow('never an open run');
        expect(() => parseArgs(['--live', G, '--max-partners=1'])).toThrow('--report-dir');
        expect(parseArgs([...LIVE, '--max-partners=5']).maxPartners).toBe(5);
        expect(parseArgs([...LIVE, '--partner=9']).partnerIds).toEqual([9]);
        expect(parseArgs([...LIVE, '--partner=9']).reportDir).toBe('/tmp/r');
        expect(() => parseArgs([...LIVE, '--max-partners=0'])).toThrow();
    });
});
