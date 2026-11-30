ALTER TABLE "WarehouseRuntime" ADD COLUMN "replayFloorSeq" INTEGER;
ALTER TABLE "WarehouseRuntime" ADD CONSTRAINT "runtime_replay_floor_range"
  CHECK ("replayFloorSeq" IS NULL OR ("replayFloorSeq" > 0 AND "replayFloorSeq" <= seq));

-- Keep shared events append-only. Only a demo frame strictly before an already
-- established floor may be deleted; frames are never updatable.
CREATE FUNCTION guard_replay_frame_write() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND ((OLD."spaceId" = '10000000-0000-4000-8000-000000000001' AND OLD."warehouseId" = '20000000-0000-4000-8000-000000000001')
      OR (OLD."spaceId" = '10000000-0000-4000-8000-000000000002' AND OLD."warehouseId" = '20000000-0000-4000-8000-000000000002'))
    AND EXISTS (SELECT 1 FROM "WarehouseRuntime" r WHERE r."spaceId" = OLD."spaceId" AND r."warehouseId" = OLD."warehouseId"
      AND OLD.seq < r."replayFloorSeq")
  THEN RETURN OLD;
  END IF;
  RAISE EXCEPTION 'replay frames are immutable within the retained segment';
END $$;
DROP TRIGGER warehouse_replay_frame_immutable ON "WarehouseReplayFrame";
CREATE TRIGGER warehouse_replay_frame_immutable BEFORE UPDATE OR DELETE ON "WarehouseReplayFrame"
  FOR EACH ROW EXECUTE FUNCTION guard_replay_frame_write();
