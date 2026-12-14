export type { FieldRule } from '@mivend/plugin-rebate';

export const toMinor = (value: number): number => Math.round(value * 100);

// Which published version a document was made from; the document itself keeps its values.
export interface DocumentTemplateRef {
    uuid: string;
    key: string;
    number: string | null;
    version: number;
    name: string | null;
}
