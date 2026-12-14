export default {
    policyNote: {
        FIXED: 'Composition policy is fixed: the transfer does not change the approved base; take it into account only in a new version.',
        DYNAMIC:
            'Composition policy is dynamic: the participants follow the transfer date, the approved target amount does not change.',
        HYBRID: 'Composition policy is hybrid: the fixed base stays, the transferred partners are accounted as separate development.',
    },
    transfersTitle: 'Territory transfers to take into account',
    transfersIntro:
        'Approved transfers reach into the period of this plan. A revision sent after a transfer takes it into account; otherwise say that it does not affect this plan.',
    transferIn:
        'From {date}: {n} partner moves into the territory from "{territory}" | From {date}: {n} partners move into the territory from "{territory}"',
    transferOut:
        'From {date}: {n} partner moves out of the territory to "{territory}" | From {date}: {n} partners move out of the territory to "{territory}"',
    transferInProducts:
        'From {date}: products move into the territory from "{territory}" (products: {products}, partners: {customers})',
    transferOutProducts:
        'From {date}: products move out of the territory to "{territory}" (products: {products}, partners: {customers})',
    dismissedTitle: 'Changes marked as not affecting the plan',
    dismissedBy: 'Marked by {name}, {when}',
    unknownPerson: 'unknown user',
    loadFailed: 'Could not load the territory transfers and the marked changes. Reload the page.',
};
