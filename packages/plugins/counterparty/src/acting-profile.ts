export const ACTING_PROFILE_ROLE = 'acting_profile';

// A technical customer carries staff orders for a counterparty without a login; it is never portal access.
export const notActingProfileSql = (alias: string): string =>
    `${alias}."customFieldsPortalrole" IS DISTINCT FROM '${ACTING_PROFILE_ROLE}'`;
