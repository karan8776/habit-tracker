-- CreateTable
CREATE TABLE "sync_tombstones" (
    "user_id" UUID NOT NULL,
    "collection" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "deleted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_tombstones_pkey" PRIMARY KEY ("user_id","collection","key")
);

-- CreateIndex
CREATE INDEX "sync_tombstones_user_id_deleted_at_idx" ON "sync_tombstones"("user_id", "deleted_at");

-- AddForeignKey
ALTER TABLE "sync_tombstones" ADD CONSTRAINT "sync_tombstones_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Full offline-first sync: every delete from a synced table leaves a tombstone, so
-- `GET /sync/pull` can tell devices to remove the record. Triggers, not app code, so cascades
-- (a habit's check-ins, a space's cues) and imports are recorded too. The key is the record's sync
-- key (`syncKeys` in @habit/shared); TG_ARGV[0] is the collection name the API uses.

CREATE FUNCTION sync_key(collection TEXT, r JSONB) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE collection
    WHEN 'entries' THEN (r->>'habit_id') || ':' || (r->>'date')
    WHEN 'reviews' THEN r->>'week_start'
    WHEN 'periodicReviews' THEN (r->>'kind') || ':' || (r->>'period')
    WHEN 'contracts' THEN r->>'habit_id'
    ELSE r->>'id'
  END
$$;

CREATE FUNCTION sync_record_deletion() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  -- Skipped when the whole account is being deleted (its tombstones would go with it anyway).
  IF EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id) THEN
    INSERT INTO sync_tombstones (user_id, collection, key, deleted_at)
    VALUES (OLD.user_id, TG_ARGV[0], sync_key(TG_ARGV[0], to_jsonb(OLD)), clock_timestamp())
    ON CONFLICT (user_id, collection, key) DO UPDATE SET deleted_at = EXCLUDED.deleted_at;
  END IF;
  RETURN OLD;
END
$$;

-- A record created again (same key) is live: its tombstone goes.
CREATE FUNCTION sync_record_creation() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM sync_tombstones
  WHERE user_id = NEW.user_id
    AND collection = TG_ARGV[0]
    AND key = sync_key(TG_ARGV[0], to_jsonb(NEW));
  RETURN NEW;
END
$$;

DO $$
DECLARE
  synced CONSTANT TEXT[][] := ARRAY[
    ['identities', 'identities'],
    ['habits', 'habits'],
    ['habit_entries', 'entries'],
    ['obstacle_plans', 'plans'],
    ['slip_ups', 'slipUps'],
    ['weekly_reviews', 'reviews'],
    ['periodic_reviews', 'periodicReviews'],
    ['scorecard_items', 'scorecard'],
    ['habit_contracts', 'contracts'],
    ['environment_spaces', 'spaces'],
    ['environment_cues', 'cues']
  ];
  i INT;
BEGIN
  FOR i IN 1 .. array_length(synced, 1) LOOP
    EXECUTE format(
      'CREATE TRIGGER %I AFTER DELETE ON %I FOR EACH ROW EXECUTE FUNCTION sync_record_deletion(%L)',
      synced[i][1] || '_sync_deleted', synced[i][1], synced[i][2]);
    EXECUTE format(
      'CREATE TRIGGER %I AFTER INSERT ON %I FOR EACH ROW EXECUTE FUNCTION sync_record_creation(%L)',
      synced[i][1] || '_sync_created', synced[i][1], synced[i][2]);
  END LOOP;
END
$$;

-- Pulls read changes by `updated_at`: the check-ins are the one long list.
CREATE INDEX "habit_entries_user_id_updated_at_idx" ON "habit_entries"("user_id", "updated_at");
