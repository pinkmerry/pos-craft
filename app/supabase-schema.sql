-- POS Craft: the one table it needs in Supabase.
-- Supabase > your project > SQL Editor > New query > paste all of this > Run. Running it twice is safe.
create sequence if not exists public.pc_rev;

create table if not exists public.pc_docs (
  path       text primary key,                 -- "orders/abc123", "menu/thai-tea", "config/store", "shop/info"
  coll       text not null,
  id         text not null,
  data       jsonb,
  owner      text,                             -- which customer phone made it (a hash, not a name)
  deleted    boolean not null default false,
  rev        bigint not null default nextval('public.pc_rev'),
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
create index if not exists pc_docs_rev on public.pc_docs (rev);
create index if not exists pc_docs_coll on public.pc_docs (coll, owner, created_at);
-- orders by branch and time (Sales) and by table bill (receipts, Close table)
create index if not exists pc_docs_osales on public.pc_docs ((data->>'store'), (data->>'createdAt')) where coll = 'orders';
create index if not exists pc_docs_obill on public.pc_docs ((data->>'tableSess')) where coll = 'orders';

-- every change gets a new revision number, so each device only downloads what changed
create or replace function public.pc_bump() returns trigger
language plpgsql set search_path = public as $$
begin
  new.rev := nextval('public.pc_rev');
  return new;
end $$;
drop trigger if exists pc_bump on public.pc_docs;
create trigger pc_bump before update on public.pc_docs for each row execute function public.pc_bump();

-- only the POS Craft server (with the secret key) may read or write; the public key and logged-in users get nothing
alter table public.pc_docs enable row level security;
revoke all on public.pc_docs from anon, authenticated;
grant select, insert, update, delete on public.pc_docs to service_role;
grant usage, select on sequence public.pc_rev to service_role;
notify pgrst, 'reload schema';
