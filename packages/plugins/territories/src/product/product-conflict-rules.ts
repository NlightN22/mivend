import { UserInputError } from '@vendure/core';

import type { ProductConflictDto } from './product-rule-types';

const SHOWN = 3;

const holder = (c: ProductConflictDto): string =>
    c.partnerNumber
        ? `partner ${c.partnerNumber} "${c.partnerName}" (counterparty ${c.counterpartyErpId})`
        : `counterparty ${c.counterpartyErpId}`;

const period = (c: ProductConflictDto): string => `${c.from} - ${c.to ?? 'open end'}`;

export function conflictMessage(conflicts: readonly ProductConflictDto[], total: number): string {
    const lines = conflicts
        .slice(0, SHOWN)
        .map(
            c =>
                `${holder(c)}: ${c.products} product(s) already in territory "${c.otherTerritoryName}" (${period(c)})`,
        );
    const more = total > SHOWN ? `; and ${total - SHOWN} more` : '';
    return `Product overlap: ${lines.join('; ')}${more}`;
}

export function assertNoConflicts(conflicts: readonly ProductConflictDto[], total: number): void {
    if (total > 0) throw new UserInputError(conflictMessage(conflicts, total));
}

export const EXCLUSION_VIOLATION = '23P01';

export function isExclusionViolation(error: unknown): boolean {
    const candidate = error as { code?: string; driverError?: { code?: string } } | null;
    return (
        candidate?.code === EXCLUSION_VIOLATION ||
        candidate?.driverError?.code === EXCLUSION_VIOLATION
    );
}

export const overlapBackstopError = (): UserInputError =>
    new UserInputError(
        'Product overlap: a counterparty cannot hold one product in two product territories on the same day',
    );
