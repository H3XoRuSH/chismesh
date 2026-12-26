import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "./style.css";

const description =
  "Pick two neighbors and get the barangay talking in three rounds. Play unlimited Filipino logic puzzles at your own pace.";

export const metadata: Metadata = {
  metadataBase: new URL("https://chismesh.bygab.dev"),
  title: "ChisMesh",
  description,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "ChisMesh",
    title: "ChisMesh",
    description,
  },
  twitter: {
    card: "summary",
    title: "ChisMesh",
    description,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
