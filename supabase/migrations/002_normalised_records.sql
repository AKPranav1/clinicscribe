-- Normalised clinic storage: one row per patient, draft and visit.
--
-- Replaces the single clinic_records JSON aggregate from 001. Writes send only
-- the rows that changed, approved visits are insert-only, and RLS applies per
-- row (drafts are visible only to their author). A clinic-level version
-- number keeps compare-and-swap semantics for the application's transactions.
-- Payloads keep the application's JSON shape; key columns are checked
-- against them. No raw audio is stored.

alter table public.clinics
  add column if not exists records_version bigint not null default 1;

create table public.clinic_patients (
  id text primary key,
  clinic_id uuid not null references public.clinics(id),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  constraint patient_matches check (
    payload->>'id' = id and payload->>'clinicId' = clinic_id::text
  )
);
create index clinic_patients_clinic on public.clinic_patients(clinic_id);

create table public.clinic_drafts (
  id text primary key,
  clinic_id uuid not null references public.clinics(id),
  doctor_id uuid not null references auth.users(id),
  patient_id text not null references public.clinic_patients(id),
  status text not null check (status in ('draft', 'approved')),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  constraint draft_matches check (
    payload->>'id' = id and
    payload->>'clinicId' = clinic_id::text and
    payload->>'doctorId' = doctor_id::text and
    payload->>'patientId' = patient_id and
    payload->>'status' = status
  )
);
create index clinic_drafts_owner on public.clinic_drafts(clinic_id, doctor_id);

create table public.clinic_visits (
  id text primary key,
  clinic_id uuid not null references public.clinics(id),
  patient_id text not null references public.clinic_patients(id),
  draft_id text not null unique references public.clinic_drafts(id),
  amends_visit_id text references public.clinic_visits(id),
  approved_at timestamptz not null,
  payload jsonb not null,
  constraint visit_matches check (
    payload->>'id' = id and
    payload->>'clinicId' = clinic_id::text and
    payload->>'patientId' = patient_id and
    payload->>'draftId' = draft_id and
    payload->>'amendsVisitId' is not distinct from amends_visit_id
  )
);
create index clinic_visits_patient on public.clinic_visits(clinic_id, patient_id);
-- A visit can be amended once; later corrections amend the amendment.
create unique index clinic_visits_one_amendment
  on public.clinic_visits(amends_visit_id) where amends_visit_id is not null;

alter table public.clinic_patients enable row level security;
alter table public.clinic_drafts enable row level security;
alter table public.clinic_visits enable row level security;
revoke all on public.clinic_patients, public.clinic_drafts, public.clinic_visits
  from anon, authenticated;
grant select on public.clinic_patients, public.clinic_drafts, public.clinic_visits
  to authenticated;

create policy read_clinic_patients on public.clinic_patients for select
  to authenticated using (exists (
    select 1 from public.clinic_members m
    where m.user_id = auth.uid() and m.clinic_id = clinic_patients.clinic_id));
create policy read_own_drafts on public.clinic_drafts for select
  to authenticated using (doctor_id = auth.uid() and exists (
    select 1 from public.clinic_members m
    where m.user_id = auth.uid() and m.clinic_id = clinic_drafts.clinic_id));
create policy read_clinic_visits on public.clinic_visits for select
  to authenticated using (exists (
    select 1 from public.clinic_members m
    where m.user_id = auth.uid() and m.clinic_id = clinic_visits.clinic_id));

-- Applies one application transaction: changed patients and drafts, and newly
-- approved visits. Returns the new clinic version.
create or replace function public.save_clinic_changes(
  p_clinic uuid,
  p_expected bigint,
  p_patients jsonb,
  p_drafts jsonb,
  p_visits jsonb
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  current_version bigint;
  item jsonb;
  existing jsonb;
  field jsonb;
  med jsonb;
  affected int;
begin
  if auth.uid() is null or not exists (
    select 1 from public.clinic_members
    where user_id = auth.uid() and clinic_id = p_clinic
  ) then
    raise exception 'Clinic membership required' using errcode = '42501';
  end if;
  select records_version into current_version
    from public.clinics where id = p_clinic for update;
  if not found then
    raise exception 'Clinic not found' using errcode = '42501';
  end if;
  if current_version <> p_expected then
    raise exception 'Concurrent update' using errcode = '40001';
  end if;
  if jsonb_typeof(coalesce(p_patients, '[]')) <> 'array'
    or jsonb_typeof(coalesce(p_drafts, '[]')) <> 'array'
    or jsonb_typeof(coalesce(p_visits, '[]')) <> 'array' then
    raise exception 'Invalid change set' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_patients, '[]')) loop
    if item->>'clinicId' is distinct from p_clinic::text then
      raise exception 'Patient clinic mismatch' using errcode = '42501';
    end if;
    insert into public.clinic_patients as t (id, clinic_id, payload)
      values (item->>'id', p_clinic, item)
      on conflict (id) do update set payload = excluded.payload, updated_at = now()
      where t.clinic_id = p_clinic;
    get diagnostics affected = row_count;
    if affected = 0 then
      raise exception 'Patient belongs to another clinic' using errcode = '42501';
    end if;
  end loop;

  for item in select value from jsonb_array_elements(coalesce(p_drafts, '[]')) loop
    if item->>'clinicId' is distinct from p_clinic::text then
      raise exception 'Draft clinic mismatch' using errcode = '42501';
    end if;
    if item->>'doctorId' is distinct from auth.uid()::text then
      raise exception 'Draft author mismatch' using errcode = '42501';
    end if;
    select payload into existing from public.clinic_drafts where id = item->>'id';
    if found then
      if existing->>'doctorId' is distinct from auth.uid()::text
        or existing->>'clinicId' is distinct from p_clinic::text then
        raise exception 'Draft belongs to another doctor' using errcode = '42501';
      end if;
      if existing->>'status' = 'approved' then
        raise exception 'Approved drafts are read-only' using errcode = '42501';
      end if;
    end if;
    insert into public.clinic_drafts as t
      (id, clinic_id, doctor_id, patient_id, status, payload)
      values (item->>'id', p_clinic, auth.uid(), item->>'patientId',
              item->>'status', item)
      on conflict (id) do update set
        payload = excluded.payload,
        status = excluded.status,
        updated_at = now();
  end loop;

  for item in select value from jsonb_array_elements(coalesce(p_visits, '[]')) loop
    if item->>'clinicId' is distinct from p_clinic::text then
      raise exception 'Visit clinic mismatch' using errcode = '42501';
    end if;
    if exists (select 1 from public.clinic_visits where id = item->>'id') then
      raise exception 'Approved visits are immutable' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.clinic_drafts
      where id = item->>'draftId' and doctor_id = auth.uid()
        and clinic_id = p_clinic and status = 'approved'
    ) then
      raise exception 'Visit must come from your approved draft' using errcode = '42501';
    end if;
    if item->>'doctorId' is distinct from auth.uid()::text
      or item->>'status' is distinct from 'approved'
      or item->>'reviewComplete' is distinct from 'true'
      or item->>'unknownsAcknowledged' is distinct from 'true'
      or nullif(item->>'consentId', '') is null then
      raise exception 'Doctor review required' using errcode = '42501';
    end if;
    for field in select value from jsonb_each(item->'fields') loop
      if field->>'review' is distinct from 'confirmed'
        or jsonb_array_length(field->'flags') <> 0 then
        raise exception 'Field review required' using errcode = '42501';
      end if;
    end loop;
    for med in select value from jsonb_array_elements(item->'medications') loop
      if med->>'confirmed' is distinct from 'true' then
        raise exception 'Medication review required' using errcode = '42501';
      end if;
    end loop;
    if jsonb_array_length(item->'captureGaps') > 0 and (
      item->>'gapsAcknowledged' is distinct from 'true'
      or nullif(trim(item->>'gapResolution'), '') is null) then
      raise exception 'Audio gap correction required' using errcode = '42501';
    end if;
    if item->>'amendsVisitId' is not null and (
      nullif(trim(item->>'amendmentReason'), '') is null
      or not exists (
        select 1 from public.clinic_visits
        where id = item->>'amendsVisitId' and clinic_id = p_clinic)) then
      raise exception 'Amendment needs a reason and an original visit'
        using errcode = '42501';
    end if;
    insert into public.clinic_visits
      (id, clinic_id, patient_id, draft_id, amends_visit_id, approved_at, payload)
      values (item->>'id', p_clinic, item->>'patientId', item->>'draftId',
              item->>'amendsVisitId', (item->>'approvedAt')::timestamptz, item);
  end loop;

  update public.clinics set records_version = records_version + 1
    where id = p_clinic returning records_version into current_version;
  return current_version;
end;
$$;
revoke all on function public.save_clinic_changes(uuid, bigint, jsonb, jsonb, jsonb)
  from public, anon;
grant execute on function public.save_clinic_changes(uuid, bigint, jsonb, jsonb, jsonb)
  to authenticated;

-- Copy existing aggregate data. Drafts whose author is not a Supabase user
-- (for example, imported demo records) cannot satisfy the foreign key and
-- are skipped; their visits are skipped with them.
insert into public.clinic_patients (id, clinic_id, payload)
  select p->>'id', r.clinic_id, p
  from public.clinic_records r, jsonb_array_elements(r.payload->'patients') p
  on conflict (id) do nothing;
insert into public.clinic_drafts (id, clinic_id, doctor_id, patient_id, status, payload)
  select d->>'id', r.clinic_id, (d->>'doctorId')::uuid, d->>'patientId',
         d->>'status', d
  from public.clinic_records r, jsonb_array_elements(r.payload->'drafts') d
  where d->>'doctorId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and exists (select 1 from auth.users u where u.id::text = d->>'doctorId')
  on conflict (id) do nothing;
insert into public.clinic_visits
  (id, clinic_id, patient_id, draft_id, amends_visit_id, approved_at, payload)
  select v->>'id', r.clinic_id, v->>'patientId', v->>'draftId',
         v->>'amendsVisitId', (v->>'approvedAt')::timestamptz, v
  from public.clinic_records r, jsonb_array_elements(r.payload->'visits') v
  where exists (select 1 from public.clinic_drafts d where d.id = v->>'draftId')
  order by (v->>'approvedAt')::timestamptz
  on conflict (id) do nothing;
update public.clinics c set records_version = r.version
  from public.clinic_records r where r.clinic_id = c.id;

-- The aggregate is retired: keep it for reference, but block further writes.
revoke execute on function public.save_clinic_records(uuid, bigint, jsonb)
  from authenticated;
