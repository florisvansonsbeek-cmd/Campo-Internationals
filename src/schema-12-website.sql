-- The website: a request for the price list comes in as a lead for Jan (bron website), with the language it was asked in.
ALTER TABLE kansen DROP CONSTRAINT IF EXISTS kansen_bron_check;
ALTER TABLE kansen ADD CONSTRAINT kansen_bron_check CHECK (bron IN ('jan','demo','desk','website'));
ALTER TABLE kansen ADD COLUMN IF NOT EXISTS taal text;
