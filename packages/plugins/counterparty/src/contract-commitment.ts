import { UserInputError } from '@vendure/core';

import { assertValidDate } from './contract-edit-validation';

export const COMMITMENT_KINDS = ['volume', 'amount', 'weight'] as const;
export const COMMITMENT_SCOPES = ['contract', 'brand', 'category'] as const;
export const COMMITMENT_MODES = ['target', 'enforced'] as const;
export type CommitmentKind = (typeof COMMITMENT_KINDS)[number];
export type CommitmentScope = (typeof COMMITMENT_SCOPES)[number];
export type CommitmentMode = (typeof COMMITMENT_MODES)[number];

export const MAX_COMMITMENTS_PER_CONTRACT = 40;
const FRACTION_DIGITS: Record<CommitmentKind, number> = { volume: 3, amount: 2, weight: 3 };
const DECIMAL = /^\d{1,15}(\.\d+)?$/;

export interface CommitmentShape {
    kind: string;
    scope: string;
    brandManufacturerId?: string | null;
    productCategoryId?: string | null;
    target: string;
    mode: string;
    validFrom?: string | null;
    validTo?: string | null;
}

export interface TermBounds {
    validFrom: string | null;
    validTo: string | null;
}

const oneOf = <T extends string>(list: readonly T[], value: string, label: string): T => {
    if (!list.includes(value as T))
        throw new UserInputError(`Unknown commitment ${label}: ${value}`);
    return value as T;
};

export function assertValidCommitment(shape: CommitmentShape, term: TermBounds): void {
    const kind = oneOf(COMMITMENT_KINDS, shape.kind, 'kind');
    const scope = oneOf(COMMITMENT_SCOPES, shape.scope, 'scope');
    oneOf(COMMITMENT_MODES, shape.mode, 'mode');
    assertTarget(shape.target, kind);
    const brand = shape.brandManufacturerId || null;
    const category = shape.productCategoryId || null;
    if (
        (scope === 'brand') !== (brand !== null) ||
        (scope === 'category') !== (category !== null)
    ) {
        throw new UserInputError('The brand or category must match the commitment scope');
    }
    assertPeriod(shape.validFrom ?? null, shape.validTo ?? null, term);
}

function assertTarget(target: string, kind: CommitmentKind): void {
    if (!DECIMAL.test(target) || Number(target) <= 0) {
        throw new UserInputError('The commitment target must be a positive number');
    }
    // A stored numeric reads back with trailing zeros ('100.000' for an amount).
    if ((target.split('.')[1] ?? '').replace(/0+$/, '').length > FRACTION_DIGITS[kind]) {
        throw new UserInputError(
            `The target takes at most ${FRACTION_DIGITS[kind]} fraction digits`,
        );
    }
}

function assertPeriod(from: string | null, to: string | null, term: TermBounds): void {
    if (from === null && to === null) return;
    if (from === null || to === null) {
        throw new UserInputError('Give both ends of the commitment period or none');
    }
    assertValidDate(from);
    assertValidDate(to);
    if (from > to) throw new UserInputError('The commitment period starts after it ends');
    if (!term.validFrom || !term.validTo) {
        throw new UserInputError(
            'The contract has no term, so the commitment period cannot be set',
        );
    }
    if (from < term.validFrom || to > term.validTo) {
        throw new UserInputError('The commitment period must lie inside the contract term');
    }
}

// The explicit period, else the contract term; null when neither exists.
export function effectivePeriod(
    commitment: Pick<CommitmentShape, 'validFrom' | 'validTo'>,
    term: TermBounds,
): { from: string; to: string } | null {
    const from = commitment.validFrom ?? term.validFrom;
    const to = commitment.validTo ?? term.validTo;
    return from && to ? { from, to } : null;
}

const SCALE = 3;
const toScaled = (value: string): bigint => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(SCALE, '0').slice(0, SCALE));
};
const fromScaled = (value: bigint): string => {
    const negative = value < 0n;
    const digits = (negative ? -value : value).toString().padStart(SCALE + 1, '0');
    return `${negative ? '-' : ''}${digits.slice(0, -SCALE)}.${digits.slice(-SCALE)}`;
};

export const sumDecimals = (values: readonly string[]): string =>
    fromScaled(values.reduce((sum, value) => sum + toScaled(value), 0n));

export interface CommitmentFigure {
    consumed: string;
    remaining: string;
    percent: string;
}

// Remaining and percent never go below zero (net of returns can be negative); percent has one fraction digit (rounded half up) and may exceed 100.
export function commitmentFigure(target: string, consumed: string): CommitmentFigure {
    const goal = toScaled(target);
    const done = toScaled(consumed);
    const left = goal - done;
    const rounded = (done * 2000n + goal) / (goal * 2n);
    const tenths = rounded < 0n ? 0n : rounded;
    return {
        consumed: fromScaled(done),
        remaining: fromScaled(left < 0n ? 0n : left),
        percent: `${tenths / 10n}.${tenths % 10n}`,
    };
}
