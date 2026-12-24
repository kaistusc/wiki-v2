BEGIN;
UPDATE pages SET "publishStartDate"=coalesce("publishStartDate",''),"publishEndDate"=coalesce("publishEndDate",'')
 WHERE "publishStartDate" IS NULL OR "publishEndDate" IS NULL;
UPDATE "pageHistory" SET "publishStartDate"=coalesce("publishStartDate",''),"publishEndDate"=coalesce("publishEndDate",'')
 WHERE "publishStartDate" IS NULL OR "publishEndDate" IS NULL;
COMMIT;
