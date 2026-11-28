export default {
    title: 'Внешние согласования',
    intro: 'Запросы на согласование, отправленные во внешний сервис согласований, и полученные результаты. «Ожидают» — сервис принял запрос, результата ещё нет.',
    requests: {
        queued: 'В очереди',
        sent: 'Отправлены',
        waiting: 'Ожидают',
        notRequired: 'Не требуется',
        approved: 'Согласованы',
        rejected: 'Отклонены',
        returned: 'Возвращены',
        cancelled: 'Отменены',
        failed: 'С ошибкой',
    },
    resultsTitle: 'Получено результатов:',
    resultsLine:
        'применено {applied}, устарело {stale}, отклонено {rejected}, чужие источники {foreign} (не ошибка)',
    oldestWaiting: 'Самый старый ожидающий запрос:',
    truncated: 'Проблем больше, чем показано в списке; показаны самые старые.',
    noProblems: 'Проблем нет.',
    columns: { order: 'Заказ', kind: 'Проблема', detail: 'Подробности', since: 'С' },
    problem: {
        FAILED_REQUEST: 'Запрос не отправлен',
        WAITING_TOO_LONG: 'Слишком долгое ожидание',
        NEEDS_MANAGER_DECISION: 'Нужно решение менеджера',
        UNKNOWN: 'Неизвестно',
    },
    state: {
        NOT_REQUIRED: 'Не требуется',
        AWAITING_APPROVAL: 'Ожидает согласования',
        NEEDS_MANAGER_DECISION: 'Нужно решение менеджера',
        APPROVED: 'Согласовано',
        UNKNOWN: 'Неизвестно',
    },
    order: {
        title: 'Внешнее согласование',
        reason: 'Причина:',
        reasonCode: {
            MANAGER_OVERRIDE: 'Согласовано менеджером в обход внешнего согласования',
        },
        hint: {
            AWAITING_APPROVAL: 'Заказ не уходит в ERP, пока не придёт согласование.',
            NEEDS_MANAGER_DECISION: 'Согласование не пройдено; решите, что делать с заказом.',
            APPROVED: 'Согласование пройдено.',
        },
    },
};
