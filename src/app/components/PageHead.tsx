/** Same height on every page, so the title and first card stay put between tabs. */
export function PageHead({ title, brand, children }: { title: string; brand?: boolean; children: React.ReactNode }) {
  return (
    <header className={brand ? "page-head brand" : "page-head"}>
      <h1>{title}</h1>
      <p className="dim">{children}</p>
    </header>
  );
}
