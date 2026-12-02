import type { ReactNode } from "react";

export type PolicySection = { id: string; title: string; body: ReactNode };

/** Reading layout for the privacy policy and terms: title, date, contents and sections. */
export default function PolicyLayout({
  title,
  updated,
  intro,
  sections,
}: {
  title: string;
  updated: string;
  intro: ReactNode;
  sections: PolicySection[];
}) {
  return (
    <main id="content" className="policy">
      <header className="policy-head">
        <h1>{title}</h1>
        <p className="policy-date">Last updated {updated}</p>
      </header>
      <nav className="toc" aria-labelledby="toc-title">
        <h2 id="toc-title">On this page</h2>
        <ol>
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{s.title}</a>
            </li>
          ))}
        </ol>
      </nav>
      <article className="policy-body">
        <div className="policy-intro">{intro}</div>
        {sections.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`}>
            <h2 id={`${s.id}-title`}>{s.title}</h2>
            {s.body}
          </section>
        ))}
      </article>
    </main>
  );
}
