-- Someone who deleted their account. Their entry stays without a name, so that
-- staff can see that somebody has gone, and is never offered as one to bring back.
alter table members add column erased_at timestamptz;
update members set erased_at = coalesce(left_at, now()) where status = 'left' and user_id is null and name = 'Deleted account';
