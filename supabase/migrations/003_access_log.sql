-- Append-only access log: who opened, changed or exported which record.
--
-- Doctors can add events only as themselves and only for their clinic, and
-- can read their clinic's events. No role is granted update or delete, so
-- entries cannot be changed through the API.

create table public.clinic_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  clinic_id uuid not null references public.clinics(id),
  doctor_id uuid not null references auth.users(id),
  action text not null check (action in (
    'view-draft', 'view-visit', 'approve', 'amend',
    'export-fhir', 'export-patient', 'handout'
  )),
  target_id text not null,
  patient_id text
);
create index clinic_audit_clinic_at on public.clinic_audit(clinic_id, at desc);

alter table public.clinic_audit enable row level security;
grant select, insert on public.clinic_audit to authenticated;
grant usage on sequence public.clinic_audit_id_seq to authenticated;

create policy add_own_audit on public.clinic_audit for insert
  to authenticated with check (doctor_id = auth.uid() and exists (
    select 1 from public.clinic_members m
    where m.user_id = auth.uid() and m.clinic_id = clinic_audit.clinic_id));
create policy read_clinic_audit on public.clinic_audit for select
  to authenticated using (exists (
    select 1 from public.clinic_members m
    where m.user_id = auth.uid() and m.clinic_id = clinic_audit.clinic_id));
