// A numbered TUI section: "01 ~ init ------------ aside", then its body
export function Pane({
  id,
  label,
  index,
  aside,
  className,
  children,
}: {
  id: string;
  label: string;
  index: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const labelId = `${id}-label`;

  return (
    <section id={id} aria-labelledby={labelId} className={className}>
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <header className="text-muted-foreground mb-8 flex items-center gap-3 text-[11px] tracking-[0.14em] uppercase">
          <h2 id={labelId} className="shrink-0 font-normal tracking-[0.14em]">
            <span className="text-tui-amber tabular-nums">{index}</span>{" "}
            <span aria-hidden>~</span>{" "}
            <span className="text-foreground">{label}</span>
          </h2>
          <span
            aria-hidden
            className="border-border h-px min-w-6 flex-1 border-t border-dashed"
          />
          {aside && (
            <span className="flex shrink-0 items-center gap-3">{aside}</span>
          )}
        </header>
        {children}
      </div>
    </section>
  );
}
