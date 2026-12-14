interface PhasePlaceholderProps {
  title: string;
  phase: string;
  description: string;
}

export function PhasePlaceholder({
  title,
  phase,
  description,
}: PhasePlaceholderProps) {
  return (
    <div className="rounded-lg border bg-card p-8 max-w-2xl">
      <span className="inline-block rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
        {phase}
      </span>
      <h1 className="mt-3 text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
