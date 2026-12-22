import type { MetadataRoute } from "next";
import { getCopy } from "@/i18n";
import { BRAND } from "@/lib/site";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND, short_name: BRAND, description: getCopy("en").metaDescription, start_url: "/", display: "standalone", background_color: "#f3f6f5", theme_color: "#18303f",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
}
