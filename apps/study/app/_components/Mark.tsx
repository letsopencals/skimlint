/** The skimlint mark: four lines of code seen from a distance, as bars on an indentation staircase. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="mark">
      <rect x="2" y="3" width="14" height="3" rx="1.5" fill="currentColor" />
      <rect x="6" y="8.5" width="16" height="3" rx="1.5" fill="var(--accent)" />
      <rect x="6" y="14" width="10" height="3" rx="1.5" fill="currentColor" opacity=".55" />
      <rect x="2" y="19.5" width="6" height="3" rx="1.5" fill="currentColor" />
    </svg>
  );
}
