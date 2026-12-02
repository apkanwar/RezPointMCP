import type { ReactNode } from "react";

export type PolicySection = { id: string; title: string; body: ReactNode };

/** The privacy policy and terms page layout: one card with a centred title, the date and the sections. */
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
      <article className="policy-card">
        <h1>{title}</h1>
        <p className="policy-date">Last Updated: {updated}</p>
        {intro}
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
