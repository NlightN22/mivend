import { UserInputError } from '@vendure/core';

export const CHANNEL_NAME_MAX = 100;

export function assertChannelName(input: string): string {
    const name = input.trim().replace(/\s+/g, ' ');
    if (!name) throw new UserInputError('A sales channel needs a name');
    if (name.length > CHANNEL_NAME_MAX) {
        throw new UserInputError(`The name is at most ${CHANNEL_NAME_MAX} characters`);
    }
    return name;
}

export const likeTerm = (term: string): string => `%${term.replace(/[\\%_]/g, '\\$&')}%`;
