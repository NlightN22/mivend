import { GraphQLError } from 'graphql';

export const RANGE_CHANGES_NOT_ACKNOWLEDGED = 'RANGE_CHANGES_NOT_ACKNOWLEDGED';

// A plan of a territory cannot go up while a product range took customers' products away from it and nobody said so.
export class RangeChangesNotAcknowledgedError extends GraphQLError {
    constructor(readonly missing: readonly string[]) {
        super('Acknowledge the product range changes of the territory before submitting', {
            extensions: { code: RANGE_CHANGES_NOT_ACKNOWLEDGED, changeUuids: [...missing] },
        });
    }
}

export const RANGE_CHANGE_NOT_PENDING = 'RANGE_CHANGE_NOT_PENDING';
export const MAX_DISMISSAL_COMMENT = 2000;

// The change or transfer is covered by a revision, was never pending, or no longer reaches the plan.
export class RangeChangeNotPendingError extends GraphQLError {
    constructor(changeUuid: string) {
        super('The change is no longer pending for this plan', {
            extensions: { code: RANGE_CHANGE_NOT_PENDING, changeUuid },
        });
    }
}

export function dismissalComment(raw: string): string | null {
    const text = raw.trim();
    return text.length > 0 && text.length <= MAX_DISMISSAL_COMMENT ? text : null;
}

// The pending changes the submit input does not name; the extra uuids of the input are ignored.
export function unacknowledged(
    pending: readonly { uuid: string }[],
    acknowledged: readonly string[],
): string[] {
    const named = new Set(acknowledged);
    return pending.filter(change => !named.has(change.uuid)).map(change => change.uuid);
}

// What a revision stores: what it acknowledged before plus what the submit named, limited to changes still pending.
export function storedAcknowledgements(
    previous: readonly string[],
    pending: readonly { uuid: string }[],
    acknowledged: readonly string[],
): string[] {
    const keep = new Set(pending.map(change => change.uuid));
    return [...new Set([...previous, ...acknowledged.filter(uuid => keep.has(uuid))])];
}
