-- Monday, the hand-out: every change Jan makes in Verdelen is a step he can take back (the arrow ←) and do again (→).
-- A step keeps only the rows it changed, as they were before and as they were after.
CREATE TABLE verdeel_stappen (
  id        serial PRIMARY KEY,
  maandag   date NOT NULL REFERENCES weken ON DELETE CASCADE,
  wat       text NOT NULL,                 -- what Jan did, in a few words (on the arrows and in the message)
  voor      jsonb NOT NULL,                -- the rows this step changed, as they were before it
  na        jsonb NOT NULL,                -- and as they were after it
  door      text,
  op        timestamptz NOT NULL DEFAULT now(),
  terug_op  timestamptz                    -- set while the step is taken back; → does it again
);
CREATE INDEX verdeel_stappen_week ON verdeel_stappen (maandag, id);
