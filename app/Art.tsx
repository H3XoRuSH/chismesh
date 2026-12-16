import { names } from "../lib/game";

const palette = [
  "#ff99b0",
  "#ffcb66",
  "#a7dcff",
  "#cbb3ff",
  "#ffbe9c",
  "#dec2ff",
  "#ff9d94",
  "#b3e883",
  "#fcdb6d",
  "#b1bbff",
  "#91e0eb",
  "#fc9ecc",
  "#b6e699",
  "#ffcc66",
  "#87d7fc",
  "#ffc099",
];

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

// Unmodified Microsoft Fluent Emoji assets. License at /fluent/LICENSE.txt.
export function Face({ id }: { id: number }) {
  return (
    <img
      className="face"
      alt=""
      draggable={false}
      style={{ backgroundColor: palette[id % palette.length] }}
      src={basePath + "/fluent/" + names[id].toLowerCase() + ".svg"}
    />
  );
}
