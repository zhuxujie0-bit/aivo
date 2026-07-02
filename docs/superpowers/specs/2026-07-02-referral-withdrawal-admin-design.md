# Referral Withdrawal Admin Design

## Goal

Add a saved payout profile, guarded withdrawal request flow, and admin payout queue for referral cash commissions on both dev and main surfaces.

## Requirements

- Referral cash remains split into:
  - `pending`: earned but not yet withdrawable
  - `available`: withdrawable
  - `withdrawn`: locked by a submitted withdrawal request or already being processed
  - `cancelled`: invalidated if needed
- User account stores a default payout profile:
  - payout method: `alipay` or `bank`
  - account name
  - alipay account or bank details
- Withdrawal request UI rules:
  - if `cashAvailableFen < 10000`, withdrawal action is disabled
  - if `cashAvailableFen >= 10000`, user can enter a custom amount up to available balance
  - saved payout profile is shown and reused by default
  - submission requires a second confirmation step
  - confirmation popup warns users to double-check details and states that losses caused by wrong account details are the user's responsibility
- When a request is submitted:
  - requested amount is locked immediately
  - locked amount is removed from `可提现余额`
  - same funds cannot be requested twice
- Admin gets a withdrawal queue in `/admin` on both `dev.szyqai.com/admin` and `szyqai.com/admin`
- Admin queue behaves like a simple spreadsheet/table and shows:
  - request id
  - requester user id / nickname / phone
  - amount
  - payout method
  - payout details
  - requested time
  - status
- Admin actions:
  - mark paid
  - reject
- Rejecting a request returns the locked amount back to `可提现余额` immediately.
- No auto-send rule.

## Scope

- Extend user payout data model and API responses used by the existing user center withdrawal UI.
- Keep withdrawal request creation server-authoritative in an API route.
- Add admin read/update endpoints and an admin page for payout operations.
- Update ledger and wallet summaries so user-facing balances match request state.

## Architecture

The existing `referral_commissions` table remains the source of truth for earned referral cash. User-facing wallet balances are derived from commission rows by status plus withdrawal-request state, not from a separate wallet ledger.

Saved payout profile data should live on the user record or a single-purpose user payout settings record. Withdrawal requests should snapshot the payout details used at submission time so later profile edits do not mutate historical requests.

Admin operates on withdrawal requests only. Marking a request paid finalizes the request record; rejecting a request restores the corresponding commission rows to `available`.

## Components

### User payout profile

- Read and save default payout details from user center.
- Prefill withdrawal form from saved details.
- Validate required fields by payout method.

### Withdrawal request flow

- Display `pending`, `available`, and cumulative cash totals clearly.
- Disable request action when available cash is below `¥100.00`.
- Allow custom withdrawal amount up to available balance.
- Require a confirmation modal with explicit negligence disclaimer text.
- On confirmation, atomically lock the requested amount.

### Admin payout queue

- New admin table view for withdrawal requests.
- Filters at minimum by status.
- Row actions:
  - `paid`: final settlement
  - `rejected`: unlock funds back to the user

## Data Flow

1. Invitee pays.
2. A referral commission row is created and later becomes `available`.
3. User center reads:
   - `cashPendingFen`
   - `cashAvailableFen`
   - `cashTotalFen`
   - saved payout profile
4. User enters or confirms payout details and withdrawal amount.
5. User sees confirmation popup and confirms again.
6. Server creates a withdrawal request and atomically moves enough commission rows from `available` to `withdrawn`.
7. Admin reviews the request.
8. Admin either:
   - marks paid, leaving funds settled, or
   - rejects, restoring the locked commission rows to `available`

## Error Handling

- Invalid or incomplete payout details return field-level request errors.
- Amount greater than available balance is rejected server-side even if the client UI allowed stale state.
- Submitting with available balance below `¥100.00` is rejected server-side.
- Concurrent withdrawal requests lock commission rows with a transaction so duplicate requests cannot overdraw the same balance.
- Reject flow must be idempotent at the request level.

## Testing

- API tests for:
  - payout profile save/read
  - withdrawal request creation under/over `¥100`
  - amount validation
  - locking behavior
  - reject restores funds
  - paid finalizes without restoring funds
- UI tests for:
  - disabled withdrawal when available balance is below threshold
  - custom amount input shown for both payout tabs
  - confirmation modal appears before final submit
  - saved payout details prefill correctly
- Admin tests for:
  - request list rendering
  - status transitions
  - reject action returning funds

## Open Decisions Resolved

- No automatic payout after time delay.
- Minimum withdrawal threshold is `¥100.00`.
- Custom amount is allowed once threshold is met.
- Saved default payout profile is required for good UX, but each request still requires explicit confirmation.
