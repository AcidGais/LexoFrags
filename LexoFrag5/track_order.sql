-- Run once in Supabase > SQL Editor. Returns status only; needs order number AND matching phone.
create or replace function public.track_order(p_order_no text, p_phone text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('order_no', o.order_no, 'status', o.status,
                            'created_at', o.created_at, 'total', o.total,
                            'items', (select coalesce(jsonb_agg(jsonb_build_object('sku', i.sku, 'name', p.name, 'qty', i.qty, 'unit_price', i.unit_price)), '[]'::jsonb)
                                      from public.order_items i join public.products p on p.sku = i.sku
                                      where i.order_id = o.id),
                            'carrier', to_jsonb(o)->>'carrier', 'tracking_no', to_jsonb(o)->>'tracking_no')
  from public.orders o
  where o.order_no = upper(trim(p_order_no))
    and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 9
    and regexp_replace(regexp_replace(o.phone, '\D', '', 'g'), '^(60|0)', '')
      = regexp_replace(regexp_replace(p_phone, '\D', '', 'g'), '^(60|0)', '');
$$;
revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;
