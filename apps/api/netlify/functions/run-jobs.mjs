// Scheduled function: runs the API's periodic jobs (expire unpaid orders, release eligible payouts).
// The API scales to zero when idle, so its in-process cron cannot be relied on (see internal-jobs.controller.ts).
export default async () => {
  const secret = process.env.JOBS_SECRET;
  if (!secret) {
    console.error('run-jobs: JOBS_SECRET is not set');
    return new Response(null, { status: 500 });
  }
  const res = await fetch(`${process.env.URL}/api/v1/internal/jobs`, { method: 'POST', headers: { 'x-jobs-secret': secret } });
  console.log(`run-jobs: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return new Response(null, { status: res.ok ? 200 : 502 });
};

export const config = { schedule: '*/10 * * * *' };
