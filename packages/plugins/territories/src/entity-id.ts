import { UserInputError } from '@vendure/core';

export function entityId(value: string | number): number {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new UserInputError('Invalid id');
    return id;
}
