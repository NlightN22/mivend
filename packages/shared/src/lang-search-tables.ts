// Data for the language-forgiving key; lang-search-sql.ts builds the SQL twin of the same tables.

export const CYRILLIC_UPPER = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ';
export const CYRILLIC_LOWER = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
export const ASCII_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const ASCII_LOWER = 'abcdefghijklmnopqrstuvwxyz';

// One letter to one Latin letter; soft and hard signs vanish (empty target).
export const CYRILLIC_SINGLE: Readonly<Record<string, string>> = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'g',
    д: 'd',
    е: 'e',
    ё: 'e',
    з: 'z',
    и: 'i',
    й: 'y',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    ы: 'y',
    э: 'e',
    ъ: '',
    ь: '',
};

export const CYRILLIC_MULTI: ReadonlyArray<readonly [string, string]> = [
    ['ж', 'zh'],
    ['х', 'kh'],
    ['ц', 'ts'],
    ['ч', 'ch'],
    ['ш', 'sh'],
    ['щ', 'shch'],
    ['ю', 'yu'],
    ['я', 'ya'],
];

// Applied in this order on the Latin text; uppercase targets are markers kept apart from the single-letter step.
export const LATIN_DIGRAPHS: ReadonlyArray<readonly [string, string]> = [
    ['shch', 'W'],
    ['sch', 'W'],
    ['sh', 'W'],
    ['ch', 'Q'],
    ['kh', 'h'],
    ['ts', 'C'],
    ['ce', 'Ce'],
    ['ci', 'Ci'],
    ['cy', 'Cy'],
    ['yo', 'e'],
    ['yu', 'u'],
    ['iu', 'u'],
    ['ju', 'u'],
    ['ya', 'a'],
    ['ia', 'a'],
    ['ja', 'a'],
    ['ye', 'e'],
    ['zh', 'j'],
];

export const LATIN_SINGLE_FROM = 'wxqcy';
export const LATIN_SINGLE_TO = 'vhkki';
export const MARKERS_FROM = 'WQC';
export const MARKERS_TO = 'wqc';
export const APOSTROPHES = "'`’ʼ";

// QWERTY to JCUKEN, lowercase keys including the punctuation keys that carry letters.
export const LAYOUT_LATIN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
export const SHIFTED_LAYOUT_KEYS: Readonly<Record<string, string>> = {
    ':': 'ж',
    '"': 'э',
    '{': 'х',
    '}': 'ъ',
    '<': 'б',
    '>': 'ю',
    '~': 'ё',
};
export const LAYOUT_CYRILLIC = 'йцукенгшщзхъфывапролджэячсмитьбюё';
