import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import { scopeKey } from './partner-commitment.types';

type Compared = Pick<
    PartnerCommitment,
    | 'number'
    | 'status'
    | 'kind'
    | 'currency'
    | 'scope'
    | 'brandManufacturerId'
    | 'productCategoryId'
    | 'validFrom'
    | 'validTo'
>;

// Two commitments in effect for the same thing are shown, never merged.
export function overlapsOf(row: Compared, all: readonly Compared[]): string[] {
    if (row.status !== 'effective') return [];
    return all
        .filter(
            other =>
                other.number !== row.number &&
                other.status === 'effective' &&
                other.kind === row.kind &&
                other.currency === row.currency &&
                scopeKey(other) === scopeKey(row) &&
                other.validFrom <= row.validTo &&
                other.validTo >= row.validFrom,
        )
        .map(other => other.number);
}
