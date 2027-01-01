import { createCanvas, ImageData, loadImage, type Canvas } from '@napi-rs/canvas';

import { parseScanCode, type ScanCode } from './scan-code';
import type { ScanRead } from './scan-match';

export const MAX_SCAN_PAGES = 30;
export const RENDER_DPI = 150;
// Per rendered page: A4 at 150 dpi is 1.5 MP, a phone photo is shrunk to this before reading.
export const MAX_PAGE_PIXELS = 6_000_000;
export const MAX_IMAGE_SOURCE_PIXELS = 40_000_000;
export const READ_BUDGET_MS = 60_000;

export type UnreadableReason = 'bad-file' | 'too-many-pages' | 'too-large-page' | 'timeout';

export class ScanUnreadableError extends Error {
    constructor(public readonly reason: UnreadableReason) {
        super(`Scan is unreadable: ${reason}`);
    }
}

interface PdfPage {
    getViewport(o: { scale: number }): { width: number; height: number };
    render(o: { canvasContext: unknown; viewport: unknown; canvas: unknown }): {
        promise: Promise<void>;
    };
}
interface PdfDocument {
    numPages: number;
    getPage(n: number): Promise<PdfPage>;
}
interface PdfTask {
    promise: Promise<PdfDocument>;
    destroy(): Promise<void>;
}
interface PdfJs {
    getDocument(o: Record<string, unknown>): PdfTask;
}
interface OpenPdf {
    doc: PdfDocument;
    close(): Promise<void>;
}

// pdfjs and zxing are ESM packages; the server is CommonJS and loads them through Node's require of ESM.
async function pdfjs(): Promise<PdfJs> {
    return (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJs;
}

async function openPdf(data: Buffer): Promise<OpenPdf> {
    const lib = await pdfjs();
    const task = lib.getDocument({
        data: new Uint8Array(data),
        isEvalSupported: false,
        useSystemFonts: false,
        disableFontFace: true,
        useWorkerFetch: false,
        isOffscreenCanvasSupported: false,
        stopAtErrors: false,
    });
    try {
        return { doc: await task.promise, close: () => task.destroy() };
    } catch {
        await task.destroy().catch(() => undefined);
        throw new ScanUnreadableError('bad-file');
    }
}

export async function countPdfPages(data: Buffer): Promise<number> {
    const { doc, close } = await openPdf(data);
    try {
        return doc.numPages;
    } finally {
        await close();
    }
}

async function decode(canvas: Canvas): Promise<ScanCode[]> {
    const { readBarcodes } = await import('zxing-wasm/reader');
    const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const found = await readBarcodes(new ImageData(img.data, canvas.width, canvas.height), {
        formats: ['QRCode'],
        tryHarder: true,
        maxNumberOfSymbols: 4,
    });
    return found.map(f => parseScanCode(f.text)).filter((c): c is ScanCode => c !== null);
}

// A hung render or decode cannot be cancelled, but the job stops waiting for it at the budget.
function within<T>(work: Promise<T>, deadline: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new ScanUnreadableError('timeout')),
            Math.max(0, deadline - Date.now()),
        );
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function readPage(doc: PdfDocument, n: number): Promise<ScanCode[]> {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: RENDER_DPI / 72 });
    const width = Math.ceil(viewport.width);
    const height = Math.ceil(viewport.height);
    if (width * height > MAX_PAGE_PIXELS) throw new ScanUnreadableError('too-large-page');
    const canvas = createCanvas(width, height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport, canvas }).promise;
    return decode(canvas);
}

async function readPdf(data: Buffer, deadline: number): Promise<ScanRead> {
    const { doc, close } = await within(openPdf(data), deadline);
    try {
        if (doc.numPages > MAX_SCAN_PAGES) throw new ScanUnreadableError('too-many-pages');
        const pageCodes: ScanCode[][] = [];
        for (let n = 1; n <= doc.numPages; n++) {
            if (Date.now() > deadline) throw new ScanUnreadableError('timeout');
            pageCodes.push(await within(readPage(doc, n), deadline));
        }
        return { pages: doc.numPages, pageCodes };
    } finally {
        await close();
    }
}

async function readImage(data: Buffer): Promise<ScanRead> {
    let image;
    try {
        image = await loadImage(data);
    } catch {
        throw new ScanUnreadableError('bad-file');
    }
    if (image.width * image.height > MAX_IMAGE_SOURCE_PIXELS) {
        throw new ScanUnreadableError('too-large-page');
    }
    const shrink = Math.min(1, Math.sqrt(MAX_PAGE_PIXELS / (image.width * image.height)));
    const canvas = createCanvas(
        Math.max(1, Math.round(image.width * shrink)),
        Math.max(1, Math.round(image.height * shrink)),
    );
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return { pages: 1, pageCodes: [await decode(canvas)] };
}

export async function readScan(
    data: Buffer,
    mimeType: string,
    budgetMs = READ_BUDGET_MS,
): Promise<ScanRead> {
    const deadline = Date.now() + budgetMs;
    return mimeType === 'application/pdf'
        ? readPdf(data, deadline)
        : within(readImage(data), deadline);
}
