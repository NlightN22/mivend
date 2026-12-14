// A settlement "st" belongs to an agreement or, when "programUuid" is set, to one participation of a mass program.
export const SETTLEMENT_SOURCE_JOIN = `LEFT JOIN rebate_agreement "a" ON "st"."programUuid" IS NULL AND "a"."uuid" = "st"."agreementUuid"
    LEFT JOIN rebate_program_participation "x" ON "st"."programUuid" IS NOT NULL AND "x"."uuid" = "st"."agreementUuid"
    LEFT JOIN rebate_program "pr" ON "pr"."uuid" = "st"."programUuid"`;

export const SOURCE_KIND = `CASE WHEN "st"."programUuid" IS NULL THEN 'agreement' ELSE 'program' END`;
// The document a person opens: the agreement or the program, never the participation.
export const SOURCE_UUID = `COALESCE("a"."uuid", "st"."programUuid")`;
export const SOURCE_NUMBER = `COALESCE("a"."number", "pr"."number")`;
export const SOURCE_PARTNER_UUID = `COALESCE("a"."partnerUuid", "x"."partnerUuid")`;
export const SOURCE_CURRENCY = `COALESCE("a"."currency", "pr"."currency")`;
