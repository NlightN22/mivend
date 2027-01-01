import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

const scanned: string[] = [];
vi.mock('../../qr-payment/qr-svg', () => ({
    renderQrSvg: (payload: string): string => {
        scanned.push(payload);
        return '<svg/>';
    },
}));

import {
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
    CONTRACT_FORM_PLACEHOLDERS,
} from '../../contract-forms/contract-form-kinds';
import { defaultBody } from '../../templates/default-bodies';
import { DocumentTemplatePdfService } from '../../templates/document-template-pdf.service';
import { sha256Hex } from '../../printed/printed-qr';

const ctx = {} as RequestContext;
const IDENTITY = { uuid: '22222222-2222-4222-8222-222222222222', number: '1000000042' };

describe.each([CONTRACT_EQUIPMENT_ANNEX_KIND, CONTRACT_EQUIPMENT_SETTLEMENT_KIND] as const)(
    'QR of the issued %s',
    kind => {
        it.each(['ru', 'en'] as const)(
            'carries uuid, number and the body hash8 on every page (%s)',
            async language => {
                const body = defaultBody(kind, language) as string;
                const footers: Array<{ template: string; marginMm: number }> = [];
                const service = new DocumentTemplatePdfService(
                    { approvedBody: async () => ({ html: body, source: 'default' }) } as never,
                    {
                        renderUntrustedPdf: async (
                            _html: string,
                            footer: { template: string; marginMm: number },
                        ) => {
                            footers.push(footer);
                            return Buffer.from('pdf');
                        },
                    } as never,
                );
                const values = Object.fromEntries(
                    CONTRACT_FORM_PLACEHOLDERS[kind].map(p => [p.code, `v-${p.code}`]),
                );
                scanned.length = 0;
                const issued = await service.renderIssued(ctx, kind, values, language, IDENTITY);
                expect(scanned).toEqual([
                    `mv1:${IDENTITY.uuid}:${IDENTITY.number}:${sha256Hex(body).slice(0, 8)}`,
                ]);
                expect(issued.bodySha256).toBe(sha256Hex(body));
                expect(footers[0].template).toContain('data:image/svg+xml;base64,');
                expect(footers[0].marginMm).toBeGreaterThan(0);
            },
        );
    },
);
