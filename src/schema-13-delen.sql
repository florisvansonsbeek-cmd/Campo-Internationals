-- Monday, every step its own arrows and lock: the steps are kept per part (koers, binnen, verdelen, pakbon, exact), the
-- locks of the other parts in weken.sloten (Verdelen keeps weken.slot_op). A delivery Jan adds himself at Binnen is
-- marked with who added it, so taking it back can remove it again.
ALTER TABLE verdeel_stappen ADD COLUMN IF NOT EXISTS deel text NOT NULL DEFAULT 'verdelen';
ALTER TABLE verdeel_stappen DROP CONSTRAINT IF EXISTS verdeel_stappen_deel;
ALTER TABLE verdeel_stappen ADD CONSTRAINT verdeel_stappen_deel CHECK (deel IN ('koers','binnen','verdelen','pakbon','exact'));
CREATE INDEX IF NOT EXISTS verdeel_stappen_per_deel ON verdeel_stappen (maandag, deel, id);
ALTER TABLE weken ADD COLUMN IF NOT EXISTS sloten jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE partijen ADD COLUMN IF NOT EXISTS door text;
