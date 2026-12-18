# In-app notifications

**Status:** Local authenticated inbox; no push provider

## Events

The inbox stores three events: an incoming friend request, acceptance of a request, and a new direct message. Friend notifications are inserted in the same database transaction as the friend-request state change. A direct-message notification is inserted in the same transaction as the message and conversation timestamp update, and is addressed only to the other conversation participant. Repeating a still-pending request returns the existing request and does not create another notification. The acceptance transition is conditional so concurrent duplicate acceptance cannot create duplicate acceptance events.

Notification text contains no phone numbers, date of birth, or direct-message content. A direct-message event uses a generic title/body and does not store the chat body, sender ID, or conversation ID in its notification record. The API returns only the latest 50 rows, ordered newest first. A blocked or otherwise unauthorized message is rejected before a notification write; only a successfully persisted message triggers the event.

## API and authorization

- `GET /notifications` lists only the authenticated user's notifications.
- `POST /notifications/:id/read` changes read state only when the row belongs to the authenticated user; an unknown or foreign ID returns not found.
- `POST /notifications/read-all` marks the caller's unread rows and returns the number updated.

The mobile Settings screen opens the in-app inbox, which supports loading, retry, empty, read/unread, mark-one-read, and mark-all-read states. Push permissions and delivery are not configured; the UI identifies this as an in-app inbox.

## Storage and privacy

`Notification.userId` references `User` with `ON DELETE CASCADE`. The owner's data export includes their notification records. Account deletion removes them with the account. There is no remote push subscription token or notification payload delivery path.

## Verification

The local authenticated HTTP smoke covers request and acceptance events, direct-message recipient isolation and generic content, no event for a blocked send, duplicate request suppression, cross-account read denial, mark-all-read, and notification export. Social service tests assert notification payload excludes message text and targets only the recipient inside the same transaction, and that blocked pairs do not write one. The mobile inbox builds and passes TypeScript checks; authenticated visual review remains pending.
