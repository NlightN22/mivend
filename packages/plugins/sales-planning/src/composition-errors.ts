import { GraphQLError } from 'graphql';

export const COMPOSITION_CHANGED = 'COMPOSITION_CHANGED';
export const COMPOSITION_LOCKED = 'COMPOSITION_LOCKED';
export const CUSTOMER_OUTSIDE_COMPOSITION = 'CUSTOMER_OUTSIDE_COMPOSITION';

const refusal = (code: string, message: string): GraphQLError =>
    new GraphQLError(message, { extensions: { code } });

export const compositionChanged = (): GraphQLError =>
    refusal(
        COMPOSITION_CHANGED,
        'The territory composition changed since the draft was composed: refresh it',
    );

export const compositionLocked = (): GraphQLError =>
    refusal(COMPOSITION_LOCKED, 'Parts were submitted: the composition cannot be refreshed');

export const customerOutsideComposition = (): GraphQLError =>
    refusal(
        CUSTOMER_OUTSIDE_COMPOSITION,
        'A territory plan takes only the customers of its frozen composition',
    );
