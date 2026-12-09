export default {
    page: { breadcrumb: 'Партнёры', title: 'Партнёры' },
    create: { title: 'Новый партнёр' },
    list: {
        searchPlaceholder: 'Поиск по названию',
        empty: 'Партнёров пока нет. Создайте первого.',
        noMatch: 'Нет партнёров под выбранные фильтры',
        loadFailedTitle: 'Не удалось загрузить партнёров',
        loadFailedMessage: 'Попробуйте ещё раз через минуту.',
        create: 'Создать партнёра',
        columns: {
            number: 'Номер',
            name: 'Название',
            responsible: 'Менеджер',
            status: 'Статус',
            counterparties: 'Контрагенты',
            createdAt: 'Создан',
        },
    },
    status: { active: 'Активен', inactive: 'Неактивен' },
    card: {
        number: 'Номер партнёра {n}',
        notFound: 'Партнёр не найден',
        back: 'К списку партнёров',
        loadFailedTitle: 'Не удалось загрузить партнёра',
        loadFailedMessage: 'Попробуйте ещё раз через минуту.',
    },
    form: {
        counterparty: 'Контрагент',
        changeCounterparty: 'Сменить контрагента',
        choose: 'Выбрать',
        save: 'Сохранить',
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
        counterpartyRequired: 'Выберите контрагента, с которого начинается партнёр.',
        lastCounterparty:
            'У партнёра должен остаться хотя бы один контрагент. Сначала добавьте другого.',
        nameRequired: 'Введите название партнёра.',
        responsibleOutOfScope:
            'Выбранный менеджер не из вашей команды: выберите себя или подчинённого.',
        invalidStatus: 'Неизвестный статус партнёра.',
        counterpartyLinked:
            'Этот контрагент уже входит в другого партнёра. Сначала уберите его оттуда.',
        counterpartyNotLinked: 'Этот контрагент не входит в данного партнёра.',
        forbidden: 'У вас нет прав на это действие.',
    },
};
