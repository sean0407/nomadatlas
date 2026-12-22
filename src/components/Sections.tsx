/** 說明文字頁：標題加幾段文字 */
export function Sections({ items }: { items: [string, string[]][] }) {
  return items.map(([title, paragraphs]) => (
    <section key={title}>
      <h2>{title}</h2>
      {paragraphs.map((p) => <p key={p}>{p}</p>)}
    </section>
  ));
}
