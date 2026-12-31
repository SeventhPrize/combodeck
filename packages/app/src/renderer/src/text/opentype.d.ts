// The part of opentype.js 2 that text-to-outlines uses (the package ships no types).
declare module 'opentype.js' {
  export interface PathCommand {
    type: 'M' | 'L' | 'C' | 'Q' | 'Z';
    x?: number;
    y?: number;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
  }
  export interface Path {
    commands: PathCommand[];
  }
  export interface Glyph {
    index: number;
    getPath(x: number, y: number, fontSize: number): Path;
  }
  export interface Font {
    unitsPerEm: number;
    charToGlyph(char: string): Glyph;
    tables: { post?: { underlinePosition: number; underlineThickness: number }; os2?: { yStrikeoutPosition: number; yStrikeoutSize: number } };
  }
  export function parse(buffer: ArrayBuffer): Font;
}
