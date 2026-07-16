ALTER TABLE users
  ADD COLUMN IF NOT EXISTS membership_override BOOLEAN;

COMMENT ON COLUMN users.membership_override IS
  'Admin override for membership status. NULL means derive from paid plan orders; TRUE/FALSE force member/non-member.';
