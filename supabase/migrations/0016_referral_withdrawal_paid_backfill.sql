UPDATE referral_commissions rc
   SET status = 'withdrawn',
       withdrawn_at = COALESCE(rc.withdrawn_at, rwr.processed_at, now()),
       updated_at = now(),
       withdrawal_request_id = rwr.id
  FROM referral_withdrawal_request_items rwri
  JOIN referral_withdrawal_requests rwr
    ON rwr.id = rwri.request_id
 WHERE rc.id = rwri.commission_id
   AND rwr.status = 'paid'
   AND rc.status = 'available';
