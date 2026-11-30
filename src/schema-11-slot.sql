-- Monday, the hand-out: the lock on top of Verdelen. Closed, nothing in the hand-out of that week moves any more: not by
-- Jan, not by the desk's own proposal. Open (empty) Jan changes it again. Approving slips closes it.
ALTER TABLE weken ADD COLUMN slot_op timestamptz, ADD COLUMN slot_door text;
-- weeks with approved slips start closed
UPDATE weken w SET slot_op = now(), slot_door = 'desk'
  WHERE EXISTS (SELECT 1 FROM pakbonnen s WHERE s.maandag = w.maandag AND s.status = 'akkoord');
