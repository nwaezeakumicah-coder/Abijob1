import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Abijob",
    short_name: "Abijob",
    description: "Discover jobs, connect with skilled professionals and grow your opportunities.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8f3",
    theme_color: "#103c2b",
    orientation: "portrait-primary",
    categories: ["business", "productivity"],
  };
}
