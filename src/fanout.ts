export function fanoutFailure(value: any): string | null {
  if (typeof value?.error === "string" && value.error) return value.error;
  if (Array.isArray(value?.errors) && value.errors.length) return value.errors.join("; ");
  if (Array.isArray(value)) {
    const failed = value.find((entry) => entry?.error || entry?.status === "error");
    if (failed) return failed.error || "one or more worker deployments failed";
  }
  return null;
}

/** Run schema changes before any worker that can create or write those tables. */
export async function fanOutInDependencyOrder(runLeg: (path: string, key: string) => Promise<any>) {
  const report: Record<string, any> = {};
  report.storage = await runLeg("/storage", "storage");

  const storageFailed = fanoutFailure(report.storage) !== null;
  report.ai_gateways = await runLeg("/gateway", "ai_gateways");

  if (storageFailed) {
    report.workers = { error: "Worker deployment skipped because D1 schema sync failed." };
    report.subjects = { error: "Subject sync skipped because D1 schema sync failed." };
    return report;
  }

  report.workers = await runLeg("/workers", "workers");
  if (fanoutFailure(report.workers) !== null) {
    report.subjects = { error: "Subject sync skipped because worker deployment failed." };
    return report;
  }

  report.subjects = await runLeg("/subjects", "subjects");
  return report;
}
