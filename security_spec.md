# Bhavesh AI Firestore Security Specification

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and is accessible **only** by the verified authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Users cannot list or read other users' profiles (PII isolation), settings, conversations, pinned Google Drive files, or Smart Memory items.
3. Immutable ownership and temporal invariants (`uid`/`userId`, `id`, `source`, `createdAt`) cannot be reassigned after creation; `createdAt`/`updatedAt` must equal `request.time`.
4. All strings enforce strict `.size()` boundaries, enums restrict option values (`category` in `['projects', 'preferences', 'tasks', 'reminders', 'notes']`, `voiceName` in `['Zephyr', 'Puck', 'Kore', 'Aoede', 'Charon', 'Fenrir']`), integers are bounded (`lowBatteryThreshold` 5..50), IDs match `^[a-zA-Z0-9_-]+$`, and shadow/ghost keys are blocked via `hasOnly()`.

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/userA` or `/users/userA/memories/m1`.
2. Cross-user `get` on `/users/userB/conversations/entry1` or `/users/userB/memories/m1` while signed in as `userA`.
3. Cross-user `list` on `/users/userB/memories` while signed in as `userA`.
4. Unverified email write (`email_verified: false`) on `/users/userA/memories/m1`.
5. Identity spoofing on create: `/users/userA/memories/m1` with `userId: "userB"`.
6. Ghost/shadow field injection on create: `/users/userA/memories/m1` with extra key `isAdmin: true`.
7. Ghost/shadow field injection on update: updating `/users/userA/settings/preferences` with `extraFlag: true`.
8. Oversized ID injection (`1500`-char `{memoryId}`) on `/users/userA/memories/{id}`.
9. Oversized string denial-of-wallet payload (`content` > 1000 chars) on memory create.
10. Client-forged timestamp (`createdAt` != `request.time` or `updatedAt` != `request.time`) on create/update.
11. Mutating immutable `userId`, `source`, or `createdAt` during an update on `/users/userA/memories/m1`.
12. Invalid enum or out-of-range value (`category: "secrets"`, `voiceName: "Fake"`, or `lowBatteryThreshold: 200`) on memory/settings write.
