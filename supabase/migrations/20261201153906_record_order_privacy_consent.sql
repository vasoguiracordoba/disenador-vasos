alter table public.design_orders
  add column privacy_policy_version text,
  add column privacy_accepted_at timestamptz,
  add constraint design_orders_privacy_consent_pair
    check ((privacy_policy_version is null) = (privacy_accepted_at is null));
