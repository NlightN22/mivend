import { NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentPdfController } from '../../document-pdf.controller';
import { DocumentFieldResolver } from '../../documents.resolver';
import type { Document } from '../../entities/document.entity';

const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ctx = {} as RequestContext;
const doc = { id: 7, uuid: UUID, number: '100-01-1' } as unknown as Document;
const access = { findDownloadable: vi.fn() };
const storage = { read: vi.fn() };
const generator = { generateNow: vi.fn(), generateForm: vi.fn() };
const printForms = { isAvailable: vi.fn() };
const controller = new DocumentPdfController(
    access as never,
    storage as never,
    generator as never,
    printForms as never,
);

function response(): Response & { set: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> } {
    return { set: vi.fn(), send: vi.fn() } as never;
}

beforeEach(() => {
    vi.resetAllMocks();
});

describe('DocumentPdfController', () => {
    it('sends a visible PDF inline by default, with pdf content type and a name from the number', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        storage.read.mockResolvedValue(Buffer.from('%PDF'));
        const res = response();
        await controller.download(ctx, UUID, undefined, undefined, res);
        expect(res.set).toHaveBeenCalledWith(
            expect.objectContaining({
                'Content-Type': 'application/pdf',
                'Content-Disposition': 'inline; filename="100-01-1.pdf"',
                'Cache-Control': 'private, no-store',
            }),
        );
        expect(res.send).toHaveBeenCalledWith(Buffer.from('%PDF'));
        expect(generator.generateNow).not.toHaveBeenCalled();
    });

    it('forces a file download only for download=1', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        storage.read.mockResolvedValue(Buffer.from('%PDF'));
        const forced = response();
        await controller.download(ctx, UUID, '1', undefined, forced);
        expect(forced.set).toHaveBeenCalledWith(
            expect.objectContaining({
                'Content-Disposition': 'attachment; filename="100-01-1.pdf"',
            }),
        );
        const other = response();
        await controller.download(ctx, UUID, 'true', undefined, other);
        expect(other.set).toHaveBeenCalledWith(
            expect.objectContaining({ 'Content-Disposition': 'inline; filename="100-01-1.pdf"' }),
        );
    });

    it('answers 404 without touching storage when the document is hidden or missing', async () => {
        access.findDownloadable.mockResolvedValue(null);
        await expect(
            controller.download(ctx, UUID, undefined, undefined, response()),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(storage.read).not.toHaveBeenCalled();
    });

    it('renders a file that predates private storage on first download', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        storage.read.mockResolvedValueOnce(null).mockResolvedValueOnce(Buffer.from('%PDF'));
        const res = response();
        await controller.download(ctx, UUID, undefined, undefined, res);
        expect(generator.generateNow).toHaveBeenCalledWith(7);
        expect(res.send).toHaveBeenCalled();
    });

    it('answers 404, not 500, when the lazy render throws', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        storage.read.mockResolvedValue(null);
        generator.generateNow.mockRejectedValue(new Error('browser down'));
        await expect(
            controller.download(ctx, UUID, undefined, undefined, response()),
        ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 404 when the render fails to produce a file', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        storage.read.mockResolvedValue(null);
        await expect(
            controller.download(ctx, UUID, undefined, undefined, response()),
        ).rejects.toBeInstanceOf(NotFoundException);
    });
});

describe('DocumentPdfController print forms', () => {
    it('serves the offer under the same visibility check, from its own object and name', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        printForms.isAvailable.mockResolvedValue(true);
        storage.read.mockResolvedValue(Buffer.from('%PDF-offer'));
        const res = response();
        await controller.download(ctx, UUID, undefined, 'offer', res);
        expect(access.findDownloadable).toHaveBeenCalledWith(ctx, UUID);
        expect(storage.read).toHaveBeenCalledWith(UUID, 'offer');
        expect(res.set).toHaveBeenCalledWith(
            expect.objectContaining({
                'Content-Disposition': 'inline; filename="100-01-1.offer.pdf"',
            }),
        );
    });

    it('answers 404 for an offer the proforma invoice status refuses, without rendering', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        printForms.isAvailable.mockResolvedValue(false);
        await expect(
            controller.download(ctx, UUID, undefined, 'offer', response()),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(storage.read).not.toHaveBeenCalled();
        expect(generator.generateForm).not.toHaveBeenCalled();
    });

    it('answers 404 for an unknown form code', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        await expect(
            controller.download(ctx, UUID, undefined, 'letter', response()),
        ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 404 for a hidden document whatever the form', async () => {
        access.findDownloadable.mockResolvedValue(null);
        await expect(
            controller.download(ctx, UUID, undefined, 'offer', response()),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(printForms.isAvailable).not.toHaveBeenCalled();
    });

    it('renders only the offer on first request of a file stored before the form existed', async () => {
        access.findDownloadable.mockResolvedValue(doc);
        printForms.isAvailable.mockResolvedValue(true);
        storage.read.mockResolvedValueOnce(null).mockResolvedValueOnce(Buffer.from('%PDF'));
        await controller.download(ctx, UUID, undefined, 'offer', response());
        expect(generator.generateForm).toHaveBeenCalledWith(7, 'offer');
        expect(generator.generateNow).not.toHaveBeenCalled();
    });
});

describe('Document.pdfUrl', () => {
    const resolver = new DocumentFieldResolver();
    const field = (over: Partial<Document>): string | null =>
        resolver.pdfUrl({ uuid: UUID, source: 'generated', status: 'ready', ...over } as Document);

    it('points a ready generated document at the authorized endpoint by uuid', () => {
        expect(field({})).toBe(`/document-pdf/${UUID}`);
    });

    it('is null before the PDF is ready', () => {
        expect(field({ status: 'generating' })).toBeNull();
    });
});
