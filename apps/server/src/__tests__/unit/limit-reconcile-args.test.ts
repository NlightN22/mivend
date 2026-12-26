import { describe, expect, it } from 'vitest';

import { parseArgs } from '../../scripts/limit-reconcile-args';

describe('limit reconcile arguments', () => {
    it('needs exactly one mode and an optional positive cap', () => {
        expect(() => parseArgs([])).toThrow();
        expect(() => parseArgs(['--dry-run', '--live'])).toThrow();
        expect(parseArgs(['--dry-run'])).toEqual({ live: false });
        expect(parseArgs(['--live', '--max-per-run=20'])).toEqual({ live: true, maxPerRun: 20 });
        expect(() => parseArgs(['--live', '--max-per-run=0'])).toThrow();
        expect(() => parseArgs(['--live', '--all'])).toThrow();
    });
});
