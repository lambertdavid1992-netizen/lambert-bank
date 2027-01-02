-- One-time cleanup: removes closed investment trades for every member and keeps only open ones.
-- Balances and open holdings are untouched. This cannot be undone.

begin;

select pg_advisory_xact_lock(hashtext('invest:' || p.username)) from (select username from public.profiles order by username) p;
select public.deez_invest_sync_lots(h.username) from (select distinct username from public.invest_holdings where ounces > 0) h;

delete from public.invest_lots where sold_at is not null;

delete from public.transactions x
where (x.title ~* '^(Bought|Sold) [0-9]+ ounces? of (Gold|Silver)$'
    or x.title ~* '^(Bought|Sold) (Gold|Silver)( · [0-9]+ ounces?)?( · (Stop loss|Take profit))?$')
  and not exists (select 1 from public.invest_lots l where l.buy_txn_id = x.id::text and l.sold_at is null);

commit;

select count(*) filter (where sold_at is null) as open_trades, count(*) filter (where sold_at is not null) as closed_trades
from public.invest_lots;
