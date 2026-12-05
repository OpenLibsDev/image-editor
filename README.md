# ImageEditor

**Data and helpers of the image editor: color palette, shapes, color conversion and named colors in 29 languages.**

[Live demo](https://openlibs.dev/en/app/image-editor/) · [Documentation](https://openlibs.dev/en/lib/image-editor/) · [npm](https://www.npmjs.com/package/@openlibsdev/image-editor) · [All packages of @openlibsdev](https://www.npmjs.com/org/openlibsdev) · [All OpenLibs libraries](https://openlibs.dev/en/lib/)

An ES module without a UI, the engine of the free [Image editor app](https://openlibs.dev/en/app/image-editor/) on OpenLibs. It runs in the browser; files are processed locally and are not uploaded anywhere. The library has no interface texts, so the language of your UI is up to you.

## Install

```sh
npm install @openlibsdev/image-editor
```

```js
import ImageEditor from "@openlibsdev/image-editor";
```

Or straight in a page, without a build step (jsDelivr resolves the dependencies):

```html
<script type="module">
  import ImageEditor from "https://cdn.jsdelivr.net/npm/@openlibsdev/image-editor@1.0.0/+esm";
</script>
```

### Files loaded at run time

The library loads some files only when they are needed (`@imagemagick/magick-wasm/magick.wasm`, `google-fonts/`, `dejavu-fonts/`). It finds them through the page's import map, so add these entries (or point them at your own copies):

```html
<script type="importmap">
{
  "imports": {
    "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
    "google-fonts/": "https://fonts.googleapis.com/",
    "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/"
  }
}
</script>
```

## Usage

```js
import ImageEditor from "@openlibsdev/image-editor";

console.log(ImageEditor.toHex("rgb(13, 110, 253)"));   // "#0d6efd"
console.log(ImageEditor.hexA("#0d6efd", 0.5));
const color = await ImageEditor.findNamedColor("dark blue", "en");
```

## API

- `ImageEditor.toHex(c)` — Any CSS color → #rrggbb.
- `ImageEditor.hexA(hex, a)` — Color with transparency.
- `ImageEditor.PALETTE` — Default palette.
- `ImageEditor.SHAPES` — Shapes.
- `ImageEditor.starPoints()` — Points of a star shape.
- `ImageEditor.findNamedColor(text, lang)` — Finds a named color by its name in the given language ("dark blue" → #00008b).
- `ImageEditor.listNamedColors(lang)` — Lists the named colors with their names in the given language.
- `ImageEditor.EXTRA` — Names of the object properties saved with a project besides the standard ones (name, lock, id, blend mode).
- `ImageEditor.LBL` — Default layer names by object type (rectangle, ellipse, text, image, group, …).
- `ImageEditor.namedColorTexts(lang)` — Labels of the color field in the given language (the texts of the color picker), English for a missing language.
- `ImageEditor.textFontData` — Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values.
- `ImageEditor.APP` — Name and version of the library: {name, version}.


The full reference, in 29 languages: https://openlibs.dev/en/lib/image-editor/ · TypeScript types: `index.d.ts`.


## Dependencies

| Package | Version | License |
|---|---|---|

| `@openlibsdev/font-forge` | `^1.0.0` | MIT |
| `@openlibsdev/image-forge` | `^1.0.0` | MIT |


Every third-party component and its license: https://openlibs.dev/en/licenses/


## Browser support

Current Chrome, Edge, Firefox and Safari (desktop and mobile). The library is an ES module and needs a browser or a bundler that resolves bare imports.


## License

MIT © OpenLibsDev. Third-party dependencies keep their own licenses (listed above).
