/**
 * Security Rule Verification Scenarios (Conceptual / Emulator Test Suite)
 * Matches the "Dirty Dozen" adversarial payloads in security_spec.md.
 */
export const DIRTY_DOZEN_TEST_CASES = [
  { id: 1, name: 'Unauthenticated list on /links', expectDenied: true },
  { id: 2, name: 'Non-owner verified Gmail get on /links/{id}', expectDenied: true },
  { id: 3, name: 'Unverified email spoof (email_verified: false)', expectDenied: true },
  { id: 4, name: 'Mismatched ownerId on create', expectDenied: true },
  { id: 5, name: 'Shadow field injection on /links create', expectDenied: true },
  { id: 6, name: 'Shadow field injection on /links update', expectDenied: true },
  { id: 7, name: 'Client-forged createdAt / mutating createdAt on update', expectDenied: true },
  { id: 8, name: 'Value poisoning (wrong type for delaySeconds / active)', expectDenied: true },
  { id: 9, name: 'Oversized string payload (Denial of Wallet)', expectDenied: true },
  { id: 10, name: 'Invalid document ID path variable', expectDenied: true },
  { id: 11, name: 'Public list query on /redirects', expectDenied: true },
  { id: 12, name: 'Public get on inactive redirect or orphaned redirect create', expectDenied: true },
] as const;
