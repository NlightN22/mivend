# ADR-011: Rights disable actions with a reason, they never hide them or redirect silently

Status: accepted (owner decision 2026-12-22, issue #521). Scope: both portals and the shared UI kit.

## Problem

A create button was shown to every user while its route required a right the role did not hold. The route guard
sent the user back to the list without a word, so the click looked like a defect and nobody knew what to ask for.

## Decision

1. **An action the user may not perform is shown disabled, with the reason.** The control carries a tooltip
   "no right: what is needed and who can grant it" (ru and en). Touch screens have no hover, so a tap on the
   disabled control shows a toast with the same text. A control is never hidden because of a right.
2. **A route the user may not open does not bounce silently.** The guard keeps the user on the page and shows a
   "no access" state with the reason and the way out (which right or role to ask for), or at least a toast.
3. **One mechanism, not button by button.** A shared component or directive in the UI kit guards an action by a
   right; every gated action uses it. A guard test fails a gated action built without it.
4. **Data scope is unchanged.** What a user may not see stays unseen (`docs/access-control.md`, layers 3 and 4);
   this ADR covers actions and entry points only.

## Mechanism

`MvPermissionButton` (ui-kit) takes `allowed` and `reason`; the manager's `usePermissionGate(...rights)` supplies both
from the user's rights and the translated label of each right (`access.rights.<Right>`). The route guard sends a user
without the route's rights to the `no-access` page (query: `any`, `all`, `from`). A ratchet test
(`permissionGatedActions.test.ts`) counts buttons hidden by a right; the number only goes down.

## Consequences

- Existing gated buttons and entry points move onto the mechanism; new ones must start there.
- The reason texts are translations keyed by right, not free text at the call site.
- Related: the rule "rights disable actions, they do not hide information" in `docs/access-control.md`.
