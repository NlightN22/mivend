import type en from '../en/bonuses';

const ru: typeof en = {
    bonuses: {
        title: 'Бонусы',
        subtitle: 'Условия ваших бонусов, достигнутая ступень и история начисленных бонусов.',
        loadError: 'Не удалось загрузить данные по бонусам',
        empty: {
            title: 'Бонусных программ пока нет',
            text: 'Когда для вашей компании будет опубликовано бонусное соглашение, здесь появятся его условия и прогресс.',
        },
        agreement: 'Соглашение {number}',
        programs: {
            title: 'Бонусные программы',
            program: 'Программа {number}',
            loadError: 'Не удалось загрузить бонусные программы',
            deadline: 'Текущий расчётный период заканчивается {date}',
            startsOn: 'Начало {date}',
            toNext: 'До следующей ступени ({rate}): {amount}',
            rateAsOf: 'Текущая ставка {rate}, данные на {date}',
        },
        status: {
            active: 'Действует',
            suspended: 'Приостановлено',
            ended: 'Завершено',
        },
        metric: {
            turnover: 'Оборот',
        },
        interval: {
            month: 'Ежемесячно',
            quarter: 'Ежеквартально',
            'half-year': 'Раз в полугодие',
            year: 'Ежегодно',
            end: 'В конце периода',
        },
        terms: {
            metric: 'Считается по',
            interval: 'Расчёт',
            goal: 'Цель',
            limit: 'Потолок бонуса',
        },
        progress: {
            title: 'Где вы сейчас',
            unknown: 'Прогресс пока неизвестен: данные ещё не поступили. Это не ноль.',
            belowFirst: 'Первая ступень ещё не достигнута',
            step: 'Ступень {step} из {total}',
            nextRate: 'Ставка на следующей ступени: {rate}',
            top: 'Достигнута высшая ступень.',
            dataDate: 'Данные на {date}',
            purchases: 'Закупки: {fact}',
            purchasesOfGoal: 'Закупки: {fact} из {goal}',
            goalPercent: '{percent}% от цели',
            toNext: 'До следующей ступени: {amount}',
            ifEndedNow: 'Бонус, если период закончился бы сейчас: {amount}',
            atGoal: 'Бонус при достижении цели: {amount}',
            atGoalUnknown: 'Бонус при достижении цели: пока неизвестен',
        },
        ladder: {
            title: 'Ступени ставки',
            from: 'от {amount}',
            reached: 'Достигнута',
            next: 'Следующая ступень',
        },
        settlements: {
            title: 'Расчёты',
            empty: 'Расчётов пока нет.',
            number: 'Расчёт {number}',
            calculated: 'Рассчитан, ещё не проведён',
            posted: 'Проведён',
            note: 'Рассчитанная сумма не является выплатой: она окончательна только после проведения.',
        },
    },
};

export default ru;
