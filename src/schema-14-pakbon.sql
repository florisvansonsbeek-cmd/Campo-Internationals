-- The packing slip in Jan's own layout (4 December 2026). Like Jan's slip, every packing slip carries an order number
-- of its own: given once, when the slip is made, and kept when it is reopened and approved again. The slips made before
-- get one too, in the order they were made.
CREATE SEQUENCE IF NOT EXISTS ordernummers START WITH 200001;
ALTER TABLE pakbonnen ADD COLUMN IF NOT EXISTS ordernummer text;
UPDATE pakbonnen p SET ordernummer = x.n::text
  FROM (SELECT id, 200000 + row_number() OVER (ORDER BY datum, nummer, id) AS n FROM pakbonnen) x
  WHERE x.id = p.id AND p.ordernummer IS NULL;
SELECT setval('ordernummers', (SELECT greatest(200001, coalesce(max(ordernummer::bigint), 200000) + 1) FROM pakbonnen), false);
ALTER TABLE pakbonnen ALTER COLUMN ordernummer SET DEFAULT nextval('ordernummers')::text;
ALTER TABLE pakbonnen ALTER COLUMN ordernummer SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS pakbonnen_ordernummer_uk ON pakbonnen (ordernummer);

-- Campo's details as they stand on Jan's own packing slip. Only where the desk still had its example, the old wrong VAT
-- number or nothing at all: whatever Floris or Jan filled in themselves stays.
UPDATE instellingen SET waarde = waarde
  || CASE WHEN coalesce(waarde->>'pp_b', '') IN ('', 'NL-1234567') THEN '{"pp_b": "NL-4715 35486"}'::jsonb ELSE '{}'::jsonb END
  || CASE WHEN coalesce(waarde->>'btw', '') IN ('', 'NL007654194B01') THEN '{"btw": "NL827328874B01"}'::jsonb ELSE '{}'::jsonb END
  || CASE WHEN coalesce(waarde->>'iban', '') = '' THEN '{"iban": "NL55RABO0300001150"}'::jsonb ELSE '{}'::jsonb END
  || CASE WHEN coalesce(waarde->>'bic', '') = '' THEN '{"bic": "RABONL2U"}'::jsonb ELSE '{}'::jsonb END
  || CASE WHEN coalesce(waarde->>'bank', '') = '' THEN '{"bank": "0300001150"}'::jsonb ELSE '{}'::jsonb END
  || CASE WHEN coalesce(waarde->>'fax', '') = '' THEN '{"fax": "+31105217594"}'::jsonb ELSE '{}'::jsonb END
  || CASE WHEN coalesce(waarde->>'website', '') = '' THEN '{"website": "www.campointernational.nl"}'::jsonb ELSE '{}'::jsonb END
  || CASE WHEN coalesce(waarde->>'telefoon', '') IN ('', '+31 (0)10 433 7640') THEN '{"telefoon": "+31104337640"}'::jsonb ELSE '{}'::jsonb END
  WHERE sleutel = 'bedrijf';
