const GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";
const FREE_DAILY_REQUEST_REFERENCE = 100_000;
const CACHE_MS = 5 * 60 * 1000;

let cached: { accountTag: string; expiresAt: number; value: any } | null = null;

function unavailable(reason: string) {
  return {
    available: false,
    reason,
    periodDays: 30,
    dailyLimitReference: FREE_DAILY_REQUEST_REFERENCE,
    limitScope: "account",
    daily: [],
  };
}

export async function workerRequestAnalytics(env: any, now = new Date(), fetchImpl: typeof fetch = fetch) {
  const accountTag = String(env.CLOUDFLARE_ACCOUNT_ID || "");
  const token = String(env.CLOUDFLARE_ACCOUNT_TOKEN || "");
  if (!accountTag || !token) return unavailable("analytics_credentials_missing");
  if (cached?.accountTag === accountTag && cached.expiresAt > now.getTime()) return cached.value;

  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(today.getTime() - 29 * 86_400_000);
  const end = new Date(today.getTime() + 86_399_999);
  const dateKey = (date: Date) => date.toISOString().slice(0, 10);
  const daily = new Map<string, { requests: number; errors: number }>();
  for (let offset = 0; offset < 30; offset++) {
    const date = new Date(start.getTime() + offset * 86_400_000);
    daily.set(dateKey(date), { requests: 0, errors: 0 });
  }

  const query = `query LumarisWorkerRequests($accountTag: String!, $start: Time!, $end: Time!) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        workersInvocationsAdaptive(
          limit: 1000
          filter: { datetime_geq: $start, datetime_leq: $end }
          dimensions: [date]
        ) {
          dimensions { date }
          sum { requests errors }
        }
      }
    }
  }`;

  try {
    const response = await fetchImpl(GRAPHQL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        query,
        variables: { accountTag, start: start.toISOString(), end: end.toISOString() },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return unavailable("analytics_api_unavailable");
    const payload: any = await response.json().catch(() => null);
    if (!payload || payload.errors?.length) return unavailable("analytics_permission_or_query_error");
    const rows = payload?.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive;
    if (!Array.isArray(rows)) return unavailable("analytics_data_unavailable");

    for (const row of rows) {
      const timestamp = String(row?.dimensions?.date || "");
      const date = timestamp ? new Date(timestamp) : null;
      if (!date || !Number.isFinite(date.getTime())) continue;
      const bucket = daily.get(dateKey(date));
      if (!bucket) continue;
      bucket.requests += Math.max(0, Number(row?.sum?.requests) || 0);
      bucket.errors += Math.max(0, Number(row?.sum?.errors) || 0);
    }

    const points = [...daily.entries()].map(([date, counts]) => ({ date, ...counts }));
    const requests30d = points.reduce((sum, point) => sum + point.requests, 0);
    const errors30d = points.reduce((sum, point) => sum + point.errors, 0);
    const todayRequests = daily.get(dateKey(today))?.requests || 0;
    const value = {
      available: true,
      source: "cloudflare_graphql",
      periodDays: 30,
      startDate: dateKey(start),
      endDate: dateKey(today),
      requests30d,
      errors30d,
      requestsToday: todayRequests,
      dailyLimitReference: FREE_DAILY_REQUEST_REFERENCE,
      limitScope: "account",
      limitLabel: "Repère du forfait Workers Free, partagé au niveau du compte",
      estimated: true,
      incomplete: rows.length >= 1000,
      daily: points,
      observedAt: now.toISOString(),
    };
    cached = { accountTag, expiresAt: now.getTime() + CACHE_MS, value };
    return value;
  } catch {
    return unavailable("analytics_api_unavailable");
  }
}
