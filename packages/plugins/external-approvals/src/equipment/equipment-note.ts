import type { EquipmentBlock } from '@mivend/plugin-counterparty';

const MAX_BLOCKS = 10;
const MAX_NOTE = 1500;

const money = (minor: string | null, currency: string | null): string =>
    minor === null ? '-' : `${(Number(minor) / 100).toFixed(2)} ${currency ?? ''}`.trim();

function line(b: EquipmentBlock): string {
    const figures =
        b.state === 'OK'
            ? {
                  ru: `списано ${money(b.writtenOffMinor, b.currency)}, остаток ${money(b.remainingMinor, b.currency)}`,
                  en: `written off ${money(b.writtenOffMinor, b.currency)}, remaining ${money(b.remainingMinor, b.currency)}`,
              }
            : { ru: 'оборот по бренду недоступен', en: 'brand turnover unavailable' };
    const gap = b.shortfallMinor
        ? {
              ru: `, недобор ${money(b.shortfallMinor, b.currency)}`,
              en: `, shortfall ${money(b.shortfallMinor, b.currency)}`,
          }
        : { ru: '', en: '' };
    const value = money(b.valueMinor, b.currency);
    const end = b.validTo ?? '-';
    return (
        `ОБОРУДОВАНИЕ, отдельно от товарных лимитов (договор ${b.contractNumber}): стоимость ${value}, ${figures.ru}, срок до ${end}${gap.ru}` +
        ` / EQUIPMENT, apart from the goods limits (contract ${b.contractNumber}): value ${value}, ${figures.en}, term end ${end}${gap.en}`
    );
}

// The pinned contract has no equipment field, so the approver reads the block in the justification text.
export function equipmentNote(blocks: readonly EquipmentBlock[]): string {
    return blocks.slice(0, MAX_BLOCKS).map(line).join('\n').slice(0, MAX_NOTE);
}

export function justificationWithEquipment(note: string, justification: string): string {
    const head = note ? `${note}\n\n` : '';
    return `${head}${justification.trim().slice(0, 4000 - head.length)}`;
}
