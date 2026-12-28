-- Run in Supabase SQL Editor to enable 2-person real-time sync for Dorm Shop POS

create table if not exists pos_shop (
  id int primary key default 1,
  name text not null default 'ကျောင်းဆောင် မီနီဆိုင်လေး',
  updated_at timestamptz default now()
);

insert into pos_shop (id) values (1) on conflict (id) do nothing;

create table if not exists pos_items (
  id text primary key,
  name text not null,
  category text not null default 'မုန့်မျိုးစုံ',
  cost_price int not null default 0,
  sell_price int not null default 0,
  stock int not null default 0,
  emoji text default '🍪',
  created_at timestamptz default now()
);

create table if not exists pos_sales (
  id text primary key,
  created_at timestamptz default now(),
  payment_method text not null default 'လက်ငင်း',
  is_paid boolean not null default true,
  note text default '',
  items jsonb not null default '[]'::jsonb,
  total_revenue int not null default 0,
  total_cost int not null default 0,
  total_profit int not null default 0
);

create table if not exists pos_stock_logs (
  id text primary key,
  created_at timestamptz default now(),
  item_id text not null,
  item_name text not null,
  emoji text default '🍪',
  change_qty int not null,
  prev_stock int not null default 0,
  new_stock int not null default 0,
  action_type text not null default 'restock',
  note text default ''
);

create table if not exists pos_expenses (
  id text primary key,
  created_at timestamptz default now(),
  expense_date text not null,
  title text not null,
  amount int not null default 0,
  note text default ''
);

alter publication supabase_realtime add table pos_shop;
alter publication supabase_realtime add table pos_items;
alter publication supabase_realtime add table pos_sales;
alter publication supabase_realtime add table pos_stock_logs;
alter publication supabase_realtime add table pos_expenses;

alter table pos_shop enable row level security;
alter table pos_items enable row level security;
alter table pos_sales enable row level security;
alter table pos_stock_logs enable row level security;
alter table pos_expenses enable row level security;

create policy "Public read pos_shop" on pos_shop for select using (true);
create policy "Public update pos_shop" on pos_shop for update using (true);

create policy "Public all pos_items" on pos_items for all using (true);
create policy "Public all pos_sales" on pos_sales for all using (true);
create policy "Public all pos_stock_logs" on pos_stock_logs for all using (true);
create policy "Public all pos_expenses" on pos_expenses for all using (true);
