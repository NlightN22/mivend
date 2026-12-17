import { GraphQLError } from 'graphql';

export type PartnerCreditLineCode =
    | 'CREDIT_LINE_DUPLICATE_CONTRACT'
    | 'CREDIT_LINE_CONTRACT_NOT_FOUND'
    | 'CREDIT_LINE_OTHER_PARTNER'
    | 'CREDIT_LINE_CONTRACT_NOT_CREDIT'
    | 'CREDIT_LINE_NO_ERP_ID'
    | 'CREDIT_LINE_CURRENCY_MIXED'
    | 'CREDIT_LINE_TOO_MANY'
    | 'CREDIT_LINE_INVALID_FIGURE'
    | 'CREDIT_REQUEST_ALREADY_OPEN';

export class PartnerCreditLineError extends GraphQLError {
    constructor(code: PartnerCreditLineCode, message: string) {
        super(message, { extensions: { code } });
    }
}

export class PartnerCreditViolationError extends GraphQLError {
    constructor(violations: Array<{ code: string; message: string }>) {
        super(violations.map(v => v.message).join('; '), {
            extensions: { code: violations[0].code, violationCodes: violations.map(v => v.code) },
        });
    }
}
