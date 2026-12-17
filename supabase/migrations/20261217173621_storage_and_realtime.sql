-- Photo storage and Realtime.

-- Private bucket; files live under a store-id folder: <store_id>/<file>.
-- Photos are resized on the phone first, so a 1 MB cap is generous.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- First folder of the object path as a store id, or null when it is not a uuid.
create function private.storage_store_id(p_name text)
returns uuid
language sql immutable set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then split_part(p_name, '/', 1)::uuid
  end;
$$;
grant execute on function private.storage_store_id(text) to authenticated;

create policy product_images_select on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and private.is_member(private.storage_store_id(name)));
create policy product_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images'
    and private.is_member(private.storage_store_id(name), array['owner', 'co_manager']::public.member_role[]));
create policy product_images_update on storage.objects for update to authenticated
  using (bucket_id = 'product-images'
    and private.is_member(private.storage_store_id(name), array['owner', 'co_manager']::public.member_role[]))
  with check (bucket_id = 'product-images'
    and private.is_member(private.storage_store_id(name), array['owner', 'co_manager']::public.member_role[]));
create policy product_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images'
    and private.is_member(private.storage_store_id(name), array['owner', 'co_manager']::public.member_role[]));

-- Realtime: products and categories for the offline catalog, sales for the dashboard, customers for tabs.
-- Changes are delivered only to people whose Row-Level Security lets them read the row.
alter publication supabase_realtime add table public.products, public.categories, public.customers, public.sales;
