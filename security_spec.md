# Firestore Security Specification — Tantra-Nous

## 1. Data Invariants
1. **Default Deny**: No path is readable or writable unless explicitly matched and verified.
2. **Owner Isolation & PII Containment**: Every `/users/{userId}` document and subcollection (`/workspace/{docId}`, `/days/{dayKey}`) is accessible ONLY to the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`), with no blanket `isSignedIn()` reads or lists.
3. **Master Gate**: Subcollection writes under `/users/{userId}` verify parent `/users/{userId}` exists (or is created in the same atomic batch via `existsAfter`/`getAfter`) and belongs to `request.auth.uid`.
4. **Immutable Ownership & Temporal Integrity**: `uid`, `ownerId`, `docType`, `dayKey`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Strict Schema & Bounds**: Unknown ("ghost") keys are rejected on both `create` (`hasAll` + `hasOnly`) and `update` (`affectedKeys().hasOnly(...)`). All strings, maps, and arrays have strict type and `.size()` caps.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/u1`.
2. Unauthenticated write to `/users/u1/workspace/core`.
3. Unverified email token (`email_verified: false`) writing `/users/u1`.
4. Cross-user read (`u2` reading `/users/u1/workspace/core`).
5. Cross-user write (`u2` creating `/users/u1/days/2026-11-30` with `ownerId: "u1"`).
6. Identity spoofing (`u1` creating `/users/u1/workspace/core` with `ownerId: "u2"`).
7. Ghost/shadow field injection (`isAdmin: true` added to `/users/u1` or `/users/u1/workspace/core`).
8. Invalid path ID poisoning (`/users/u1/workspace/../../etc` or 200-char ID).
9. Invalid `docType` mismatch (`/users/u1/workspace/core` with `docType: "plan"` or `"evil"`).
10. Invalid `dayKey` format (`/users/u1/days/not-a-date`).
11. Client-forged timestamp (`createdAt` or `updatedAt` not matching `request.time`, or mutating `createdAt` on update).
12. Array/map overflow (`blocksHome` list > 60 items, or `blocksHome[0]` is a non-map primitive, or `displayName` > 80 chars).
