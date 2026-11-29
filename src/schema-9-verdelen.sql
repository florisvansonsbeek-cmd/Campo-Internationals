-- Monday, the hand-out in Jan's own order, with his own customers and his own lines.

-- when a customer got this line: a line Jan drags to a customer joins at the end of that customer's row, and the
-- other lines stay where they were
ALTER TABLE verdeling ADD COLUMN sinds timestamptz NOT NULL DEFAULT clock_timestamp();

-- customers Jan put in the hand-out himself, before giving them anything
CREATE TABLE week_klanten (
  maandag   date NOT NULL REFERENCES weken ON DELETE CASCADE,
  klant_id  int  NOT NULL REFERENCES klanten ON DELETE CASCADE,
  door      text,
  op        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (maandag, klant_id)
);

-- a line Jan added to a shipment himself (the papers were read wrong, or something extra came along): who added it
ALTER TABLE partij_regels ADD COLUMN door text;
