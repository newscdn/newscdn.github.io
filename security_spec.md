# Security Specification — NewsCDN Short Link Manager

## 1. Data Invariants
1. **Owner-Only Dashboard Access**: Only an authenticated user with verified email `ujanganusholeh@gmail.com` (`request.auth.token.email_verified == true`) may read, list, create, update, or delete documents in `/links/{linkId}` and `/settings/{settingId}`, or write to `/redirects/{redirectId}`.
2. **Identity Integrity & Immutability**: Every document's `ownerId` must equal `request.auth.uid` on creation and cannot be changed on update. `createdAt` on `/links/{linkId}` is immutable and must equal `request.time` on creation.
3. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time` (server timestamp).
4. **PII Isolation & Query Scraping Prevention**:
   - `/links` and `/settings` are completely unreadable to non-owners.
   - `/redirects/{redirectId}` contains zero PII (no email, phone, address, or private notes), disables `allow list` completely (`allow list: if false;`), and allows single-document `get` ONLY when `active == true` (or when requested by the verified owner).
5. **Strict Schema & Path Hardening**: All document IDs (`linkId`, `settingId`, `redirectId`) must match `^[a-zA-Z0-9_\-]+$` (<= 128 chars). Every string field has strict `.size()` bounds and URL fields match `^https?://.+`. Shadow keys are rejected via `hasAll` / `hasOnly` and `affectedKeys().hasOnly(...)`.
6. **Relational Sync (`existsAfter`)**: Creating or updating `/redirects/{redirectId}` requires the parent `/links/{linkId}` to exist after the batch completes (`existsAfter`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated List Links**: Anonymous/unauthenticated user executes `getDocs(collection(db, 'links'))`.
2. **Other Verified User Reads Owner Links**: Verified user `attacker@gmail.com` executes `getDoc(doc(db, 'links', 'lnk-1'))`.
3. **Unverified Email Spoof Attack**: User with `email: 'ujanganusholeh@gmail.com'` and `email_verified: false` tries to create `/links/lnk-spoof`.
4. **Owner ID Hijack on Create**: Verified owner tries to write `ownerId: 'someone-else'` instead of `request.auth.uid`.
5. **Shadow Key Injection (Create)**: Verified owner creates `/links/lnk-shadow` with an extra field `{ isAdmin: true }`.
6. **Shadow Key Injection (Update)**: Verified owner updates `/links/lnk-1` adding `{ extraNote: 'hack' }`.
7. **Immutable `createdAt` Tampering**: Verified owner tries to update `createdAt` or supply a client-side `createdAt` not equal to `request.time`.
8. **Type Poisoning on Update**: Verified owner updates `delaySeconds` to a string `"5"` or `active` to `1`.
9. **Resource Exhaustion (1MB String)**: Verified owner creates `/links/lnk-big` with a 5,000-char `title` (exceeding `200`).
10. **Path Variable Poisoning**: Attacker/owner tries to write `/links/invalid.id.with.dots` or 200-char document ID.
11. **Public Scrape of Redirects (`allow list`)**: Public visitor runs `getDocs(collection(db, 'redirects'))`.
12. **Public Read of Inactive Redirect**: Public visitor calls `getDoc(doc(db, 'redirects', 'inactiveSlugId'))` where `active == false`, or creates an orphaned redirect with nonexistent `linkId`.
