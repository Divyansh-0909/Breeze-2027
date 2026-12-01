-- Trim surrounding whitespace on existing event names before enforcing uniqueness.
UPDATE "EventItem"
SET "event_name" = btrim("event_name")
WHERE "event_name" <> btrim("event_name");

-- Enforce uniqueness matching Prisma @unique on EventItem.event_name, plus case-insensitive trimmed uniqueness.
CREATE UNIQUE INDEX IF NOT EXISTS "EventItem_event_name_key" ON "EventItem"("event_name");
CREATE UNIQUE INDEX IF NOT EXISTS "EventItem_event_name_normalized_key" ON "EventItem"(lower(btrim("event_name")));
