const SIGNATURES: Array<{ mime: string; bytes: number[] }> = [
    { mime: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
    { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
    { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
];

// The type comes from the content, never from what the client declared.
export function detectMime(data: Buffer): string | null {
    const found = SIGNATURES.find(s => s.bytes.every((b, i) => data[i] === b));
    return found?.mime ?? null;
}

const TIFF_SIGNATURES = [
    [0x49, 0x49, 0x2a, 0x00],
    [0x4d, 0x4d, 0x00, 0x2a],
];

// ERP-delivered scans may also be TIFF; portal uploads stay limited to detectMime.
export function detectErpFileMime(data: Buffer): string | null {
    if (TIFF_SIGNATURES.some(t => t.every((b, i) => data[i] === b))) return 'image/tiff';
    return detectMime(data);
}
