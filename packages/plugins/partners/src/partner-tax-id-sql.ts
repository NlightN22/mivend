// SQL twin of taxIdDefect in partner-population.ts; a test keeps the two in step.
export const TAX_ID_DIGITS_SQL = `regexp_replace(coalesce("c"."inn", ''), '\\D', '', 'g')`;
export const VALID_TAX_ID_SQL = `length(${TAX_ID_DIGITS_SQL}) IN (10, 12) AND ${TAX_ID_DIGITS_SQL} !~ '^(\\d)\\1*$'`;
