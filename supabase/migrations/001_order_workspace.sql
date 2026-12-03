-- Draft migration for a NEW Supabase project. Review and test with two tenants before production.
begin;
create table public.companies (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(name) between 1 and 120),
 created_at timestamptz not null default now()
);
create table public.company_members (
 company_id uuid references public.companies(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade,
 role text not null check (role in ('owner','operator','viewer')),
 primary key(company_id,user_id)
);
create table public.products (
 company_id uuid not null references public.companies(id) on delete cascade,
 sku text not null check (length(sku) between 1 and 80),
 name text not null check (length(name) between 1 and 200),
 unit_price_cents bigint not null check(unit_price_cents between 0 and 100000000),
 primary key(company_id,sku)
);
create table public.orders (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 reference text not null check(length(reference) between 1 and 100),
 customer text not null check(length(customer) between 1 and 150),
 currency text not null default 'EUR' check(currency='EUR'),
 lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 500),
 status text not null default 'draft' check(status in ('draft','approved')),
 total_cents bigint not null default 0 check(total_cents>=0),
 created_at timestamptz not null default now(),
 approved_at timestamptz
);
create unique index order_unique_ref on public.orders(company_id,lower(customer),lower(reference));
alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
-- Membership helpers avoid recursive membership policies.
create function public.is_company_member(c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.company_members m where m.company_id=c and m.user_id=auth.uid())
$$;
create function public.can_edit_company(c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.company_members m where m.company_id=c and m.user_id=auth.uid() and m.role in ('owner','operator'))
$$;
revoke all on function public.is_company_member(uuid),public.can_edit_company(uuid) from public;
grant execute on function public.is_company_member(uuid),public.can_edit_company(uuid) to authenticated;
create policy company_read on public.companies for select to authenticated using(public.is_company_member(id));
create policy membership_read on public.company_members for select to authenticated using(public.is_company_member(company_id));
create policy product_read on public.products for select to authenticated using(public.is_company_member(company_id));
create policy product_insert on public.products for insert to authenticated with check(public.can_edit_company(company_id));
create policy product_update on public.products for update to authenticated using(public.can_edit_company(company_id)) with check(public.can_edit_company(company_id));
create policy product_delete on public.products for delete to authenticated using(public.can_edit_company(company_id));
create policy order_read on public.orders for select to authenticated using(public.is_company_member(company_id));
-- Clients can write drafts only. Approved orders require a future server-side validation function.
create policy draft_insert on public.orders for insert to authenticated with check(public.can_edit_company(company_id) and status='draft' and approved_at is null and total_cents=0);
create policy draft_update on public.orders for update to authenticated using(public.can_edit_company(company_id) and status='draft') with check(public.can_edit_company(company_id) and status='draft' and approved_at is null and total_cents=0);
-- Explicit grants: no anonymous access or membership modification.
revoke all on public.companies,public.company_members,public.products,public.orders from anon,authenticated;
grant select on public.companies,public.company_members to authenticated;
grant select,insert,delete on public.products to authenticated;
grant update(name,unit_price_cents) on public.products to authenticated;
grant select,insert on public.orders to authenticated;
grant update(reference,customer,lines) on public.orders to authenticated;
create function public.create_company(company_name text) returns uuid language plpgsql security definer set search_path='' as $$
 declare cid uuid;
 begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if company_name is null or length(trim(company_name)) not between 1 and 120 then raise exception 'Invalid company name'; end if;
  insert into public.companies(name) values(trim(company_name)) returning id into cid;
  insert into public.company_members(company_id,user_id,role) values(cid,auth.uid(),'owner');
  return cid;
 end
$$;
revoke all on function public.create_company(text) from public;
grant execute on function public.create_company(text) to authenticated;
commit;
-- NOT YET IMPLEMENTED: invitation flow, trusted order approval RPC, private document storage, billing,
-- idempotent email intake, audit trail, rate limiting, integration credentials, retention and deletion.
