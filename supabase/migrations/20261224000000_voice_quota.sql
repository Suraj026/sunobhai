create schema if not exists private;

create table private.voice_usage (
  bucket text primary key,
  minute_start timestamptz,
  minute_used integer not null default 0,
  day_start date,
  day_used integer not null default 0
);
revoke all on private.voice_usage from public, anon, authenticated, service_role;
alter table private.voice_usage enable row level security;

-- One shared demo code. Never key usage by unverified forwarding headers or request IDs.
insert into private.voice_usage (bucket) values ('command'), ('speak'), ('provider');

create function public.reserve_voice_quota(bucket_name text, daily_limit integer)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  usage private.voice_usage;
  current_minute timestamptz;
  today date;
begin
  select * into strict usage from private.voice_usage where bucket = bucket_name for update;
  current_minute := date_trunc('minute', clock_timestamp());
  today := (current_minute at time zone 'UTC')::date;
  if usage.minute_start is distinct from current_minute then
    usage.minute_used := 0;
  end if;
  if usage.day_start is distinct from today then
    usage.day_used := 0;
  end if;

  if bucket_name = 'provider' and usage.day_used >= least(coalesce(daily_limit, 0), 2000) then
    return 'budget_exhausted';
  end if;
  if usage.minute_used >= (case bucket_name when 'command' then 10 when 'speak' then 20 else 60 end) then
    return 'rate_limit';
  end if;

  update private.voice_usage set
    minute_start = current_minute, minute_used = usage.minute_used + 1,
    day_start = today, day_used = usage.day_used + 1
  where bucket = bucket_name;
  return 'ok';
end;
$$;

revoke all on function public.reserve_voice_quota(text, integer) from public, anon, authenticated;
grant execute on function public.reserve_voice_quota(text, integer) to service_role;
