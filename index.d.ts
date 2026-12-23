// Type definitions for @openlibsdev/image-editor 1.1.0: the library (src/image-editor.js).
// Made from the library's own exports. Documentation: https://openlibs.dev/en/lib/image-editor/

/** Data and helpers of the image editor: color palette, shapes, color conversion and named colors in 29 languages. */
declare const ImageEditor: {
  /** Name and version of the library: {name, version}. */
  readonly APP: { readonly name: string; readonly version: string; readonly created?: string; readonly [key: string]: any };
  /** Names of the object properties saved with a project besides the standard ones (name, lock, id, blend mode). */
  readonly EXTRA: readonly any[];
  /** Default layer names by object type (rectangle, ellipse, text, image, group, …). */
  readonly LBL: Record<string, any>;
  /** Default palette. */
  readonly PALETTE: readonly any[];
  /** Shapes. */
  readonly SHAPES: Record<string, any>;
  /** Finds a named color by its name in the given language ("dark blue" → #00008b). */
  readonly findNamedColor: (text?: any, lang?: any) => Promise<any>;
  /** Color with transparency. */
  readonly hexA: (hex?: any, a?: any) => any;
  /** Lists the named colors with their names in the given language. */
  readonly listNamedColors: (lang?: any) => Promise<any>;
  /** Labels of the color field in the given language (the texts of the color picker), English for a missing language. */
  readonly namedColorTexts: (lang?: any) => Promise<any>;
  /** Points of a star shape. */
  readonly starPoints: () => any;
  /** Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values. */
  readonly textFontData: Record<string, any>;
  /** Any CSS color → #rrggbb. */
  readonly toHex: (c?: any) => any;
};
export default ImageEditor;

export declare const APP: typeof ImageEditor["APP"];
export declare const EXTRA: typeof ImageEditor["EXTRA"];
export declare const LBL: typeof ImageEditor["LBL"];
export declare const PALETTE: typeof ImageEditor["PALETTE"];
export declare const SHAPES: typeof ImageEditor["SHAPES"];
export declare const findNamedColor: typeof ImageEditor["findNamedColor"];
export declare const hexA: typeof ImageEditor["hexA"];
export declare const listNamedColors: typeof ImageEditor["listNamedColors"];
export declare const namedColorTexts: typeof ImageEditor["namedColorTexts"];
export declare const starPoints: typeof ImageEditor["starPoints"];
export declare const textFontData: typeof ImageEditor["textFontData"];
export declare const toHex: typeof ImageEditor["toHex"];
