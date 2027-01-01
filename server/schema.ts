/** Chạy lại nhiều lần được. Thay đổi cấu trúc về sau thêm vào cuối bằng "alter table ... if not exists". */
export const SCHEMA = `
select pg_advisory_xact_lock(74219301);
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'nhip_app') then create role nhip_app nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'nhip_platform') then create role nhip_platform nologin; end if;
  -- Tài khoản kết nối phải chuyển được sang hai vai trò trên. Đã được cấp từ trước thì bỏ qua.
  begin
    execute format('grant nhip_app, nhip_platform to %I', current_user);
  exception when insufficient_privilege then null;
  end;
end $$;
grant usage on schema public to nhip_app, nhip_platform;

create table if not exists shops (
  id text primary key,
  subdomain text not null unique,
  name text not null,
  branding jsonb not null default '{}',
  status text not null default 'active' check (status in ('active', 'locked')),
  lock_reason text not null default '',
  owner_name text not null default '',
  owner_email text not null default '',
  owner_phone text not null default '',
  note text not null default '',
  is_demo boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz
);
create table if not exists shop_old_subdomains (
  subdomain text primary key,
  shop_id text not null references shops(id),
  changed_at timestamptz not null default now()
);
create table if not exists accounts (
  shop_id text not null references shops(id),
  id text not null,
  email text not null,
  name text not null,
  phone text not null default '',
  role_id text not null,
  branch_ids jsonb not null default '[]',
  active boolean not null default true,
  initials text not null default '',
  color text not null default '#1D63D8',
  password_hash text,
  must_change boolean not null default false,
  person_id text not null,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  primary key (shop_id, id),
  unique (shop_id, email)
);
create index if not exists accounts_person on accounts (person_id);
create table if not exists sessions (
  token_hash text primary key,
  shop_id text not null,
  account_id text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (shop_id, account_id) references accounts (shop_id, id) on delete cascade
);
create index if not exists sessions_account on sessions (shop_id, account_id);
create table if not exists switch_tickets (
  ticket_hash text primary key,
  shop_id text not null,
  account_id text not null,
  expires_at timestamptz not null,
  foreign key (shop_id, account_id) references accounts (shop_id, id) on delete cascade
);
-- Mọi bản ghi nghiệp vụ của mọi shop. Khóa chính gồm shop_id nên hai shop có thể trùng id mà không lẫn nhau.
create table if not exists records (
  shop_id text not null references shops(id),
  kind text not null,
  id text not null,
  pos double precision not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (shop_id, kind, id)
);
create table if not exists login_attempts (key text not null, at timestamptz not null default now());
create index if not exists login_attempts_key on login_attempts (key, at);
create table if not exists platform_admins (
  id text primary key, email text not null unique, name text not null, password_hash text not null, must_change boolean not null default false, created_at timestamptz not null default now()
);
create table if not exists platform_sessions (
  token_hash text primary key, admin_id text not null references platform_admins(id) on delete cascade,
  created_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), expires_at timestamptz not null
);
create table if not exists platform_audit (
  id bigint generated always as identity primary key, at timestamptz not null default now(), admin_id text not null, admin_name text not null,
  action text not null, shop_id text, shop_name text not null default '', summary text not null, ip text not null default ''
);

alter table shops enable row level security; alter table shops force row level security;
alter table accounts enable row level security; alter table accounts force row level security;
alter table sessions enable row level security; alter table sessions force row level security;
alter table records enable row level security; alter table records force row level security;

drop policy if exists own_shop on shops;
create policy own_shop on shops to nhip_app using (id = current_setting('app.shop_id', true)) with check (id = current_setting('app.shop_id', true));
drop policy if exists own_accounts on accounts;
create policy own_accounts on accounts to nhip_app using (shop_id = current_setting('app.shop_id', true)) with check (shop_id = current_setting('app.shop_id', true));
drop policy if exists own_sessions on sessions;
create policy own_sessions on sessions to nhip_app using (shop_id = current_setting('app.shop_id', true)) with check (shop_id = current_setting('app.shop_id', true));
drop policy if exists own_read on records;
create policy own_read on records for select to nhip_app using (shop_id = current_setting('app.shop_id', true));
drop policy if exists own_insert on records;
create policy own_insert on records for insert to nhip_app with check (shop_id = current_setting('app.shop_id', true));
-- Nhật ký chỉ được thêm, không sửa hay xóa
drop policy if exists own_update on records;
create policy own_update on records for update to nhip_app using (shop_id = current_setting('app.shop_id', true) and kind <> 'auditLogs') with check (shop_id = current_setting('app.shop_id', true));
drop policy if exists own_delete on records;
create policy own_delete on records for delete to nhip_app using (shop_id = current_setting('app.shop_id', true) and kind <> 'auditLogs');

drop policy if exists platform_shops on shops;
create policy platform_shops on shops to nhip_platform using (true) with check (true);
drop policy if exists platform_accounts on accounts;
create policy platform_accounts on accounts to nhip_platform using (true) with check (true);
drop policy if exists platform_sessions_all on sessions;
create policy platform_sessions_all on sessions to nhip_platform using (true) with check (true);

grant select on shops to nhip_app;
grant update (name, branding, version, last_activity_at) on shops to nhip_app;
grant select, insert, update on accounts to nhip_app;
grant select, insert, update, delete on sessions to nhip_app;
grant select, insert, update, delete on records to nhip_app;
grant select, insert, update on shops to nhip_platform;
grant select, insert, update on accounts to nhip_platform;
grant select, insert, delete on sessions to nhip_platform;
grant select, insert, delete on switch_tickets, login_attempts to nhip_platform;
grant select, insert, update, delete on shop_old_subdomains to nhip_platform;
grant select, insert, update on platform_admins to nhip_platform;
grant select, insert, update, delete on platform_sessions to nhip_platform;
grant select, insert on platform_audit to nhip_platform;
`;
