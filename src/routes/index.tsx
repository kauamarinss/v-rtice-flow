import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Vértice Flow" },
      { name: "description", content: "Vértice Flow — projeto base." },
      { property: "og:title", content: "Vértice Flow" },
      { property: "og:description", content: "Vértice Flow — projeto base." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-center">
      <h1 className="text-4xl font-semibold tracking-tight text-foreground">Vértice Flow</h1>
      <p className="text-muted-foreground">Projeto base pronto para começar.</p>
    </main>
  );
}
