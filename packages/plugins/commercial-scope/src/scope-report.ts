import { sliceByKey } from './slices/slice-registry';
import {
    ALL_SLICE_KEY,
    type CriterionNode,
    type CriterionReport,
    type CriterionResult,
} from './types';

// Reason codes are translated in the client.
export const REASONS = {
    all: 'SCOPE_REASON_ALL',
    stale: 'SCOPE_REASON_STALE_DATA',
    removed: 'SCOPE_REASON_SLICE_REMOVED',
    missingMatches: 'SCOPE_REASON_VALUE_MISSING_MATCHES',
    missingUnknown: 'SCOPE_REASON_VALUE_UNKNOWN',
    matched: 'SCOPE_REASON_MATCHED',
    notMatched: 'SCOPE_REASON_NOT_MATCHED',
    excluded: 'SCOPE_REASON_EXCLUDED',
} as const;

function decide(
    criterion: CriterionNode,
    held: boolean,
    missing: boolean,
    stale: ReadonlySet<string>,
): [CriterionResult, string] {
    if (criterion.sliceKey === ALL_SLICE_KEY) return ['matched', REASONS.all];
    if (stale.has(criterion.sliceKey)) return ['unknown', REASONS.stale];
    const def = sliceByKey(criterion.sliceKey);
    if (!def) return ['unknown', REASONS.removed];
    const meaning = def.missingMeaning;
    if (missing && meaning === 'match') return ['matched', REASONS.missingMatches];
    if (missing && meaning === 'unknown') return ['unknown', REASONS.missingUnknown];
    if (!held) return ['not_matched', REASONS.notMatched];
    return ['matched', criterion.exclude ? REASONS.excluded : REASONS.matched];
}

// `held`: the criterion's condition holds on the subject; `missing`: the slice has no value there.
export function reportOf(
    criterion: CriterionNode,
    held: boolean,
    missing: boolean,
    stale: ReadonlySet<string>,
): CriterionReport {
    const [result, reason] = decide(criterion, held, missing, stale);
    return {
        sliceKey: criterion.sliceKey,
        operator: criterion.operator,
        exclude: criterion.exclude,
        result,
        reason,
    };
}
