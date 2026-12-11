import { LogLevel } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import {
    CONTRACT_FILE_ERRORS,
    ContractFileRefusalError,
    type ContractFileRefusal,
} from '../../contract-file/contract-file-errors';
import { MAX_CONTRACT_FILE_BYTES } from '../../contract-file/contract-file.constants';

describe('ContractFileRefusalError', () => {
    const reasons = Object.keys(CONTRACT_FILE_ERRORS) as ContractFileRefusal[];

    it.each(reasons)('%s carries its stable code and an English message', reason => {
        const error = new ContractFileRefusalError(reason);
        expect(error.extensions.code).toBe(CONTRACT_FILE_ERRORS[reason][0]);
        expect(error.message).toBe(CONTRACT_FILE_ERRORS[reason][1]);
    });

    it('is logged at warn level, not as a server error', () => {
        expect(new ContractFileRefusalError('empty').logLevel).toBe(LogLevel.Warn);
    });

    it('has a unique code per refusal', () => {
        const codes = reasons.map(r => CONTRACT_FILE_ERRORS[r][0]);
        expect(new Set(codes).size).toBe(codes.length);
    });

    it('appends the detail to the message only', () => {
        const error = new ContractFileRefusalError('unknownKind', 'x');
        expect(error.message).toBe('Unknown contract file kind: x');
        expect(error.extensions.code).toBe('CONTRACT_FILE_UNKNOWN_KIND');
    });

    it('carries the size limit constant in the too-large refusal only', () => {
        expect(new ContractFileRefusalError('tooLarge').extensions.maxBytes).toBe(
            MAX_CONTRACT_FILE_BYTES,
        );
        expect(new ContractFileRefusalError('empty').extensions.maxBytes).toBeUndefined();
    });
});
