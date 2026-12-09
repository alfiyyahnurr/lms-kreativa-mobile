export const RUBRIC_LABEL: Record<string, string> = {
  A: 'Consistently Demonstrated',
  B: 'Usually Demonstrated',
  C: 'Developing',
};

export function rubricPhrase(level: string | null): string {
  if (!level) return '';
  return RUBRIC_LABEL[level.toUpperCase()] ?? level;
}
