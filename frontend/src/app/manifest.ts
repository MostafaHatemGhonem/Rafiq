import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "رفيق — منصة الصحبة الصالحة والمتابعة اليومية للعبادات",
    short_name: "رفيق",
    description:
      "نتعاون على الطاعة، ونذكر بعضنا بالآخرة، ونساعد بعضنا على الاستمرار.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    dir: "rtl",
    lang: "ar",
    background_color: "#FAF8F4",
    theme_color: "#0F5E4C",
    icons: [
      {
        src: "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
