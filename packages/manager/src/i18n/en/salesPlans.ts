export default {
    companyPlan: 'Company plan',
    distributionPlan: 'Distribution plan',
    page: {
        breadcrumb: 'Workspace / Sales plans',
        title: 'Sales plans',
    },
    list: {
        searchPlaceholder: 'Number or department…',
        empty: 'No sales plans match your filters',
        loadFailedTitle: 'Could not load sales plans',
        loadFailedMessage: 'Check the connection and try again.',
        create: 'Create plan',
        createNoRight:
            'Needs the right to edit sales plans in the scope of a territory or the whole company',
        all: 'All',
        columns: {
            number: 'Number',
            createdAt: 'Created',
            period: 'Period',
            department: 'Department',
            owner: 'Owner',
            basis: 'Fact basis',
            status: 'Status',
        },
    },
    overlap: {
        message:
            'Plan {number} ({period}) of this territory already covers part of this period. A second plan cannot be created: make a revision of that plan.',
        open: 'Open the plan and create a revision',
    },
    subjects: {
        'all-companies': 'All companies',
    },
    companyCreate: {
        allHint: 'One figure per KPI for the whole company, all organizations together',
        byCompany: 'Plan by single organizations (additional setting)',
        companies: 'Companies',
        search: 'Search a company by name…',
        loadFailed: 'Could not load the form. Reload the page.',
        noModel:
            'No active company planning model is set up. Ask the owner to add one in the planning models.',
        kpisEmpty: 'No KPI is valid for this month. Ask the owner to set one up in the settings.',
        amounts: 'Amounts by company',
        amountsHint:
            'Targets of the whole company for the month; leave a field empty to plan nothing for it. Departments are planned separately and compared with these amounts for information.',
        badAmount:
            'Enter positive amounts in the unit shown: money with up to two decimals, kilograms with up to three, partners as whole numbers.',
        linesRequired: 'Enter at least one amount.',
    },
    create: {
        title: 'Create sales plan',
        territory: 'Territory',
        department: 'Department',
        departmentPlaceholder: 'Choose a department',
        departmentRequired: 'Choose the department the plan is for.',
        departmentsFailed: 'Could not load your departments. Reload the page.',
        period: 'Period',
        year: 'Year',
        quarterN: 'Quarter {n}',
        exists: 'This department already has a plan for the period.',
        openExisting: 'Open the plan',
        noDepartments: 'You cannot create plans for any department in this period.',
        kpis: 'KPIs of the plan',
        kpisRequired: 'Choose at least one KPI.',
        kpisEmpty: 'No KPI is valid for this period. Ask the owner to set one up in the settings.',
        kpisFailed: 'Could not load the KPIs. Reload the page.',
        submit: 'Create plan',
        submitFailed: 'The plan was not created. Check the values and try again.',
        errors: {
            modelHasPlan:
                'The model already has a plan for this month. Open it or pick another month.',
            departmentHasPlan:
                'The department already has a plan for this period. Open it or pick another period.',
        },
        preset: {
            month: 'Month',
            quarter: 'Quarter',
            year: 'Year',
            custom: 'Custom dates',
        },
        month: {
            1: 'January',
            2: 'February',
            3: 'March',
            4: 'April',
            5: 'May',
            6: 'June',
            7: 'July',
            8: 'August',
            9: 'September',
            10: 'October',
            11: 'November',
            12: 'December',
        },
        periodError: {
            required: 'Set both dates of the period.',
            endBeforeStart: 'The end date is before the start date.',
            badYear: 'Enter a year between 2000 and 2100.',
            tooLong: 'A plan period is at most a year.',
        },
    },
    status: {
        draft: 'Draft',
        submitted: 'On approval',
        approved: 'Approved',
        returned: 'Returned',
        rejected: 'Rejected',
        cancelled: 'Cancelled',
        superseded: 'Superseded',
    },
    metrics: {
        turnover: 'Turnover',
        'gross-profit': 'Gross profit',
    },
    basis: {
        orders: 'Order turnover',
        sales: 'Sales net of returns',
    },
    warning: {
        HEAD_WITHOUT_ERP_ID:
            'The territory head has no ERP user: the plan has no head, manager or partner lines.',
        NO_ASSIGNEE:
            'The territory had no assignee on the start date: the plan has no manager line. Revise the plan once someone is assigned.',
        ASSIGNEE_WITHOUT_ERP_ID:
            'The territory assignee has no ERP user: the plan has no manager line.',
    },
    cancellation: {
        title: 'Plan cancellation',
        action: 'Cancel plan',
        confirm: 'Send for approval',
        reason: 'Reason for cancelling the plan',
        reasonRequired: 'Give a reason.',
        note: 'The plan stays active until the cancellation is approved.',
        pending:
            'Cancellation {number} is waiting for approval. Until then the plan stays active and no new version can be started.',
        approved: 'The plan was cancelled (request {number}). Create a new version to plan again.',
        approvedAuto:
            'The plan was cancelled, approved automatically (request {number}). Create a new version to plan again.',
        rejected: 'Cancellation {number} was rejected. The plan stays active.',
        returned: 'Cancellation {number} was returned without a decision. The plan stays active.',
        stale: 'Cancellation {number} was approved but not applied: the plan got another version. The plan stays active. If it still has to be cancelled, first withdraw the draft or wait for the decision on the open version, then request the cancellation again.',
        openRevision:
            'To cancel the plan, first withdraw the draft of the new version or wait for the decision on the version under approval.',
        endedDirectorOnly:
            'The period of this plan is over. Only the company-wide scope (the general director) can cancel a past plan.',
        endedWarning:
            'This is a past plan: its period is over. Cancelling it frees the month for a new plan; the recorded facts are not changed. Give the reason.',
        reviseBlocked:
            'A new version cannot be started while the plan cancellation waits for approval. Wait for the decision first.',
        reasonLabel: 'Reason: {text}',
        commentLabel: 'Comment: {text}',
        failed: 'Could not send the cancellation. Check the connection and try again.',
        loadFailed: 'Could not load the cancellation state.',
        retry: 'Retry',
    },
    card: {
        breadcrumb: 'Sales plans',
        copyNumber: 'Copy plan number',
        copyLink: 'Copy link to the plan',
        withdraw: 'Withdraw draft',
        withdrawBlocked:
            'A part of the plan waits for a decision of the approvals service: the draft can be withdrawn after it.',
        submit: 'Send for approval',
        revise: 'Revise',
        createVersion: 'Create new version',
        reviseTitle: 'New revision of the plan',
        reviseConfirm: 'Create revision',
        justification: 'Reason for the revision',
        justificationRequired: 'An approved plan needs a reason to be revised.',
        partsSent:
            'Sent for approval. Until the approvals service decides, the sent lines cannot be changed and the draft cannot be withdrawn.',
        submittedNote:
            'The plan is with the approvals service and cannot be changed until it decides.',
        actionFailed: 'The action could not be completed. Check the connection and try again.',
        loadFailedTitle: 'Could not load the plan',
        loadFailedMessage: 'Check the connection and try again.',
        notFound: 'Plan not found',
        backToPlans: 'Back to sales plans',
    },
    lines: {
        title: 'Allocation',
        subject: 'Department, head, manager, partner',
        target: 'Target',
        proposal: 'Proposal',
        gapNote: 'vs plan {amount}',
        amount: 'Plan',
        allocated: 'Allocated',
        remainder: 'Remainder',
        toggle: 'Show or hide the lines below',
        loadMoreFailed: 'Could not load more lines.',
        retry: 'Try again',
        loadMore: 'Load more',
        empty: 'This revision has no lines yet.',
        loadFailedTitle: 'Could not load the lines',
        loadFailedMessage: 'Check the connection and try again.',
        kpisFailed: 'Could not load the KPIs of this revision.',
        saveFailed: 'The amount was not saved. Check the value and try again.',
        kind: {
            company: 'Company',
            distribution: 'Territory and brand',
            head: 'Head',
            department: 'Department',
            manager: 'Manager',
            partner: 'Partner',
        },
    },
    parts: {
        title: 'Approval',
        sentAt: 'Sent {date}',
        decidedAt: 'Decided {date}',
        loadFailed: 'Could not load the approval state.',
        send: 'Send for approval',
        blocked: {
            CHILDREN_NOT_APPROVED: 'The parts below must be approved first.',
            EMPTY: 'This part has no lines below its line.',
            NO_TOTAL: 'Set the amount of this line first.',
            NOT_OWNER: 'You cannot send this part: it belongs to another person.',
            KPI_NOT_APPROVABLE:
                'This money KPI has no turnover or gross profit fact source, so it cannot be sent for approval.',
        },
    },
    editor: {
        title: { partner: 'Partners of {name}' },
        search: { partner: 'Find a partner to add…' },
        empty: {
            partner: 'No partners under this line yet. Find one above.',
        },
        open: { partner: 'Partners' },
        noMatches: 'No match. Try another name.',
        remove: 'Remove',
        loadFailedTitle: 'Could not load the lines',
        loadFailedMessage: 'Check the connection and try again.',
        saveFailed: 'The lines were not saved. Check the amounts and try again.',
    },
    versions: {
        title: 'Revisions',
        compare: 'Compare',
        compareWith: 'Compare with this',
        compareCancel: 'Cancel compare',
    },
    kpi: {
        title: 'KPI: {name}',
        factSource: 'Fact source',
        version: 'Definition version',
        members: '{count} members in the period',
        rules: 'Rules in the period: {count}',
        noFilters: 'This KPI counts everything: it has no slice filters.',
    },
    fact: {
        noLinesBelow: 'No lines below.',
        rangeChanged:
            'The product range changed on {date}: the comparison with the plan before this date is not like for like.',
        reason: {
            unsupportedFilter:
                'No fact: the filters of this KPI are not supported by the analytics service yet.',
            emptySliceSet: 'No fact: a slice set of this KPI has no members in the plan period.',
            productRangeNotCounted:
                'No fact: this territory has product ranges, which the count of active partners cannot follow.',
            customersHidden:
                'No fact: you see only some of the partners of this node, so a partial count is not shown.',
            periodNotStarted: 'No fact yet: the first month of the plan has not started.',
            noCustomerSet: 'No fact: this line has no partner set of its own.',
            noFactSource: 'No fact: this KPI has no fact source yet.',
            noAnalyticsRight: 'No fact: you have no right to read the analytics.',
            mixedCurrencies:
                'No fact: the lines of this KPI are in different currencies, so they are not added.',
            requestTooLarge:
                'No fact: the request is too large for the analytics service. Narrow the KPI slices.',
            noPartnersBelow: 'No fact: this line has no partners below it.',
            territoryWithoutPlan:
                'No fact: a territory has no approved plan of this KPI for the month, so the company figure is not shown.',
            analyticsUnavailable: 'No fact: the analytics service did not answer. Try again later.',
            salesBasisOnly:
                'No fact: this figure (gross profit, weight) needs a plan on the sales basis.',
            otherCurrency: 'No fact: the sale lines are not in the management currency.',
            noCost: 'No fact: none of the sale lines has a cost yet.',
            managerLevelUnavailable:
                'No fact: gross profit is read per partner, so lines above the partners have no figure in this plan.',
            unknown: 'No fact for this line.',
        },
        coverage: 'Cost known for {withCost} of {total} sale lines; the rest are not counted.',
        coverageEstimated:
            'Cost known for {withCost} of {total} sale lines, {estimated} of them estimated; the rest are not counted.',
        linesWithoutVat:
            'Fact from sale lines: revenue without VAT, net of returns; services are not counted.',
        title: 'Plan against fact',
        line: 'Line',
        plan: 'Plan',
        fact: 'Fact',
        gap: 'Gap',
        attainment: 'Attainment',
        fulfilled: 'Fulfilled',
        notFulfilled: 'Not fulfilled',
        unavailable: 'Unavailable',
        metricUnavailable:
            'The fact of "{metric}" is not available yet, so only the plan is shown.',
        empty: 'There is no fact to show for these lines.',
        loadFailedTitle: 'Could not load the fact',
        loadFailedMessage: 'The plan is shown without it. Try again later.',
        computedAt: 'Fact computed at {time}',
    },
    composition: {
        refresh: 'Refresh composition',
        changed:
            'The territory composition changed since this draft was composed. The plan owner refreshes the composition, then it can be submitted.',
        locked: 'Parts of this draft were already submitted, so its composition cannot be refreshed. Withdraw the draft (a part under approval must be decided first), then revise the plan.',
        drop: {
            title: 'Lines with amounts will be removed',
            intro: 'The territory composition no longer includes these lines. Refreshing removes them together with their amounts, and this cannot be undone.',
            amount: 'plan {value}',
            targetAmount: 'target {value}',
            proposalAmount: 'proposal {value}',
            more: 'And {count} more lines.',
            confirm: 'Remove and refresh',
        },
        outside:
            'This partner is not part of the composition of the territory plan. Refresh the composition if the partner joined the territory.',
        repeated:
            'This partner already has a line of this KPI in the territory plan. Remove that line first: a partner is planned once per KPI.',
    },
    rangeChanges: {
        introReview:
            'Products of some partners of this territory moved to a product territory. Revise the plan, or say that the change does not affect it.',
        dismiss: {
            action: 'Does not affect the plan',
            title: 'The change does not affect the plan',
            note: 'The change leaves the list and the review task closes without a plan revision. This cannot be undone.',
            comment: 'Comment',
            commentRequired: 'A comment is required.',
            confirm: 'Confirm',
            failed: 'Could not save. Try again.',
            notPending: 'This change is no longer waiting for an answer.',
        },
        title: 'Product range changes to take into account',
        intro: 'Products of some partners of this territory moved to a product territory. Tick each change once the plan takes it into account; the plan cannot be sent until all are ticked.',
        taken: 'Taken into account in this plan',
        line: 'From {date}: {n} product of {customers} moved to "{territory}" | From {date}: {n} products of {customers} moved to "{territory}"',
        lineCustomers: '{n} partner | {n} partners',
        suggestions: 'Suggested amounts',
        suggestionHint:
            'The previous amount less the moved range share of the last three months of the same partner. Nothing is saved until you apply it.',
        suggestion: 'Partner {customer}: {previous}, suggested {suggested}',
        apply: 'Apply',
        tooMany:
            'Too many product range changes to list. Contact the developers; the plan cannot be sent until they are reviewed.',
        notAcknowledged: 'A product range change is not ticked yet. Reload the page and tick it.',
    },
    diff: {
        title: 'Revision comparison',
        close: 'Close',
        line: 'Line',
        before: 'Before',
        after: 'After',
        change: 'Change',
        same: 'The two revisions have the same lines and amounts.',
        loadFailedTitle: 'Could not compare the revisions',
        loadFailedMessage: 'Check the connection and try again.',
    },
};
