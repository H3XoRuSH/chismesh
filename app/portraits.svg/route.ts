import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { names } from "../../lib/game";
import { portraitPosition, sheetHeight, sheetWidth } from "../../lib/portraits";

export const dynamic = "force-static";

// Assemble the original Fluent Emoji SVGs in cast order at export time.
export async function GET() {
  const portraits = await Promise.all(
    names.map(async (name, id) => {
      const path = join(
        process.cwd(),
        "public",
        "fluent",
        name.toLowerCase() + ".svg",
      );
      const svg = await readFile(path, "utf8");
      const { x, y } = portraitPosition(id);
      return `<g transform="translate(${x} ${y})">${svg}</g>`;
    }),
  );
  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth}" height="${sheetHeight}" viewBox="0 0 ${sheetWidth} ${sheetHeight}">${portraits.join("")}</svg>`,
    { headers: { "Content-Type": "image/svg+xml" } },
  );
}
