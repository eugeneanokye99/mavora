# Administration & Hardening Test Plan (P10)

Manual verification plan for staff administration, roles/permissions, settings, audit trail, notifications, and final hardening checks.

## Preconditions

- Local Prisma Postgres is running (`npx prisma dev --name mavora --detach`).
- Schema is applied (`npx prisma db push` or migrations) and seed data is loaded (`npm run db:seed`).
- App is running locally (`npm run dev` / `npx next dev --port 3000`).
- Test password for seeded users: `Password123!`.

## Seeded accounts (smoke)

- `owner@mavora.test` (Owner)
- `manager@mavora.test` (Manager)
- `admin@mavora.test` (Administrator)
- `pharmacist@mavora.test` (Pharmacist)
- `cashier@mavora.test` (Cashier)

## 1. Staff administration

1. Sign in as `admin@mavora.test`.
2. Open **Administration > Staff**.
3. Confirm seeded staff are listed with role, status, and last-login columns.
4. Click **New staff account**.
5. Create a staff member (unique email/staff number), assign at least one role, set an initial password (10+ chars).
6. Confirm redirect to staff detail with “Staff account created” notice and audit entry exists.
7. Edit the staff member (name/phone/job title/roles) and save.
8. Confirm “Staff account updated” notice and values persist.
9. Reset password for the staff member; confirm success notice.
10. Sign in as the new staff member in a private window using the new password; confirm access matches assigned role.
11. As admin, deactivate the new staff member; confirm status becomes inactive and active sessions are revoked (private window requires sign-in again / cannot access protected pages).
12. Reactivate the account and confirm sign-in works.
13. Negative checks:
    - Try creating duplicate email/staff number -> user-safe error.
    - Try deactivating your own admin account -> blocked with clear message.
    - Try submitting empty/invalid required fields -> inline validation.

## 2. Roles & permissions

1. As admin/owner, open **Administration > Roles & permissions**.
2. Confirm system roles are visible with permission counts and assigned-user counts.
3. Create a custom role with selected permissions.
4. Assign the custom role to a staff account.
5. Sign in as that staff account and confirm navigation/actions match permissions (page access denied where not permitted; allowed actions work).
6. Edit an existing role’s permissions/description and save.
7. Confirm updated permissions take effect for users with that role (re-login/refresh as needed).
8. Confirm system role keys remain stable (no broken role assignment) after edits.
9. Negative checks:
    - Duplicate role name -> user-safe error.
    - User without `role:manage` cannot access `/roles` (403/forbidden page).

## 3. Settings

1. Open **Administration > Settings** as admin/owner.
2. Update pharmacy profile fields (name, phone, address, digital address, receipt footer, timezone/currency defaults where present).
3. Save and confirm “Settings saved” notice.
4. Reload page and confirm values persist.
5. Confirm a read-only user (`settings:read` without `settings:manage`, if present) can view but cannot save changes.
6. Negative checks:
    - Invalid email/tax/expiry values show validation errors.

## 4. Audit trail

1. Open **Administration > Audit trail**.
2. Confirm recent actions appear (staff create/update/password reset/activate/deactivate, role changes, settings update).
3. Verify columns show time, actor, action, entity, summary.
4. Use filters/search (actor/action/entity/text/date if available) and confirm results narrow correctly.
5. Open pagination (if enough rows) and confirm navigation works.
6. Confirm audit records are read-only (no edit/delete controls).

## 5. Notifications

1. Open **Administration > Notifications**.
2. Click **Refresh alerts**.
3. Confirm alerts are generated from live data when conditions exist:
    - low/out-of-stock/reorder-risk products
    - expired batches / batches expiring within 90 days
    - outstanding credit sales
4. Confirm empty state is clear when no alerts exist.
5. Mark one notification as read; confirm unread count decreases.
6. Use **Mark all read**; confirm list/status updates.
7. Resolve a condition (e.g. adjust stock / settle credit in a test flow) then refresh alerts; confirm stale alert clears or is marked read per implementation.

## 6. Permission / hardening checks

1. Confirm direct URL access is protected:
   - `/staff`, `/roles`, `/settings`, `/audit`, `/notifications` require appropriate permissions.
   - actions reject users without permission (no silent success).
2. Confirm navigation only shows items the signed-in user can access.
3. Confirm mobile layout:
   - sidebar/sheet nav works
   - tables/lists scroll or stack cleanly
   - forms/buttons usable on small screens.
4. Confirm empty/loading/error states on new admin pages (no crashes on empty DB sections).
5. Confirm no public sign-up path exists; staff creation is admin-only.

## 7. Smoke regression (existing flows)

1. POS sale (cash) completes and receipt/sale detail loads.
2. Prescription create/verify/dispense flow still works.
3. Inventory receive/adjust/count pages load; adjustment/count actions submit.
4. Returns/finance pages load and key actions still enforce permissions.
5. Reports pages render and CSV export endpoints require permission.

## Evidence to capture

- Screenshots/notes for staff create/reset/deactivate, role edit, settings save, audit entries, notifications refresh/read.
- Any blocked flow, permission leak, or data mismatch with exact reproduction steps.
