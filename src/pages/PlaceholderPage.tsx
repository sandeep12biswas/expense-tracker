/** Empty page body until the screen's own story lands. */
export function PlaceholderPage({ story }: { story: string }) {
  return (
    <section className="rounded-card border border-border bg-surface p-5">
      <p className="m-0 text-sm text-ink-3">This screen arrives with {story}.</p>
    </section>
  );
}
