export const planningModelSdl = `
    "One key column of a planning model; position 0 is the period (month)."
    type PlanningModelDimension {
        dimension: String!
        name: String!
        position: Int!
        required: Boolean!
        isPeriod: Boolean!
    }

    "The shape of a plan: its kind, period grain and key dimensions. A system model is seeded and cannot be changed."
    type PlanningModel {
        id: ID!
        uuid: String!
        code: String!
        kindCode: String!
        name: String!
        granularity: String!
        active: Boolean!
        system: Boolean!
        "FIXED, DYNAMIC or HYBRID: how the participants of a plan of the model are composed; a plan keeps the policy it froze."
        compositionPolicy: String!
        "A stored reserve line may close an allocation that is not fully distributed."
        reserveAllowed: Boolean!
        dimensions: [PlanningModelDimension!]!
        createdAt: DateTime!
    }

    type PlanningModelPage {
        items: [PlanningModel!]!
        totalItems: Int!
    }

    type PlanningModelKindDimension {
        dimension: String!
        name: String!
        required: Boolean!
        isPeriod: Boolean!
    }

    "A kind of planning model and the dimensions a model of it may carry."
    type PlanningModelKind {
        code: String!
        name: String!
        defaultCompositionPolicy: String!
        dimensions: [PlanningModelKindDimension!]!
    }

    input PlanningModelListOptions {
        take: Int
        skip: Int
        kindCode: String
        active: Boolean
    }

    input PlanningModelDimensionInput {
        dimension: String!
        required: Boolean!
    }

    input CreatePlanningModelInput {
        name: String!
        kindCode: String!
        "Omitted: the default policy of the kind."
        compositionPolicy: String
        "In key order: the period dimension first, every dimension the kind requires marked required."
        dimensions: [PlanningModelDimensionInput!]!
    }

    extend type Query {
        planningModelKinds: [PlanningModelKind!]!
        planningModels(options: PlanningModelListOptions): PlanningModelPage!
        "One model by exactly one of id or code; an unknown one is a not-found error."
        planningModel(id: ID, code: String): PlanningModel!
    }

    extend type Mutation {
        "The code is generated; the dimensions are checked against the rules of the kind."
        createPlanningModel(input: CreatePlanningModelInput!): PlanningModel!
        "Rename a model; a system model is refused. The dimensions of a model do not change."
        updatePlanningModel(id: ID!, name: String!): PlanningModel!
        "Set the composition policy of a model; a system model is refused. Plans already made keep the policy they froze."
        setPlanningModelCompositionPolicy(id: ID!, policy: String!): PlanningModel!
        "Deactivate or reactivate a model; a system model is refused. Plans already made keep their model."
        setPlanningModelActive(id: ID!, active: Boolean!): PlanningModel!
        "Allow or forbid a stored reserve line in the plans of the model; a system model is refused."
        setPlanningModelReserveAllowed(id: ID!, reserveAllowed: Boolean!): PlanningModel!
    }
`;
