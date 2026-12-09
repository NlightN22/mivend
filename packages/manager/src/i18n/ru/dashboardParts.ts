import type en from '../en/dashboardParts';

const dashboardParts: typeof en = {
    page: {
        breadcrumb: 'Дашборд',
        welcome: 'С возвращением, {name}',
        subtitle: '{date} · Ваша рабочая сводка на сегодня.',
        recentOrders: 'Последние заказы',
        viewAll: 'Все заказы',
        approvalRequests: 'Ждут вашего согласования',
        openSubmitted: 'Открыть согласования',
        inboxErrors: 'Ошибки входящих событий интеграции',
        reservationReconciliation: 'Сверка резервов',
        paymentReconciliation: 'Сверка оплат',
        quickActions: 'Быстрые действия',
        activityFeed: 'Лента активности',
        staffOnlyTitle: 'Учётные записи сотрудников',
        staffOnlyHint:
            'Эта учётная запись активирует сотрудников и назначает им роли. Данных по продажам здесь нет.',
        staffOnlyLink: 'Открыть «Пользователи»',
        sectionFailed: '{section}: {reason}',
    },
    section: {
        orders: 'заказы',
        clients: 'клиенты',
        approvals: 'согласования',
    },
    chips: {
        all: 'Все',
        inProgress: 'В работе',
        awaitingShipment: 'Ждут отгрузки',
        today: 'За сегодня',
    },
    kpi: {
        activeOrders: 'Активные заказы',
        awaitingShipment: 'Ждут отгрузки / просрочены',
        pendingApprovals: 'Ждут вашего согласования',
        myClients: 'Мои клиенты',
        departmentOrders: 'Заказы отдела',
        departmentClients: 'Клиенты отдела',
        unassignedClients: 'Клиенты без менеджера',
        placedLast24h: 'Размещено за 24 ч: {count}',
        overdue: 'Просрочено (>3 дней): {count}',
    },
    activity: {
        empty: 'Недавней активности нет',
        justNow: 'только что',
        minutesAgo: '{count} минуту назад | {count} минуты назад | {count} минут назад',
        hoursAgo: '{count} час назад | {count} часа назад | {count} часов назад',
        orderPlaced: 'Заказ {code} оформил {customer}',
        aCustomer: 'клиент',
        approvalWaiting: '{title}: ждёт вашего согласования',
    },
    orders: {
        order: 'Заказ',
        customer: 'Клиент',
        status: 'Статус',
        total: 'Сумма',
        date: 'Дата',
        empty: 'Заказов пока нет',
    },
    expiring: {
        action: 'К скидкам',
        title: 'Скидки скоро истекают',
        line: '{customer} — действует до {date}',
    },
    inbox: {
        empty: 'Событий с ошибками нет',
        noError: 'Текст ошибки не записан',
        attempts: '{count} попытка | {count} попытки | {count} попыток',
    },
    reservationEmpty: 'Открытых проблем с резервами нет',
    paymentEmpty: 'Открытых проблем с оплатами нет',
    quick: {
        findCustomer: 'Найти клиента',
        findCustomerHint: 'Карточка клиента, заказы и документы.',
        newDiscount: 'Новая скидка',
        newDiscountHint: 'Отправить заявку на согласование скидки.',
        newClient: 'Новый клиент',
        newClientHint: 'Зарегистрировать нового клиента.',
    },
    approvalStatus: {
        empty: 'Ничего не ждёт вашего согласования',
        overdue: 'Просрочено',
        openCard: 'Открыть согласование',
    },
};

export default dashboardParts;
