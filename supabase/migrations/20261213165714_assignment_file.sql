-- Optional PDF on an assignment, stored in the resources bucket under the creator's folder like other uploads.
alter table public.assignments add column file_name text, add column storage_path text;
create index on public.assignments (storage_path);

-- Same rule as "institution reads resource files": the file must sit in the folder of the course's owner, so naming
-- someone else's storage_path on an assignment doesn't make their file readable.
create policy "institution reads assignment files" on storage.objects for select to authenticated
  using (bucket_id = 'resources' and exists (
    select 1 from public.assignments a join public.courses c on c.id = a.course_id
    where a.storage_path = objects.name and c.owner_id::text = (storage.foldername(objects.name))[1]
  ));
