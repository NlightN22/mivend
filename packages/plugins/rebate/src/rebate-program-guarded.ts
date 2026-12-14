import { UserInputError } from '@vendure/core';

import { RebateProgramError } from './rebate-program-error';

export async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (error instanceof RebateProgramError) {
            throw new UserInputError(
                `rebate.${error.code}${error.issues.length ? `:${error.issues.join(',')}` : ''}`,
            );
        }
        throw error;
    }
}
