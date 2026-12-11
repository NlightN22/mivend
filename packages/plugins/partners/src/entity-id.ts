import { UserInputError } from '@vendure/core';

export function entityId(value: string | number): number {
    const text = String(value);
    const id = Number(text);
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(id) || id <= 0)
        throw new UserInputError('Invalid id');
    return id;
}
