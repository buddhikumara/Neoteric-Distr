import { createFileRoute } from "@tanstack/react-router";
import { ErpApp } from "@/components/ErpApp";

// No head() here: the home route inherits title/description/og/twitter from
// __root.tsx, and ships no og:image so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "Neoteric Distribution Management System" },
      { name: "description", content: "Enterprise distribution management for sales, inventory, delivery and collections." },
      { property: "og:title", content: "Neoteric Distribution Management System" },
      { property: "og:description", content: "Enterprise distribution management for sales, inventory, delivery and collections." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

// IMPORTANT: Replace this placeholder. See ./README.md for routing conventions.
function Index() {
  return <ErpApp />;
}
