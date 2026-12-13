/** Red count bubble on the Admin nav icon (FR-72). Hidden when nothing is due. */
export function DueCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <i
      className="absolute -top-1.5 -right-2.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-chip border-2 border-surface bg-negative-bar px-[5px] text-[11px] leading-none font-bold not-italic text-on-hero"
      aria-label={`${count} payments due`}
      data-testid="due-count"
    >
      {count}
    </i>
  );
}
