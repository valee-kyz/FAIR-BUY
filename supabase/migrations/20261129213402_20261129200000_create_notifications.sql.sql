/*
# Create notifications table

1. New Tables
- `notifications`
  - `id` (uuid, primary key, default gen_random_uuid())
  - `user_id` (uuid, nullable, references `users(id)` on delete cascade) — null means the message is a broadcast to every member
  - `title` (text, not null) — short headline shown in the bell dropdown
  - `body` (text, not null) — full message content
  - `read_at` (timestamptz, nullable) — when this member marked the message as read; null = unread
  - `created_by_admin_id` (uuid, nullable, references `users(id)` on delete set null) — admin who sent it
  - `created_at` (timestamptz, default now())
2. Indexes
- `notifications_user_created_idx` on (`user_id`, `created_at` desc) so per-member and broadcast messages load newest-first.
3. Security
- Enable RLS on `notifications`.
- Grant SELECT + UPDATE (read_at only) + INSERT to `service_role` — the `api` edge function uses the service role and enforces admin checks itself.
- No anon/authenticated grants or policies: all access flows through the edge function (member sees own + broadcast messages; only ADMIN can send), so the table stays unreachable from the browser directly.
4. Notes
- Members "read" a broadcast by the edge function recording a per-user row copy on mark-read, keeping `read_at` per member without duplicating broadcast rows on send.
*/

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  read_at timestamptz,
  created_by_admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON notifications (user_id, created_at DESC);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE (read_at) ON notifications TO service_role;
