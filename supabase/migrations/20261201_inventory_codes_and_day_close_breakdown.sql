alter table public.payments
  add column if not exists provider_percentage numeric(5, 2);

create unique index if not exists inventory_org_barcode_unique
  on public.inventory (organization_id, lower(btrim(barcode)))
  where barcode is not null and btrim(barcode) <> '';

alter table public.safe
  add column if not exists cash_products jsonb not null default '[]'::jsonb,
  add column if not exists transfer_products jsonb not null default '[]'::jsonb,
  add column if not exists card_products jsonb not null default '[]'::jsonb;
