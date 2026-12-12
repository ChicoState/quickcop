# Specification and Implementation Plan: Settings

## Status

Design confirmed through interview and plan review; ready for implementation.

## Confirmed decisions

- Settings is a protected destination in the existing authenticated hamburger menu, not a bottom tab.
- The first release contains exactly two actions: `Account info` and `Log out`.
- Account Info remains its own flow and remains the only owner of profile and notification-preference editing.
- Logout appears both in Settings and in the hamburger menu. Both entry points use the same logout behavior.
- The screen uses a minimal black/white grouped-list layout consistent with the existing mobile UI.
- About, Appearance, Help/feedback, and disabled “Coming soon” rows are deferred.

## Objective

Give an authenticated shopper a small, predictable Settings destination for the two account actions they need most: reaching their existing Account Info flow and ending their session safely.

Success means a shopper can open Settings from the hamburger menu, activate Account Info without a second settings implementation, activate logout without duplicate requests, and return to the public route with the existing failure signal when logout fails.

## Plan review decisions

- Treat logout lifecycle as state separate from `authState`: `AuthProvider` clears local auth immediately, but exposes `logoutState` (`idle`, `pending`, `succeeded`, or `failed`) so `RootNavigator` can suppress its normal unauthenticated redirect while logout is pending.
- `RootNavigator` owns the one public-route transition after the logout operation settles. Route adapters and `SettingsScreen` invoke the shared action but do not call `router.replace` for logout.
- Split auth-shell coordination from route migration. The current protected routes do not all use the same logout path, so migrating them is a separate task with its own regression checkpoint.
- Add a preflight gate before implementation. The existing mobile test/typecheck baseline must be runnable, or any pre-existing failure must be recorded so Settings changes are not confused with environment failures.
- Keep the first release deliberately narrow: no new API, persistence, generic settings framework, or account-data fetch.

## Proposed UX

### Entry point

- Replace the disabled `Settings — Coming Soon` menu item with an enabled `Settings` item.
- The menu item uses the existing local route contract `/settings` and navigates to `/(protected)/settings`.
- The Settings screen uses the existing `AuthenticatedHeader`, preserving access to the shared menu.

### Screen layout

The screen is a `ScrollView` with:

- Title: `Settings`
- Short helper copy: `Manage your account settings.`
- `Account` section with one enabled row:
  - `Account info`
  - Supporting text: `Username, email, phone, and alert delivery.`
- `Session` section with one enabled row:
  - `Log out`
  - Supporting text: `Sign out of this device.`

Rows are full-width native `Pressable` controls with a minimum 44dp touch target. Use subtle separators or section spacing; do not add a new card, icon, or component library.

## Interaction and accessibility requirements

- `Account info` navigates to `/(protected)/account` through the route wrapper.
- `Log out` invokes the shared auth-shell logout action. It disables itself while logout is pending; the auth shell owns the eventual route transition.
- Successful logout replaces the route with `/(public)`.
- Failed or thrown logout preserves the existing `{ logout: "failed" }` public-route signal and does not expose raw errors.
- Both rows have explicit accessible names and `accessibilityRole="button"`.
- The screen supports large text and a 320dp-wide viewport without truncating labels or status.
- No account data is fetched by Settings. Account data and notification preferences continue to load only in Account Info.

## Boundaries

### In scope

- New protected Settings route and screen.
- Enabling Settings in the authenticated menu.
- Navigation from Settings to the existing Account Info route.
- A Settings-specific logout row using the shared logout behavior.
- Tests for rendering, navigation callbacks, logout success/failure, and duplicate activation.

### Out of scope

- Bottom-tab navigation.
- Duplicating profile or notification-preference controls.
- Appearance/theme settings.
- About/version details.
- Help/feedback or external support links.
- New APIs, persistence, dependencies, or infrastructure changes.

## Technical design

### Component boundaries

- `apps/mobile/app/(protected)/settings.tsx` owns Settings route wiring and passes the shared auth action/state into the screen; it does not implement logout navigation.
- `apps/mobile/features/settings/SettingsScreen.tsx` owns presentation and invokes typed callbacks.
- `apps/mobile/features/settings/styles.ts` owns screen-specific styles if existing styles cannot be reused cleanly.
- `apps/mobile/features/navigation/AuthenticatedHeader.tsx` changes only enough to enable the `/settings` menu item.
- `apps/mobile/features/home/HomeScreen.tsx` should not need behavior changes if its existing `onNavigate` fallback is used; update it only if tests expose a routing gap.
- `apps/mobile/features/auth/AuthProvider.tsx` coordinates logout state and exposes the shared logout action.
- `apps/mobile/app/_layout.tsx` / `RootNavigator` owns the single authenticated-to-public route transition.

### State ownership

Settings has no server state. Its only local async state is logout pending/success/failure handling at the route boundary. Account Info retains all profile and notification state, validation, API calls, and push-availability behavior.

### Maintainability guardrails

- `SettingsScreen` is presentational: it receives typed callbacks and must not import `AuthProvider`, Supabase, API clients, or account-editing types.
- Route files act as adapters between Expo Router/authentication and the screen. Navigation and session transitions do not leak into reusable UI components.
- Authenticated logout behavior is centralized before Settings is added. `AuthProvider` owns the logout request and pending/result state; `RootNavigator` owns the public-route transition and `logout=failed` signaling.
- Do not introduce a generic settings framework or configuration-driven menu for this two-row feature. A small row component is acceptable only if it improves accessibility or removes duplication.
- Tests verify callback and route contracts rather than component nesting or private state names.
- Any future Settings item must identify its state owner, persistence/API needs, accessibility behavior, and verification before it is added.

### Navigation contract

The shared menu continues to use short local routes such as `/account` and `/notifications`. The Settings menu item uses `/settings`; the route file maps it to the protected Expo Router path. Direct access remains governed by the existing segment-based root guard.

## Implementation plan

### Preflight: Mobile baseline

Before Task 0A, verify the implementation branch has a known baseline:

- [ ] From `apps/mobile`, `npm test -- --runInBand` completes and its result is recorded.
- [ ] From `apps/mobile`, `npm run typecheck` completes and its result is recorded.
- [ ] If either command fails before Settings work begins, fix the environment/configuration or record the unrelated baseline failure separately.
- [ ] `git diff --check` is clean before the first implementation commit.

**Estimated scope:** XS; verification only.

### Phase 0: Auth-shell logout coordination

#### Task 0A: Define the shared logout lifecycle

**Description:** Make logout an auth-shell-owned operation. Keep Supabase operations in `authService`, expose a shared logout action plus a separate lifecycle state from `AuthProvider`, and let `RootNavigator` perform the one public-route transition after logout completes.

**Acceptance criteria:**

- [ ] `authService.signOut()` remains a provider-operation boundary returning a safe success result without navigation concerns.
- [ ] `AuthProvider` exposes logout lifecycle state such as `idle`, `pending`, `succeeded`, and `failed`, prevents overlapping logout requests, and preserves the existing immediate local-auth clearing behavior.
- [ ] `RootNavigator` ignores its normal unauthenticated redirect while logout is pending; after completion it performs the single transition to `/(public)` and includes `{ logout: "failed" }` only for a failed logout.
- [ ] `AuthProvider.logout()` is the only application-facing logout operation; `SettingsScreen` and route adapters do not import Supabase or perform logout navigation.
- [ ] Raw logout errors are not rendered or returned to the user.

**Verification:**

- [ ] Tests cover successful logout, a rejected logout result, a thrown logout error, pending state, and duplicate activation.
- [ ] Root-navigation tests prove that a pending logout does not race the public redirect and that a failed logout preserves the login notice.
- [ ] Existing authentication/header tests remain green.

**Files likely touched:** `apps/mobile/features/auth/AuthProvider.tsx`, `apps/mobile/features/auth/authService.ts` tests as needed, `apps/mobile/app/_layout.tsx`, and logout/root-navigation tests.

**Dependencies:** None.

**Estimated scope:** Medium; 3–5 implementation/test files.

#### Task 0B: Migrate protected route logout adapters

**Description:** Replace route-specific Supabase sign-out and route replacement with the shared auth-shell action. Preserve existing unauthorized behavior while moving the redirect decision to `RootNavigator`.

**Acceptance criteria:**

- [ ] Home, Account, Quick Checkout, Watched Items, Recommended, and Popular Products invoke the shared `AuthProvider.logout()` path where logout is exposed.
- [ ] No protected route imports `supabase` solely to sign out.
- [ ] No protected route directly redirects to `/` or `/(public)` as part of normal logout handling.
- [ ] Existing unauthorized responses still clear the local session and produce the safe failure signal when the logout operation fails.

**Verification:**

- [ ] Update route/auth tests to cover both existing menu logout and route-level unauthorized logout.
- [ ] Search confirms there are no direct protected-route `supabase.auth.signOut` calls.
- [ ] Run mobile tests and typecheck.

**Files likely touched:** protected route adapters, `apps/mobile/__tests__/auth-flow.test.tsx`, and focused route/auth tests.

**Dependencies:** Task 0A.

**Estimated scope:** Medium; 3–5 implementation/test files, possibly more if route tests require separate adapters.

### Phase 1: Route and menu

#### Task 1: Add the protected Settings route

**Acceptance criteria:**

- [ ] `/(protected)/settings` renders the Settings screen while authenticated.
- [ ] The route uses the existing `AuthProvider`; no second auth/session implementation is added.
- [ ] Unauthenticated access is redirected by the existing root guard.

**Verification:**

- [ ] Add a focused route/wiring test appropriate to the current Expo Router test setup.
- [ ] Run `cd apps/mobile && npm test -- --runInBand` and `npm run typecheck`.

**Files likely touched:** `apps/mobile/app/(protected)/settings.tsx`, focused route test if needed.

**Dependencies:** Tasks 0A and 0B.

**Estimated scope:** Small; 1–2 implementation/test files.

#### Task 2: Enable Settings in the shared menu

**Acceptance criteria:**

- [ ] The menu exposes an enabled `Settings` action rather than `Settings, Coming Soon`.
- [ ] Selecting it invokes the Settings route.
- [ ] Existing menu routes and hamburger-menu logout behavior remain unchanged.

**Verification:**

- [ ] Update `apps/mobile/__tests__/authenticated-header.test.tsx` to assert Settings navigation.
- [ ] Retain coverage for existing routes and logout.

**Files likely touched:** `apps/mobile/features/navigation/AuthenticatedHeader.tsx`, navigation tests.

**Dependencies:** Task 1.

**Estimated scope:** Small; 1–2 implementation/test files.

### Checkpoint: Navigation shell

- [ ] Settings is reachable from the authenticated menu.
- [ ] Existing protected navigation and logout tests remain green.
- [ ] No direct protected-route Supabase logout calls remain.
- [ ] `git diff --check` is clean.

### Phase 2: Screen behavior

#### Task 3: Implement the minimal Settings screen

**Acceptance criteria:**

- [ ] The screen renders the title, Account section, Account Info row, Session section, and Logout row.
- [ ] Account Info invokes the supplied navigation callback and does not duplicate account controls.
- [ ] Both rows meet accessibility and touch-target requirements.
- [ ] The screen remains readable at 320dp width and with large text.

**Verification:**

- [ ] Add `apps/mobile/__tests__/settings-screen.test.tsx` covering content, accessibility roles, and Account Info activation.
- [ ] Manually check layout on an Android emulator.

**Files likely touched:** `apps/mobile/features/settings/SettingsScreen.tsx`, `apps/mobile/features/settings/styles.ts`, Settings tests.

**Dependencies:** Tasks 0A, 0B, 1, and 2.

**Estimated scope:** Medium; 3–5 implementation/test files.

#### Task 4: Connect Settings logout to the shared auth action

**Acceptance criteria:**

- [ ] The Settings logout row invokes the shared logout transition through the route wrapper; the screen does not own auth or router logic.
- [ ] The Settings route passes the shared `logout` action and pending state from `AuthProvider` into the screen.
- [ ] Repeated activation is prevented while the request is pending.
- [ ] Success and failure navigation are performed by `RootNavigator`, not by the Settings route.
- [ ] Failure and thrown errors reach `/(public)` with `logout=failed` and no raw error text.

**Verification:**

- [ ] Test Settings logout activation and pending-state behavior; shared success/failure/throw/duplicate cases live in the auth-shell logout tests.
- [ ] Run mobile tests and typecheck.

**Files likely touched:** `apps/mobile/app/(protected)/settings.tsx`, Settings tests.

**Dependencies:** Task 3.

**Estimated scope:** Small; 1–2 implementation/test files.

### Checkpoint: Feature complete

- [ ] Settings is reachable from the shared authenticated menu.
- [ ] Account Info remains the sole profile/preferences flow.
- [ ] Both logout entry points share the same route behavior.
- [ ] Mobile tests, typecheck, and `git diff --check` pass.
- [ ] API tests, root checks, and local database/Supabase verification remain green through the repository workflow.

## Review findings resolved

- The “tab” ambiguity is resolved in favor of the existing hamburger menu.
- Placeholder rows and About were removed from the first-release scope.
- Loading state requirements were removed because Settings is static aside from logout.
- Logout ownership is explicit: `AuthProvider` owns the operation, `RootNavigator` owns the redirect, route wrappers pass the action, and screens only emit an action.
- “Preserve state” was removed as an untestable requirement; Account Info is a separate route with its existing load/save lifecycle.
- The logout race is resolved by making `RootNavigator` wait for the auth-shell logout lifecycle before redirecting.
- All existing protected routes must adopt the shared auth action before Settings is added; direct Supabase sign-out and `/` redirects are not permitted.
- The screen/route boundary, test-contract approach, and future-scope rule are explicit to prevent accidental coupling and speculative abstractions.

## Risks and mitigations

| Risk                                                               | Impact | Mitigation                                                                                                 |
| ------------------------------------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------- |
| Settings duplicates existing Account Info behavior                 | Medium | Keep Settings as a two-action hub and preserve Account Info as the single editor.                          |
| Logout behavior diverges between menu and Settings                 | High   | Centralize the operation in `AuthProvider`, the redirect in `RootNavigator`, and test both entry points.   |
| Expo Router wiring is difficult to test in isolation               | Medium | Keep route files thin and test the screen callback contract separately from route behavior.                |
| Future settings are added without a clear information architecture | Low    | Treat this document as the narrow first slice; add future capabilities through a new reviewed plan update. |

## Commands

```bash
cd apps/mobile
npm test -- --runInBand
npm run typecheck
```

Before implementation is merged, also run the repository checks required by `AGENTS.md`, including root verification, audit, smoke tests, and `git diff --check`.

## Follow-up plan for sign-out confirmation and notifications

Base the follow-up PR on `foundation`. Add a **Notifications** shortcut in Settings, save alert preferences when users toggle them, and require sign-out confirmation from both the Settings **Log out** row and the shared hamburger menu. Use the standard confirmation dialog on each platform.

### 1. Add the confirmation and connect both entry points

- Add a small shared confirmation helper in the mobile UI. Use React Native `Alert.alert` on Android and iOS with the title **Log out?**, the message **You’ll need to sign in again to use QuickCop.**, and the actions **Cancel** and **Log out**. Enable dismissal on Android with `cancelable: true`. On Expo web, use the browser’s confirmation dialog with its standard **Cancel** and **OK** actions. [React Native Alert](https://reactnative.dev/docs/0.86/alert) · [MDN Window.confirm](https://developer.mozilla.org/en-US/docs/Web/API/Window/confirm)
- Call the helper from the session row in `SettingsScreen.tsx` and the menu item in `AuthenticatedHeader.tsx`. Keep the Settings row disabled while logout is pending. Close the hamburger menu as it does today and open the prompt when a logout callback is available.
- Invoke the existing logout callback only on confirmation. Treat Cancel, Android Back, and a browser-suppressed prompt as cancellation. Keep the user on the same screen and return focus to the Settings row or the menu trigger as appropriate. Keep one prompt open at a time and block new prompts while sign-out is pending. `AuthProvider` continues to handle the sign-out operation and `RootNavigator` continues to handle the public-route redirect and failure message.

### 2. Verify both sign-out paths

- Update the Settings, authenticated header, and home logout tests to cover both entry points. Verify that opening or canceling the prompt makes zero logout calls, confirmation makes one call, and a second prompt cannot open while one is visible or logout is pending. Cover acceptance and cancellation in the web fallback and verify that a failed logout still shows the existing sign-in notice.
- Run `npm test -- --runInBand` and `npm run typecheck` from `apps/mobile` on Node 22.14.0, then run `git diff --check`.
- On Android, try both entry points, cancel or press Back, then reopen and confirm. Check that cancellation preserves the session and confirmation returns to the sign-in screen. Repeat cancellation and confirmation in Expo web.

### 3. Add the Notifications shortcut

- Add a **Notifications** row in Settings with the description **Choose how you receive restock and price-change alerts.** Wire it through the Settings route to open Account Info at **Alert preferences**. Give the route an optional destination so the existing **Account info** row still opens at **Profile**.
- Reuse the existing push and email controls with the automatic save behavior below. The **Open notification settings** action is already available in Account Info when push is unavailable.
- Cover the distinct Settings row callbacks and verify that the Notifications shortcut brings **Alert preferences** into view once Account Info loads. On Android and Expo web, check that users can reach and save the existing preferences and return to Settings with Back.

### 4. Save alert preferences on toggle

- Save each push or email toggle through the existing `PATCH /account/notification-preferences` endpoint as soon as it changes. Send only the changed channel for the relevant alert type. Apply the behavior in the existing Account Info controls so it works from both Settings shortcuts and the notification inbox.
- Save username, email, and phone individually when the edited field loses focus. Profile saves update only the edited field and leave alert preferences intact. Email changes still require confirmation.
- Show the new toggle value immediately while it saves. Serialize overlapping changes to the same toggle so an older response cannot undo the latest choice, and keep changes to different toggles independent. If a save fails, restore the last confirmed value or refresh from the server if the result is uncertain, and show an accessible error near **Alert preferences** so the user can try again.
- Test that a toggle sends the correct partial update without a profile request, a profile save sends no preference request, failed toggles recover without losing unrelated changes, rapid toggles settle on the latest choice, and saved preferences are still selected after reopening Account Info.
