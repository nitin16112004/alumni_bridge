# Hardening schema migration

The upgrade adds:

- `User.approvalStatus` (`pending`, `approved`, or `rejected`) while retaining
  `isApproved`.
- `College.isEmailVerified`.
- `Event.organizerModel` using `refPath` (`User` or `College`).
- `Conversation.participantKey`, a sorted two-user key with a sparse unique index.
- `MentorshipRequest.activeKey`, present only for pending/accepted requests.
- OTP attempt, resend, TTL, and unique email/purpose constraints.
- bounded field validators and query indexes for messages, mentors, events,
  jobs, discussions, users, and notifications.

Production disables automatic index creation by default. Before the first
production deployment:

1. Take a verified MongoDB backup or snapshot.
2. Run the script against a staging clone first.
3. Resolve any duplicate conversation participant pairs reported by the script,
   preserving messages under the canonical conversation.
4. Resolve any duplicate pending/accepted mentorship pairs, keeping the valid
   current request. Rejected historical requests may remain.
5. Run:

   ```bash
   CONFIRM_HARDENING_MIGRATION=1 npm run migrate:hardening
   ```

The script backfills compatible defaults, removes only stale duplicate OTP
records, and creates declared indexes without dropping unrelated indexes. It
aborts before writing conversation or mentorship keys when active duplicates
need a product decision.

Rejected users are retained with `approvalStatus: rejected` and
`isApproved: false`. They cannot use approved-user features or register the same
email again; a college/admin must deliberately return them to `pending` if
resubmission is approved.
