export const OUTPUT_CEILING = 0.997;

export function clampOutputSample(value: number) {
  return Math.max(-OUTPUT_CEILING, Math.min(OUTPUT_CEILING, value));
}
