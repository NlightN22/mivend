export default {
    page: { breadcrumb: 'Партнёры', title: 'Партнёры' },
    create: { title: 'Новый партнёр' },
    list: {
        searchPlaceholder: 'Поиск по названию',
        empty: 'Партнёров пока нет',
        noMatch: 'Нет партнёров под выбранные фильтры',
        loadFailedTitle: 'Не удалось загрузить партнёров',
        loadFailedMessage: 'Попробуйте ещё раз через минуту.',
        create: 'Создать партнёра',
        columns: {
            number: 'Номер',
            name: 'Название',
            responsible: 'Ответственный менеджер',
            segment: 'Сегмент',
            relationshipType: 'Тип отношений',
            counterparties: 'Контрагенты',
        },
    },
    card: {
        number: 'Номер партнёра {n}',
        notFound: 'Партнёр не найден',
        back: 'К списку партнёров',
        loadFailedTitle: 'Не удалось загрузить партнёра',
        loadFailedMessage: 'Попробуйте ещё раз через минуту.',
    },
    form: {
        save: 'Сохранить',
        defaultPriceType: 'Тип цены по умолчанию',
        noPriceType: 'Не задан',
        requisitesHint:
            'ИНН, адреса и банковские реквизиты хранятся у контрагентов, а не у партнёра.',
        submitFailed: 'Партнёр не сохранён. Попробуйте ещё раз.',
    },
    counterparties: {
        title: 'Контрагенты ({n})',
        empty: 'Контрагентов пока нет. Найдите нужного ниже и добавьте.',
        inn: 'ИНН',
        kpp: 'КПП',
        since: 'с {date}',
        remove: 'Убрать',
        addLabel: 'Добавить контрагента',
        addPlaceholder: 'Название или ИНН',
        add: 'Добавить',
        loadFailed: 'Не удалось загрузить контрагентов.',
        changeFailed: 'Изменение не сохранено. Попробуйте ещё раз.',
    },
    errors: {
        nameRequired: 'Введите название партнёра.',
        responsibleOutOfScope:
            'Выбранный менеджер не из вашей команды: выберите себя или подчинённого.',
        unknownPriceType: 'Выбранный тип цены не найден.',
        counterpartyLinked:
            'Этот контрагент уже входит в другого партнёра. Сначала уберите его оттуда.',
        counterpartyNotLinked: 'Этот контрагент не входит в данного партнёра.',
        forbidden: 'У вас нет прав на это действие.',
    },
};
