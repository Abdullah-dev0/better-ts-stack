import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold">Welcome to TanStack Start</h1>
    </main>
  );
}
