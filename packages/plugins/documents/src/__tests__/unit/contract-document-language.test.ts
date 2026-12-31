import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

const values = vi.hoisted(() =>
    vi.fn((..._args: unknown[]): Record<string, string> => ({ marker: 'values' })),
);
vi.mock('../../contract-forms/contract-form-values', () => ({
    contractFormValues: values,
    changeRows: () => [],
}));
vi.mock('../../contract-forms/contract-form-source', () => ({
    loadCounterparty: async () => ({}),
    loadOrganization: async () => ({}),
    loadPriceTypeName: async () => null,
    withScopeNames: async (_c: unknown, _x: unknown, rows: unknown) => rows,
}));
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    administratorName: async () => 'Staff A',
}));

import { ContractDocumentService } from '../../contract-forms/contract-document.service';
import { CONTRACT_FRAMEWORK_KIND } from '../../contract-forms/contract-form-kinds';
import type { TemplateLanguage } from '../../templates/template-language';

const ctx = { activeUserId: 7, userHasPermissions: () => true } as unknown as RequestContext;

function build(resolved: TemplateLanguage): {
    service: ContractDocumentService;
    renderer: { printLanguage: ReturnType<typeof vi.fn>; renderPdf: ReturnType<typeof vi.fn> };
} {
    const renderer = {
        printLanguage: vi.fn(async () => resolved),
        renderPdf: vi.fn(async () => Buffer.from('pdf')),
    };
    const repo = { create: (x: unknown) => x, save: async (x: unknown) => x };
    const service = new ContractDocumentService(
        { getRepository: () => repo } as never,
        { findVisible: async () => ({ id: 5, number: '1' }) } as never,
        {} as never,
        renderer as never,
        { next: async () => '1000000001' } as never,
        { put: vi.fn(async () => undefined), delete: vi.fn() } as never,
    );
    return { service, renderer };
}

describe('ContractDocumentService.print language', () => {
    beforeEach(() => values.mockClear());

    it('builds the values and renders for the language of the body that will print', async () => {
        const { service, renderer } = build('en');
        await service.print(ctx, '5', CONTRACT_FRAMEWORK_KIND, null, 'en');
        expect(renderer.printLanguage).toHaveBeenCalledWith(ctx, CONTRACT_FRAMEWORK_KIND, 'en');
        expect(values.mock.calls[0][2]).toBe('en');
        expect(renderer.renderPdf).toHaveBeenCalledWith(
            ctx,
            CONTRACT_FRAMEWORK_KIND,
            { marker: 'values' },
            'en',
        );
    });

    it('uses the Russian format and body when the English body is not approved', async () => {
        const { service, renderer } = build('ru');
        await service.print(ctx, '5', CONTRACT_FRAMEWORK_KIND, null, 'en');
        expect(values.mock.calls[0][2]).toBe('ru');
        expect(renderer.renderPdf.mock.calls[0][3]).toBe('ru');
    });
});
