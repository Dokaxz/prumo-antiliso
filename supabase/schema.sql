-- =============================================================================
-- Antiliso · tabelas para a sincronização na nuvem (Supabase)
-- -----------------------------------------------------------------------------
-- Como aplicar: no seu projeto do Supabase › SQL Editor › New query › cole TODO este
-- arquivo › Run. Pode rodar de novo quando quiser: nada é apagado.
--
-- Espelha o modelo de src/domain/model.ts (um teste automático confere as colunas).
--   * dinheiro em CENTAVOS inteiros (bigint) — nunca float;
--   * datas locais em `date`; mês de referência 'AAAA-MM' em text;
--   * cada linha pertence a um usuário (user_id) e a regra "dono" isola os dados;
--   * `seq` guarda a ordem de criação (categorias, contas e cartões aparecem na mesma
--     ordem em todos os aparelhos);
--   * sem chaves estrangeiras entre as tabelas DE PROPÓSITO: dois aparelhos offline podem
--     ficar inconsistentes por alguns instantes e o app já trata referências ausentes —
--     uma chave estrangeira travaria a sincronização inteira por causa de uma linha.
-- =============================================================================

-- Contas -----------------------------------------------------------------------
create table if not exists accounts (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  institution text not null default '',
  type text not null check (type in ('checking','savings','wallet','cash','other')),
  initial_balance bigint not null default 0,
  color text not null default '#2F6BFF',
  include_in_total boolean not null default true,
  archived boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists categories (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  kind text not null check (kind in ('income','expense')),
  color text not null,
  icon text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- Receitas e despesas em conta ------------------------------------------------------
create table if not exists transactions (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  type text not null check (type in ('income','expense')),
  description text not null,
  amount bigint not null check (amount > 0),
  date date not null,
  category_id text not null,
  account_id text not null,
  payment_method text not null,
  status text not null check (status in ('paid','pending')),
  notes text,
  tags jsonb not null default '[]',
  attachments jsonb not null default '[]',
  recurring_id text,
  import_id text,
  created_at timestamptz not null default now()
);

-- Transferências entre contas (não são receita nem despesa) --------------------------
create table if not exists transfers (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  from_account_id text not null,
  to_account_id text not null,
  amount bigint not null check (amount > 0),
  date date not null,
  description text not null default 'Transferência',
  notes text,
  import_id text,
  created_at timestamptz not null default now()
);

-- Cartões, lançamentos e pagamentos de fatura -------------------------------------------
-- Faturas e parcelas são DERIVADAS (calculadas a partir de card_entries + dias de
-- fechamento/vencimento), por isso não há tabela de faturas: nada fica dessincronizado.
create table if not exists credit_cards (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  nickname text,
  issuer text not null default '',
  brand text not null,
  "limit" bigint not null check ("limit" >= 0),
  closing_day smallint not null check (closing_day between 1 and 31),
  due_day smallint not null check (due_day between 1 and 31),
  last4 text check (last4 ~ '^[0-9]{4}$'),
  status text not null check (status in ('active','blocked','cancelled')),
  appearance jsonb not null,
  payment_account_id text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists card_entries (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  card_id text not null,
  type text not null check (type in ('purchase','refund','adjustment')),
  description text not null,
  amount bigint not null check (amount > 0),
  date date not null,
  category_id text not null,
  installments smallint not null default 1 check (installments between 1 and 72),
  adjustment text check (adjustment in ('debit','credit')),
  invoice_override text check (invoice_override ~ '^[0-9]{4}-[0-9]{2}$'),
  notes text,
  tags jsonb not null default '[]',
  recurring_id text,
  refund_of text,
  import_id text,
  created_at timestamptz not null default now()
);

create table if not exists invoice_payments (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  card_id text not null,
  invoice_key text not null check (invoice_key ~ '^[0-9]{4}-[0-9]{2}$'),
  amount bigint not null check (amount > 0),
  date date not null,
  account_id text not null,
  notes text,
  import_id text,
  created_at timestamptz not null default now()
);

-- Recorrências, orçamentos e metas ----------------------------------------------------
create table if not exists recurrings (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  kind text not null check (kind in ('subscription','bill','income')),
  amount bigint not null check (amount > 0),
  frequency text not null,
  start_date date not null,
  next_date date not null,
  end_date date,
  source jsonb not null,               -- {"kind":"account","accountId":...} | {"kind":"card","cardId":...}
  category_id text not null,
  payment_method text,
  auto_post boolean not null default true,
  alert_days smallint not null default 3,
  active boolean not null default true,
  color text not null,
  icon text not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists budgets (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  category_id text,                    -- null = orçamento total do mês
  amount bigint not null check (amount > 0),
  alert_percent smallint not null default 80,
  created_at timestamptz not null default now()
);

create table if not exists goals (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  type text not null,
  target bigint not null check (target > 0),
  deadline date,
  horizon text not null check (horizon in ('short','long')),
  color text not null,
  icon text not null,
  tracking text not null check (tracking in ('manual','account')),
  account_id text,
  archived boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists goal_contributions (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  goal_id text not null,
  amount bigint not null check (amount <> 0),
  date date not null,
  note text,
  created_at timestamptz not null default now()
);

-- Investimentos (valores informados manualmente) ---------------------------------------
create table if not exists investments (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  type text not null,
  institution text not null default '',
  ticker text,
  quantity numeric,
  color text not null,
  notes text,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists investment_movements (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  investment_id text not null,
  type text not null check (type in ('contribution','withdrawal')),
  amount bigint not null check (amount > 0),
  date date not null,
  account_id text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists investment_valuations (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  seq bigint generated always as identity,
  investment_id text not null,
  value bigint not null check (value >= 0),
  date date not null,
  created_at timestamptz not null default now()
);

-- Preferências e controle de versão da conta --------------------------------------------
-- `rev` muda a cada envio de qualquer aparelho: é assim que os outros sabem que há novidade.
create table if not exists user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  settings jsonb not null default '{}',
  meta jsonb not null default '{}',
  rev text not null default '',
  updated_at timestamptz not null default now()
);

-- Índices, permissões e segurança: cada usuário só enxerga e altera as próprias linhas ----
do $$
declare t text;
begin
  foreach t in array array[
    'accounts','categories','transactions','transfers','credit_cards','card_entries','invoice_payments',
    'recurrings','budgets','goals','goal_contributions',
    'investments','investment_movements','investment_valuations'
  ] loop
    execute format('create index if not exists %I on %I (user_id, seq)', t || '_user_seq', t);
  end loop;

  foreach t in array array[
    'accounts','categories','transactions','transfers','credit_cards','card_entries','invoice_payments',
    'recurrings','budgets','goals','goal_contributions',
    'investments','investment_movements','investment_valuations','user_settings'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on table %I to authenticated', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'dono') then
      execute format('create policy "dono" on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    end if;
  end loop;
end $$;

-- Anexos (comprovantes): bucket privado "anexos", um diretório por usuário -------------------
-- Fica num bloco à parte: se o Storage não estiver disponível, o resto continua valendo e
-- só os anexos deixam de sincronizar.
do $$
begin
  insert into storage.buckets (id, name, public) values ('anexos', 'anexos', false) on conflict (id) do nothing;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'antiliso_anexos_dono') then
    create policy "antiliso_anexos_dono" on storage.objects for all to authenticated
      using (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
exception when others then
  raise notice 'Anexos não configurados (%). Os dados sincronizam normalmente.', sqlerrm;
end $$;
