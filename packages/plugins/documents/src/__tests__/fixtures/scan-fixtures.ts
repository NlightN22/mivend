import { createCanvas } from '@napi-rs/canvas';
import QRCode from 'qrcode';

export const DOC_UUID = '3f9c2d7e-1b4a-4c8e-9a61-0d2f5b7c8e11';
export const CODE_TEXT = `mv1:${DOC_UUID}:0700000042:a1b2c3d4`;

// A page raster of the code, as a gray image of `side` pixels (quiet zone included).
export function codeRaster(text: string, scale = 6): { side: number; gray: Buffer } {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const quiet = 4;
    const side = (qr.modules.size + quiet * 2) * scale;
    const gray = Buffer.alloc(side * side, 255);
    for (let y = 0; y < qr.modules.size; y++)
        for (let x = 0; x < qr.modules.size; x++)
            if (qr.modules.get(x, y))
                for (let dy = 0; dy < scale; dy++)
                    for (let dx = 0; dx < scale; dx++)
                        gray[((y + quiet) * scale + dy) * side + (x + quiet) * scale + dx] = 0;
    return { side, gray };
}

// A hand-built PDF of A4 pages, each with an optional 17 mm gray code in the bottom-left corner (no browser needed).
export function scanPdf(pageCodes: Array<string | null>): Buffer {
    const objs: Array<string | Buffer> = [];
    const add = (o: string | Buffer): number => objs.push(o);
    add('<< /Type /Catalog /Pages 2 0 R >>');
    const kids = pageCodes.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
    add(`<< /Type /Pages /Kids [${kids}] /Count ${pageCodes.length} >>`);
    pageCodes.forEach((text, i) => {
        const p = 3 + i * 3;
        add(
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${p + 1} 0 R` +
                (text ? ` /Resources << /XObject << /Im ${p + 2} 0 R >> >>` : '') +
                ' >>',
        );
        const draw = text ? 'q 48 0 0 48 40 30 cm /Im Do Q' : '';
        add(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
        if (text) {
            const { side, gray } = codeRaster(text);
            add(
                Buffer.concat([
                    Buffer.from(
                        `<< /Type /XObject /Subtype /Image /Width ${side} /Height ${side} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${gray.length} >>\nstream\n`,
                    ),
                    gray,
                    Buffer.from('\nendstream'),
                ]),
            );
        } else add('<< >>');
    });
    const parts: Buffer[] = [Buffer.from('%PDF-1.4\n')];
    const offsets: number[] = [];
    let length = parts[0].length;
    objs.forEach((o, i) => {
        offsets.push(length);
        const b = Buffer.concat([
            Buffer.from(`${i + 1} 0 obj\n`),
            Buffer.isBuffer(o) ? o : Buffer.from(o),
            Buffer.from('\nendobj\n'),
        ]);
        parts.push(b);
        length += b.length;
    });
    const xref =
        `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
        offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
        `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`;
    parts.push(Buffer.from(xref));
    return Buffer.concat(parts);
}

// A phone-like photo: the page with the code, as PNG, slightly rotated on a gray table.
export async function scanPng(text: string | null, degrees = 0): Promise<Buffer> {
    const W = 1240;
    const H = 1754;
    const page = createCanvas(W, H);
    const g = page.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    if (text) {
        const { side, gray } = codeRaster(text, 4);
        const img = createCanvas(side, side);
        const data = img.getContext('2d').createImageData(side, side);
        for (let i = 0; i < gray.length; i++) {
            data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = gray[i];
            data.data[i * 4 + 3] = 255;
        }
        img.getContext('2d').putImageData(data, 0, 0);
        g.drawImage(img, 90, H - 260, 200, 200);
    }
    if (!degrees) return page.toBuffer('image/png');
    const out = createCanvas(W, H);
    const o = out.getContext('2d');
    o.fillStyle = '#bbb';
    o.fillRect(0, 0, W, H);
    o.translate(W / 2, H / 2);
    o.rotate((degrees * Math.PI) / 180);
    o.scale(0.85, 0.85);
    o.drawImage(page, -W / 2, -H / 2);
    return out.toBuffer('image/png');
}
