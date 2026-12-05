/*!
 * image-editor - data and pure functions of the image editor (ESM).
 * No DOM and no canvas: colours, shape geometry, the palette and preset
 * shapes, default layer names by object type.
 *
 * License: MIT.
 *
 * Live demo:     https://openlibs.dev/en/app/image-editor/
 * Documentation: https://openlibs.dev/en/lib/image-editor/
 * Source:        https://github.com/OpenLibsDev/image-editor
 */
// ImageMagick's named colors for the color pickers come from image-forge
import { listNamedColors, namedColorTexts, findNamedColor } from "@openlibsdev/image-forge";
// the data of the text + font block comes from font-forge
import { textFontData } from "@openlibsdev/font-forge";

// canvas object properties saved with the project
const EXTRA=['name','locked','id','globalCompositeOperation'];

// "#rrggbb" + opacity -> "rgba(...)"
const hexA=(hex,a)=>{const n=parseInt(hex.slice(1),16);return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`;};

// any CSS colour #rgb / #rrggbb / rgb(...) -> "#rrggbb"
function toHex(c){if(!c)return '#000000';if(c[0]==='#')return c.length===4?'#'+c[1]+c[1]+c[2]+c[2]+c[3]+c[3]:c.slice(0,7);const m=c.match(/\d+(\.\d+)?/g);if(m&&m.length>=3)return '#'+m.slice(0,3).map(n=>Math.round(+n).toString(16).padStart(2,'0')).join('');return '#000000';}

// points of a five-pointed star in the unit circle
function starPoints(){const p=[];for(let i=0;i<10;i++){const a=Math.PI/5*i-Math.PI/2;const rad=i%2?0.45:1;p.push({x:rad*Math.cos(a),y:rad*Math.sin(a)});}return p;}

// default layer names by object type
const LBL={rect:'Rectangle',ellipse:'Ellipse',triangle:'Triangle',line:'Line',path:'Curve',polyline:'Curve',polygon:'Shape','i-text':'Text',image:'Image',group:'Group'};

const PALETTE=['#000000','#ffffff','#ef4444','#f97316','#f59e0b','#eab308','#22c55e','#10b981','#06b6d4','#3b82f6','#6d5efc','#a855f7','#ec4899','#78716c'];

// preset shapes: id -> SVG path in a 24x24 box
const SHAPES={
  heart:'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54z',
  star:'M12 2l3 6.5 7 .8-5 4.9 1.3 7L12 18l-6.6 3.2 1.3-7-5-4.9 7-.8z',
  hexagon:'M12 2 L21 7 L21 17 L12 22 L3 17 L3 7 Z',
  diamond:'M12 2 L20 12 L12 22 L4 12 Z',
  bolt:'M13 2 L4 14 h6 l-1 8 9-12 h-6 z',
  plus:'M11 2 h2 v9 h9 v2 h-9 v9 h-2 v-9 H2 v-2 h9 z',
  arrow:'M2 10 h13 V6 l7 6 -7 6 v-4 H2 z',
  cloud:'M19 18 H7 A4 4 0 0 1 7 10 a6 6 0 0 1 11.4 1.5 A3.5 3.5 0 0 1 19 18 z',
  triangle:'M12 3 l9 16 H3 z',
  bubble:'M4 4 h16 a2 2 0 0 1 2 2 v9 a2 2 0 0 1 -2 2 H9 l-5 4 v-4 a2 2 0 0 1 -2 -2 V6 a2 2 0 0 1 2 -2 z',
};

const APP = { name: "Image-Editor", version: "1.0.0" };
const ImageEditor = { APP, EXTRA, hexA, toHex, starPoints, LBL, PALETTE, SHAPES, listNamedColors, namedColorTexts, findNamedColor, textFontData };
export default ImageEditor;
export { APP, EXTRA, hexA, toHex, starPoints, LBL, PALETTE, SHAPES, listNamedColors, namedColorTexts, findNamedColor, textFontData };
