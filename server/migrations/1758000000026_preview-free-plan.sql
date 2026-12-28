-- An admin is always Pro, so the Free side of the app could not be seen on
-- the owner's own account. When set, services/entitlements.js getPlan
-- answers Free for this account; it is read for admins only.
ALTER TABLE users ADD COLUMN IF NOT EXISTS preview_free_plan BOOLEAN NOT NULL DEFAULT false;
