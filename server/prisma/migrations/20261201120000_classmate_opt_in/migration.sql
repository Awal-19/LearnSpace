-- Set classmate discovery opt-in (showInClassmates) default to false for privacy
ALTER TABLE "user_community_profiles"
  ALTER COLUMN "showInClassmates" SET DEFAULT false;
