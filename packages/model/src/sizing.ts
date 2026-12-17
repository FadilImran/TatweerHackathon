export function equipment(peak: number) {
  const btu = peak * 3.41214;
  if (btu <= 0) return { count: 0, size: 0, btu: 0 };
  const count = Math.ceil(btu / 24000);
  const size = [6000, 9000, 12000, 18000, 24000].find((n) => n * count >= btu) ?? 24000;
  return { count, size, btu };
}
