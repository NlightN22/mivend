export default {
    title: 'Equipment',
    value: 'Equipment value',
    writeOffPercent: 'Share of the brand turnover written off, %',
    hint: 'Written off against the brand turnover of the counterparty since the contract start; apart from the goods credit figures.',
    contract: 'Contract {number}',
    turnover: 'Brand turnover',
    writtenOff: 'Written off',
    remaining: 'Remaining',
    termEnd: 'Term end',
    shortfall: 'Shortfall',
    noShortfall: 'None',
    unavailable: 'The brand turnover cannot be read now',
    loadFailed: 'The equipment block could not be loaded',
    empty: 'No equipment contracts',
    annex: {
        title: 'Equipment annex',
        hint: 'An annex to this contract listing the equipment, its value, the write-off share, the term. Every print creates a new document.',
        issue: 'Issue equipment annex',
        dialogHint:
            'The value, write-off share, brand and term come from the contract; the equipment list is typed here.',
        settlementActNote:
            'The settlement act is prepared manually until the settlement act is available in the product.',
        description: 'Equipment description',
        language: 'Document language',
        languageHint: 'The interface language by default; the Russian text is binding.',
        empty: 'No equipment annex has been issued for this contract yet.',
        block: {
            noEquipment: 'The contract has no equipment value and write-off share.',
            noBrand: 'The equipment contract has no brand.',
            noTerm: 'The contract has no end date.',
        },
        problem: {
            required: 'Describe the equipment',
            tooLong: 'Up to 4000 characters',
        },
    },
};
