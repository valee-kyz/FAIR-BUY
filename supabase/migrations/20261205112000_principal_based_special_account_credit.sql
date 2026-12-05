CREATE OR REPLACE FUNCTION public.credit_special_account_remittance(p_remittance_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_principal_paid_ngn numeric;
  v_credit_ngn numeric;
  v_inserted integer;
BEGIN
  SELECT
    p.user_id,
    CASE
      WHEN p.total_price_ngn > 0 AND i.price_ngn IS NOT NULL
        THEN r.amount_ngn::numeric * i.price_ngn / p.total_price_ngn
      ELSE r.amount_ngn::numeric / 1.05
    END
    INTO v_user_id, v_principal_paid_ngn
  FROM installment_remittances r
  JOIN installment_plans p ON p.id = r.installment_plan_id
  LEFT JOIN catalog_items i ON i.id = p.catalog_item_id
  WHERE r.id = p_remittance_id
    AND r.status = 'CONFIRMED';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Confirmed installment remittance not found.';
  END IF;

  v_credit_ngn := round(v_principal_paid_ngn * 0.005, 2);
  IF v_credit_ngn <= 0 THEN
    RETURN 0;
  END IF;

  INSERT INTO special_account_transactions (
    id, user_id, installment_remittance_id, amount_ngn, type, created_at
  )
  VALUES (
    gen_random_uuid(), v_user_id, p_remittance_id, v_credit_ngn, 'CREDIT', now()
  )
  ON CONFLICT (installment_remittance_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 1 THEN
    UPDATE users
    SET special_account_balance_ngn = special_account_balance_ngn + v_credit_ngn
    WHERE id = v_user_id;
  END IF;

  RETURN v_credit_ngn;
END;
$$;

REVOKE ALL ON FUNCTION public.credit_special_account_remittance(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_special_account_remittance(uuid) TO service_role;
