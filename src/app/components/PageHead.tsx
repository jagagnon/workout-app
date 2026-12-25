/** Same height on every page, so the title and first card stay put between tabs. */
export function PageHead({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      <p className="dim">{children}</p>
    </header>
  );
}
