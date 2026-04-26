export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  mockHcmPort: parseInt(process.env.MOCK_HCM_PORT ?? '3001', 10),
  hcm: {
    baseUrl: process.env.HCM_BASE_URL ?? '',
    authToken: process.env.HCM_AUTH_TOKEN ?? '',
    webhookSecret: process.env.HCM_WEBHOOK_SECRET ?? '',
    timeoutMs: parseInt(process.env.HCM_TIMEOUT_MS ?? '3000', 10),
    maxRetries: parseInt(process.env.HCM_MAX_RETRIES ?? '3', 10),
  },
  sync: {
    staleThresholdMinutes: parseInt(
      process.env.STALE_THRESHOLD_MINUTES ?? '60',
      10,
    ),
    cronReconciliationSchedule:
      process.env.CRON_RECONCILIATION_SCHEDULE ?? '0 * * * *',
  },
  database: {
    path: process.env.DB_PATH ?? 'time-off.sqlite',
  },
});
