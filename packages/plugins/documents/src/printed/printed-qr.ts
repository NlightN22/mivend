import { createHash } from 'node:crypto';

import { renderQrSvg } from '../qr-payment/qr-svg';

export const QR_VERSION = 'mv1';
const HASH_PREFIX_LENGTH = 8;

// The strip kept free at the foot of every page for the footer with the QR (17 mm).
export const QR_RESERVE_MM = 24;

export const sha256Hex = (data: string | Buffer): string =>
    createHash('sha256').update(data).digest('hex');

// Text only: the document uuid and number, and the first characters of the printed body hash; no link, no personal data.
export function qrPayload(uuid: string, number: string, bodySha256: string): string {
    return `${QR_VERSION}:${uuid}:${number}:${bodySha256.slice(0, HASH_PREFIX_LENGTH)}`;
}

// The footer template of the browser repeats on every page, in the bottom margin that QR_RESERVE_MM keeps free.
export function qrFooterTemplate(payload: string): string {
    const svg = Buffer.from(renderQrSvg(payload)).toString('base64');
    return (
        '<div style="width:100%;margin:0;padding:0 4mm 4mm 0;font-size:1px;text-align:right">' +
        `<img alt="" style="width:17mm;height:17mm" src="data:image/svg+xml;base64,${svg}"></div>`
    );
}
