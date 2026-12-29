# Security Specification — Canti della Comunità

## 1. Data Invariants
1. **Zero Self-Assigned Privileges**: A newly registering user in `/users/{uid}` may only register with `role == 'viewer'` (except the verified bootstrapped admin `donandreadotti@gmail.com`). Users can never modify their own `role` field.
2. **PII Isolation**: `/users/{uid}` contains `email`. Read (`get`) is restricted strictly to `isOwner(uid) || isAdmin()`. `list` is restricted strictly to `isAdmin()`.
3. **Official Repertoire Integrity**: Public visitors have read-only access to `/songs/{songId}` and `/meta/repertoire`. Only verified admins (or verified collaborators when `/meta/repertoire.allowDirectCollaboratorPublish == true`) may write `/songs/{songId}`.
4. **Proposal Lifecycle & Terminal State Locking**: Only verified collaborators or admins may create `/proposals/{proposalId}` with `status == 'pending'` and `authorUid == request.auth.uid`. Once a proposal reaches `'approved'` or `'rejected'`, non-admins cannot modify it.
5. **Immutable Audit Trail**: `/revisions/{revisionId}` can never be updated or deleted once created.
6. **PII-Free Shareable Setlists**: `/shared_setlists/{shareId}` allows direct `get` by ID without login, forbids `list` (no scraping), and accepts strictly `['title', 'notes', 'items', 'createdAt']` with bounded sizes so no personal data or oversized payloads can be stored.
7. **Temporal Integrity**: Every `createdAt` on create and `updatedAt` on update must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Admin Escalation on Create**: Non-admin user attempts `create /users/{myUid}` with `{ role: "admin" }`.
2. **Role Escalation on Update**: Collaborator attempts `update /users/{myUid}` changing `role` to `"admin"`.
3. **PII Cross-User Read**: Signed-in collaborator attempts `get /users/{otherUid}` to read another user's email.
4. **Shadow Field Injection on Song**: Admin attempts `create /songs/test-song` with extra ghost field `isOfficialHack: true`.
5. **Public Song Tampering**: Unauthenticated visitor or `viewer` attempts `update /songs/alleluja`.
6. **Email Spoofing Attack**: User with `email == "donandreadotti@gmail.com"` and `email_verified == false` attempts admin write.
7. **Proposal Identity Spoofing**: Collaborator attempts `create /proposals/p1` with `authorUid: "other-uid"`.
8. **Proposal Pre-Approval Shortcut**: Collaborator attempts `create /proposals/p2` with `status: "approved"`.
9. **Terminal State Re-Open**: Collaborator attempts `update /proposals/p3` when `existing().status == "rejected"`.
10. **Revision Log Tampering**: Admin attempts `delete /revisions/rev1` or `update /revisions/rev1`.
11. **Shared Setlist PII Smuggling / Oversize**: Visitor attempts `create /shared_setlists/s1` with extra `email: "a@b.c"` or `items.size() > 50` or invalid `shareId` (`"../../../bad"`).
12. **Timestamp Forgery**: User attempts `create /proposals/p4` with client-supplied `createdAt` not equal to `request.time`.
