export const notFound = (error: unknown): boolean => /^(Error: )?(HTTP )?404\b/.test(String(error));

export async function loadPages<T>(pages: Array<Promise<T>>): Promise<{ pages: Array<T | undefined>; failed?: unknown }> {
  const results = await Promise.allSettled(pages);
  const failed = results.find((r) => r.status === "rejected" && !notFound(r.reason)) as PromiseRejectedResult | undefined;
  return { pages: results.map((r) => (r.status === "fulfilled" ? r.value : undefined)), failed: failed?.reason };
}
