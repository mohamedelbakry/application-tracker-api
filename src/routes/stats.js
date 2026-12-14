/**
 * Everything here is computed in SQL rather than in JavaScript, so the
 * database does the aggregation work it is good at.
 */
export function getStats({ db }) {
  const byStatus = db
    .prepare(
      `SELECT status, count(*) AS count
       FROM applications
       GROUP BY status
       ORDER BY count DESC, status ASC`,
    )
    .all();

  const totals = db
    .prepare(
      `SELECT
         count(*) AS total,
         count(CASE WHEN status IN ('interviewing', 'offer') THEN 1 END) AS reached_interview,
         count(CASE WHEN status = 'offer' THEN 1 END) AS offers
       FROM applications`,
    )
    .get();

  // Applications per ISO-ish week (Monday-based), newest first.
  const perWeek = db
    .prepare(
      `SELECT
         strftime('%Y-%W', applied_on) AS week,
         min(applied_on)              AS week_start,
         count(*)                     AS count
       FROM applications
       GROUP BY week
       ORDER BY week DESC
       LIMIT 12`,
    )
    .all();

  const total = totals.total;
  const rate = (n) => (total === 0 ? 0 : Math.round((n / total) * 1000) / 10);

  return {
    status: 200,
    body: {
      data: {
        total,
        by_status: byStatus,
        per_week: perWeek,
        interview_rate_percent: rate(totals.reached_interview),
        offer_rate_percent: rate(totals.offers),
      },
    },
  };
}
