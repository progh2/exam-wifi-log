export type BatchFailure = { index: number; message: string };

export async function analyzeSavedShots(
  count: number,
  handlers: {
    save: (index: number) => Promise<void>;
    analyze: (index: number) => Promise<void>;
    message?: (error: unknown) => string;
  },
): Promise<{ saved: number; failed: BatchFailure[] }> {
  const failed: BatchFailure[] = [];
  let saved = 0;
  for (let index = 0; index < count; index += 1) {
    await handlers.save(index);
    saved += 1;
    try {
      await handlers.analyze(index);
    } catch (error) {
      const message = handlers.message ? handlers.message(error) : (error instanceof Error ? error.message : "분석을 마치지 못했습니다.");
      failed.push({ index, message });
    }
  }
  return { saved, failed };
}
