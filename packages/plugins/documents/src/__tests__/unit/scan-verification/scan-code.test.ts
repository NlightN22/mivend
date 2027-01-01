import { describe, expect, it } from 'vitest';

import { parseScanCode } from '../../../scan-verification/scan-code';
import { CODE_TEXT, DOC_UUID } from '../../fixtures/scan-fixtures';

describe('parseScanCode', () => {
    it('reads the printed payload', () => {
        expect(parseScanCode(CODE_TEXT)).toEqual({
            uuid: DOC_UUID,
            number: '0700000042',
            hash8: 'a1b2c3d4',
        });
    });

    it('lower-cases the uuid and the hash and trims the text', () => {
        const code = parseScanCode(` MV1:${DOC_UUID.toUpperCase()}:7:A1B2C3D4\n`);
        expect(code).toBeNull();
        expect(parseScanCode(` mv1:${DOC_UUID.toUpperCase()}:7:A1B2C3D4\n`)).toEqual({
            uuid: DOC_UUID,
            number: '7',
            hash8: 'a1b2c3d4',
        });
    });

    it.each([
        ['another scheme', `mv2:${DOC_UUID}:7:a1b2c3d4`],
        ['a link', `https://example.test/${DOC_UUID}`],
        ['a bad uuid', 'mv1:not-a-uuid:7:a1b2c3d4'],
        ['a short hash', `mv1:${DOC_UUID}:7:a1b2`],
        ['a non-numeric number', `mv1:${DOC_UUID}:7a:a1b2c3d4`],
        ['extra fields', `${CODE_TEXT}:x`],
        ['empty', ''],
    ])('refuses %s', (_name, text) => {
        expect(parseScanCode(text)).toBeNull();
    });
});
