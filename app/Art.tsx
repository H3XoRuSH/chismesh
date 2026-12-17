import { createContext, useContext } from "react";
import { names } from "../lib/game";
import {
  portraitPosition,
  sheetHeight,
  sheetWidth,
  tile,
} from "../lib/portraits";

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

export const portraitSheet =
  (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/portraits.svg";
export const PortraitsAvailable = createContext(true);

// Unmodified Microsoft Fluent Emoji assets. License at /fluent/LICENSE.txt.
export function Face({ id }: { id: number }) {
  const available = useContext(PortraitsAvailable);
  const { x, y } = portraitPosition(id);
  return (
    <svg
      className="face"
      aria-hidden="true"
      viewBox={`${x} ${y} ${tile} ${tile}`}
      style={{ backgroundColor: palette[id % palette.length] }}
    >
      {available ? (
        <image href={portraitSheet} width={sheetWidth} height={sheetHeight} />
      ) : (
        <text x={x + tile / 2} y={y + 21} textAnchor="middle" fontSize="16">
          {names[id][0]}
        </text>
      )}
    </svg>
  );
}
