import { ValueTransformer } from 'typeorm';

// Amounts are minor units, far below 2^53, so a bigint column reads back as a JS number.
export const bigintNumber: ValueTransformer = {
    to: (value: number | null | undefined) => value,
    from: (value: string | null) => (value === null ? null : Number(value)),
};
