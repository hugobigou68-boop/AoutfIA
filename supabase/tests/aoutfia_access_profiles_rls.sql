begin;
select plan(8);

select ok(
  not has_table_privilege('anon', 'public.aoutfia_access_profiles', 'select'),
  'anon cannot select access profiles'
);
select ok(
  not has_table_privilege('anon', 'public.aoutfia_access_profiles', 'insert,update,delete'),
  'anon cannot mutate access profiles'
);
select ok(
  not has_table_privilege('authenticated', 'public.aoutfia_access_profiles', 'select'),
  'authenticated cannot select access profiles directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.aoutfia_access_profiles', 'insert,update,delete'),
  'authenticated cannot mutate access profiles'
);

set local role anon;
select throws_ok(
  $$select * from public.aoutfia_access_profiles$$,
  '42501',
  null,
  'anon cannot read access profiles'
);

set local role authenticated;
select throws_ok(
  $$select * from public.aoutfia_access_profiles$$,
  '42501',
  null,
  'authenticated cannot read access profiles'
);
select throws_ok(
  $$update public.aoutfia_access_profiles set status = 'approved'$$,
  '42501',
  null,
  'authenticated cannot approve themselves'
);
select throws_ok(
  $$insert into public.aoutfia_access_profiles (user_id, email) values (gen_random_uuid(), 'test@example.invalid')$$,
  '42501',
  null,
  'authenticated cannot create access profiles'
);

select * from finish();
rollback;
