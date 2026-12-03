import { describe, expect, it } from 'vitest';

import {
    RANGE_CHANGES_NOT_ACKNOWLEDGED,
    RangeChangesNotAcknowledgedError,
    storedAcknowledgements,
    unacknowledged,
} from '../../range-change-ack.rules';

const pending = [{ uuid: 'a' }, { uuid: 'b' }];

describe('range change acknowledgement rules', () => {
    it('lists the pending changes the submit did not name', () => {
        expect(unacknowledged(pending, ['a'])).toEqual(['b']);
        expect(unacknowledged(pending, ['a', 'b', 'zzz'])).toEqual([]);
        expect(unacknowledged([], [])).toEqual([]);
    });

    it('stores only acknowledgements of changes that were pending, keeping the earlier ones', () => {
        expect(storedAcknowledgements(['old'], pending, ['a', 'zzz'])).toEqual(['old', 'a']);
        expect(storedAcknowledgements(['a'], pending, ['a'])).toEqual(['a']);
    });

    it('is a typed error that names the missing changes', () => {
        const error = new RangeChangesNotAcknowledgedError(['b']);
        expect(error.extensions).toMatchObject({
            code: RANGE_CHANGES_NOT_ACKNOWLEDGED,
            changeUuids: ['b'],
        });
    });
});
