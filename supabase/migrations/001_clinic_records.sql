-- Single-clinic prototype aggregate. Direct writes are denied; compare-and-swap
-- goes through a membership-checked transaction. No raw audio is stored.
create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create table public.clinic_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id)
);
create table public.clinic_records (
  clinic_id uuid primary key references public.clinics(id),
  version bigint not null default 1,
  payload jsonb not null default '{"version":1,"patients":[],"drafts":[],"visits":[]}'::jsonb,
  constraint records_shape check (
    jsonb_typeof(payload->'patients')='array' and
    jsonb_typeof(payload->'drafts')='array' and
    jsonb_typeof(payload->'visits')='array'
  )
);
alter table public.clinics enable row level security;
alter table public.clinic_members enable row level security;
alter table public.clinic_records enable row level security;
revoke all on public.clinics,public.clinic_members,public.clinic_records from anon,authenticated;
grant select on public.clinics,public.clinic_members,public.clinic_records to authenticated;
create policy read_own_membership on public.clinic_members for select to authenticated using(user_id=auth.uid());
create policy read_member_clinic on public.clinics for select to authenticated using(exists(select 1 from public.clinic_members m where m.user_id=auth.uid() and m.clinic_id=clinics.id));
create policy read_clinic_records on public.clinic_records for select to authenticated using(exists(select 1 from public.clinic_members m where m.user_id=auth.uid() and m.clinic_id=clinic_records.clinic_id));

create or replace function public.save_clinic_records(p_clinic uuid,p_expected bigint,p_payload jsonb)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare old_row public.clinic_records%rowtype; item jsonb; existing jsonb; field jsonb; med jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.clinic_members where user_id=auth.uid() and clinic_id=p_clinic) then
    raise exception 'Clinic membership required' using errcode='42501';
  end if;
  select * into old_row from public.clinic_records where clinic_id=p_clinic for update;
  if not found then raise exception 'Clinic not initialized' using errcode='42501'; end if;
  if old_row.version<>p_expected then raise exception 'Concurrent update' using errcode='40001'; end if;
  if jsonb_typeof(p_payload->'patients') is distinct from 'array' or jsonb_typeof(p_payload->'drafts') is distinct from 'array' or jsonb_typeof(p_payload->'visits') is distinct from 'array' then
    raise exception 'Invalid records payload' using errcode='22023';
  end if;
  -- Existing visits cannot be edited or removed, even through direct RPC use.
  for existing in select value from jsonb_array_elements(old_row.payload->'visits') loop
    if not exists(select 1 from jsonb_array_elements(p_payload->'visits') v where v=existing) then
      raise exception 'Approved visits are immutable' using errcode='42501';
    end if;
  end loop;
  for item in select value from jsonb_array_elements(p_payload->'patients') loop
    if item->>'clinicId' is distinct from p_clinic::text then raise exception 'Patient clinic mismatch' using errcode='42501';end if;
  end loop;
  for item in select value from jsonb_array_elements(p_payload->'drafts') loop
    if item->>'clinicId' is distinct from p_clinic::text then raise exception 'Draft clinic mismatch' using errcode='42501';end if;
    select value into existing from jsonb_array_elements(old_row.payload->'drafts') d where d->>'id'=item->>'id';
    if existing is not null and item is distinct from existing and existing->>'doctorId' is distinct from auth.uid()::text then raise exception 'Draft belongs to another doctor' using errcode='42501';end if;
    if existing is null and item->>'doctorId' is distinct from auth.uid()::text then raise exception 'Draft author mismatch' using errcode='42501';end if;
  end loop;
  for item in select value from jsonb_array_elements(p_payload->'visits') loop
    if item->>'clinicId' is distinct from p_clinic::text then raise exception 'Visit clinic mismatch' using errcode='42501';end if;
    if not exists(select 1 from jsonb_array_elements(old_row.payload->'visits') v where v=item) then
      if exists(select 1 from jsonb_array_elements(old_row.payload->'visits') v where v->>'id'=item->>'id' or v->>'draftId'=item->>'draftId') then raise exception 'Duplicate visit' using errcode='23505';end if;
      if item->>'doctorId' is distinct from auth.uid()::text or item->>'status' is distinct from 'approved' or item->>'reviewComplete' is distinct from 'true' or item->>'unknownsAcknowledged' is distinct from 'true' or nullif(item->>'consentId','') is null then raise exception 'Doctor review required' using errcode='42501';end if;
      for field in select value from jsonb_each(item->'fields') loop
        if field->>'review' is distinct from 'confirmed' or jsonb_array_length(field->'flags')<>0 then raise exception 'Field review required' using errcode='42501';end if;
      end loop;
      for med in select value from jsonb_array_elements(item->'medications') loop
        if med->>'confirmed' is distinct from 'true' then raise exception 'Medication review required' using errcode='42501';end if;
      end loop;
      if jsonb_array_length(item->'captureGaps')>0 and (item->>'gapsAcknowledged' is distinct from 'true' or nullif(trim(item->>'gapResolution'),'') is null) then raise exception 'Audio gap correction required' using errcode='42501';end if;
    end if;
  end loop;
  update public.clinic_records set payload=p_payload,version=version+1 where clinic_id=p_clinic;
end;
$$;
revoke all on function public.save_clinic_records(uuid,bigint,jsonb) from public,anon;
grant execute on function public.save_clinic_records(uuid,bigint,jsonb) to authenticated;
