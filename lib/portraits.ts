import { names } from "./game.ts";

const columns = 8;
export const tile = 32;
export const sheetWidth = columns * tile;
export const sheetHeight = Math.ceil(names.length / columns) * tile;

export function portraitPosition(id: number) {
  return { x: (id % columns) * tile, y: Math.floor(id / columns) * tile };
}
