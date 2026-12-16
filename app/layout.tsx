import "@fontsource-variable/inter";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "./style.css";

export const metadata = {
  title: "ChisMesh",
  description:
    "Pick two neighbors and get the barangay talking in three rounds. Play unlimited Filipino logic puzzles at your own pace.",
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
