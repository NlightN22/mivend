import { describe, expect, it } from 'vitest';

import { qrFooterTemplate, qrPayload, sha256Hex } from '../../printed/printed-qr';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('qrPayload', () => {
    it('is text only: version, uuid, number and the first eight characters of the body hash', () => {
        const hash = sha256Hex('<p>body</p>');
        expect(qrPayload(UUID, '1000000001', hash)).toBe(
            `mv1:${UUID}:1000000001:${hash.slice(0, 8)}`,
        );
        expect(qrPayload(UUID, '1000000001', hash)).not.toMatch(/https?:|\s/);
    });

    it('changes with the body, so a reprint after a template change carries another hash', () => {
        expect(qrPayload(UUID, '1', sha256Hex('a'))).not.toBe(qrPayload(UUID, '1', sha256Hex('b')));
    });
});

describe('qrFooterTemplate', () => {
    const payload = qrPayload(UUID, '1000000001', sha256Hex('x'));

    it('is one image of the QR, inline, so the browser repeats it on every page', () => {
        const footer = qrFooterTemplate(payload);
        expect(footer.match(/<img /g)).toHaveLength(1);
        expect(footer).toContain('data:image/svg+xml;base64,');
        expect(footer).not.toMatch(/https?:\/\//);
    });

    it('encodes exactly the payload', () => {
        expect(qrFooterTemplate(payload)).not.toBe(
            qrFooterTemplate(qrPayload(UUID, '1000000002', sha256Hex('x'))),
        );
        expect(qrFooterTemplate(payload)).toBe(qrFooterTemplate(payload));
    });
});
