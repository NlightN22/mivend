export interface ScanCode {
    uuid: string;
    number: string;
    hash8: string;
}

const HEX = '[0-9a-fA-F]';
const CODE = new RegExp(
    `^mv1:(${HEX}{8}-${HEX}{4}-${HEX}{4}-${HEX}{4}-${HEX}{12}):(\\d+):(${HEX}{8})$`,
);

// The payload printed by DocumentTemplatePdfService: mv1:<uuid>:<number>:<hash8>; anything else is not ours.
export function parseScanCode(text: string): ScanCode | null {
    const m = CODE.exec(text.trim());
    return m ? { uuid: m[1].toLowerCase(), number: m[2], hash8: m[3].toLowerCase() } : null;
}
