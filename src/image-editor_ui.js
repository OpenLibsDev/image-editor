/*!
 * image-editor_ui — the image editor app: its template (image-editor_tpl.html, in App-Kit's frame) bound to the
 * canvas (Fabric.js): tools, colors, brush, text, objects, alignment, fill, shapes, filters, layers, canvas size.
 * Re-exports image-editor.js.
 *
 *   init({ lang, mount }) -> Promise<App-Kit app>      mount: where the app goes when the page does not hold it yet
 *
 * What every app has (the frame, texts, intro, help, journal, project file, autosave, Ctrl+S / O / J, footer) comes
 * from App-Kit; the canvas undo and the editor's own shortcuts stay here. The palette, the shape library and the
 * layer list are copies of the template's pieces (swatch, shape, layer), so this file has no HTML or CSS of its own.
 * Images are opened and saved through image-forge, fonts through font-forge.
 *
 * License: MIT (Fabric.js - MIT).
 */
import { createApp } from "@openlibsdev/app-kit";
import * as fabricNS from "fabric";
import FontForge from "@openlibsdev/font-forge";
import ImageEditor, { EXTRA, hexA, toHex, starPoints, LBL, PALETTE, SHAPES } from "./image-editor.js";
import { autoEnhance } from "@openlibsdev/app-kit/shared/color-picker.js";
import { mountSaveBlock, mountBackground, openImageFile } from "@openlibsdev/image-forge/ui";
import { mountTextFont } from "@openlibsdev/app-kit/shared/text-font.js";

/* this module: the library (all of it, by name and in the default export) and the app's interface, init() */
export * from "./image-editor.js";
export default Object.assign({ init: init }, ImageEditor);
export { init };

const fabric = fabricNS.fabric || (fabricNS.default && fabricNS.default.fabric) || fabricNS.default || fabricNS;
// fabric 5 gives the canvas the text baseline 'alphabetical', a name canvases refuse (a console warning at every
// drawing of a text, the baseline staying 'alphabetic'): the same styles, with the valid name
if (fabric.Text && fabric.Text.prototype._setTextStyles) fabric.Text.prototype._setTextStyles = function (ctx, charStyle, forMeasuring) {
  ctx.textBaseline = this.path ? ({ center: 'middle', ascender: 'top', descender: 'bottom' }[this.pathAlign] || 'alphabetic') : 'alphabetic';
  ctx.font = this._getFontDeclaration(charStyle, forMeasuring);
};

/* The <head> is built from the shared template, so this module adds its
   own stylesheet at load time instead of a static <link> in the page. */
(function injectOwnCss() {
  if (document.querySelector('link[href$="image-editor.css"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = new URL("./image-editor.css", import.meta.url).href;   // next to this module, wherever the page is
  document.head.appendChild(link);
})();

let _inited = false;

/* ---------- UI text (App-Kit: locales/<lang>.json, the page language, intro, help, journal, autosave, shortcuts) ---------- */
let app = null;
function T(key, params) { return app ? app.t(key, params) : key; }
const piece = name => app.piece(name);   // a copy of a piece of image-editor_tpl.html, in the current language

function init(opts) {
  if (_inited) return Promise.reject(new Error("image-editor: init() was already called"));
  _inited = true;
  opts = opts || {};
  let api = null;   // what start() returns: getWork, restoreWork, getProject, openProject, fileBase, refreshText, redraw
  return createApp({
    slug: "image-editor", name: ImageEditor.APP.name, version: ImageEditor.APP.version, base: new URL("./", import.meta.url), lang: opts.lang || "en",
    template: opts.template || new URL("./image-editor_tpl.html", import.meta.url), mount: opts.mount,
    features: { undo: "own" },     // the canvas keeps its own undo (fabric's JSON of every step)
    // the project file (Export / Import): { w, h, bg, data } — the canvas size, its background and fabric's JSON of the objects
    state: { get: () => api ? api.getProject() : null, set: s => { if (api) api.openProject(s); } },
    project: { name: () => (api ? api.fileBase() : "canvas") + "-project.json", build: () => api.getProject(), parse: d => d && d.data ? d : null },
    work: {
      get: () => api ? api.getWork() : null, restore: saved => { if (api) api.restoreWork(saved); },
      // earlier versions kept autosave in localStorage under "holst:auto"
      legacy: () => { const v = JSON.parse(localStorage.getItem("holst:auto")); return v && v.data ? { savedAt: null, data: v } : null; }
    },
    onText: () => { if (api) api.refreshText(); }   // App-Kit has put the data-i18n texts; the layer names here
  }).then(a => {
    app = a;
    // every color input: Pickr + ImageMagick's named colors (data: image-editor.js, from image-forge.js)
    autoEnhance({ colors: ImageEditor.listNamedColors, texts: ImageEditor.namedColorTexts });
    api = start(() => app.touch());
    document.addEventListener("app:theme", () => api.redraw());
    return app;
  });
}

function start(onChange) {

  const canvas=new fabric.Canvas('c',{width:1000,height:640,backgroundColor:null,preserveObjectStacking:true,selection:true});
  const state={tool:'select',stroke:'#5b5be6',fill:'#a78bfa',fillOn:false,width:6,opacity:1,bg:'transparent',brush:'pencil'};
  const grid={size:20,show:false,snap:false};
  let guidesOn=true, smartGuides=[];
  let twoFActive=false, lastGestureEnd=0;
  const $=id=>document.getElementById(id);
  let toastTimer;
  /* journal (src/app-kit/app-kit.js (createJournal), the same window in every module): every toast and every error */
  const journal=app.journal;
  function jlog(level,m){journal.add(level,m);}
  window.addEventListener('error',e=>jlog('error',e.message));
  window.addEventListener('unhandledrejection',e=>jlog('error',e.reason&&e.reason.message?e.reason.message:String(e.reason)));
  function toast(m){jlog('info',m);const t=$('toast');t.textContent=m;t.classList.remove('opacity-0');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.add('opacity-0'),1600);}
  const serialize=()=>JSON.stringify(canvas.toJSON(EXTRA));

  /* ---------- Work for the page's autosave ----------
     null while the canvas is empty, so opening the page never overwrites
     earlier work. */
  const getWork=()=>canvas.getObjects().some(o=>!o._helper)?{w:canvas.getWidth(),h:canvas.getHeight(),bg:state.bg,data:serialize()}:null;
  function autosave(){onChange();}

  /* ---------- History ---------- */
  let history=[],redo=[],restoring=false;
  function snapshot(){if(restoring)return;redo=[];history.push(serialize());if(history.length>80)history.shift();hbtns();autosave();}
  function hbtns(){$('undoBtn').disabled=history.length<=1;$('redoBtn').disabled=!redo.length;}
  function doUndo(){if(history.length<=1)return;redo.push(history.pop());load(history[history.length-1]);}
  function doRedo(){if(!redo.length)return;const s=redo.pop();history.push(s);load(s);}
  function load(str){restoring=true;canvas.loadFromJSON(str,()=>{canvas.renderAll();restoring=false;applySelectable();hbtns();refreshLayers();syncBg();});}

  /* ---------- Naming ---------- */
  let counter=0;
  function ensureName(o){if(!o.name){counter++;o.name=(LBL[o.type]?T('lbl_'+o.type):T('obj'))+' '+counter;}}

  /* ---------- Tools ---------- */
  function setTool(tool){
    if(state.tool==='crop'&&tool!=='crop')cancelCrop(true);
    if(state.tool==='pen'&&tool!=='pen')penCancel();
    state.tool=tool;
    document.querySelectorAll('.tool[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));
    const drawing=(tool==='brush'||tool==='eraser');
    canvas.isDrawingMode=drawing;canvas.selection=(tool==='select');
    if(drawing)buildBrush(tool);
    // the text tool: a click on the canvas puts the text there, a click on a text edits it (see mouse:down)
    if(tool==='crop'){startCrop();return;}
    $('penBar').classList.toggle('d-none',tool!=='pen');
    applySelectable();
    canvas.defaultCursor=(tool==='select')?'default':(tool==='pipette'?'copy':(tool==='text'?'text':'crosshair'));
    canvas.requestRenderAll();
  }
  function buildBrush(tool){
    let b;
    if(state.brush==='spray')b=new fabric.SprayBrush(canvas);
    else if(state.brush==='circle')b=new fabric.CircleBrush(canvas);
    else b=new fabric.PencilBrush(canvas);
    b.width=state.width;
    b.color=tool==='eraser'?(state.bg==='transparent'?'rgba(140,140,155,.55)':state.bg):hexA(state.stroke,state.opacity);
    canvas.freeDrawingBrush=b;
  }
  function applySelectable(){const s=state.tool==='select',tx=state.tool==='text';canvas.forEachObject(o=>{if(o._helper)return;if(o.locked){o.selectable=false;o.evented=false;return;}const on=s||(tx&&o.type==='i-text');o.selectable=on;o.evented=on;});if(!s)canvas.discardActiveObject();}
  document.querySelectorAll('.tool[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));

  /* ---------- Shapes / arrow ---------- */
  let shape=null,ox=0,oy=0;const shapeTools=['rect','circle','triangle','line','star','arrow'];
  canvas.on('mouse:down',o=>{
    if(twoFActive)return;
    if(state.tool==='pipette'){pickColor(o.e);return;}
    if(state.tool==='pen'){penClick(o.e);return;}
    if(state.tool==='text'&&!o.e.altKey){textClick(o);return;}
    if(!shapeTools.includes(state.tool)||o.e.altKey)return;
    const p=canvas.getPointer(o.e);ox=p.x;oy=p.y;
    const c={left:ox,top:oy,stroke:state.stroke,strokeWidth:state.width,fill:state.fillOn?state.fill:'transparent',opacity:state.opacity,strokeUniform:true,originX:'left',originY:'top'};
    if(state.tool==='rect')shape=new fabric.Rect({...c,width:0,height:0});
    else if(state.tool==='circle')shape=new fabric.Ellipse({...c,rx:0,ry:0});
    else if(state.tool==='triangle')shape=new fabric.Triangle({...c,width:0,height:0});
    else if(state.tool==='line'||state.tool==='arrow'){shape=new fabric.Line([ox,oy,ox,oy],{stroke:state.stroke,strokeWidth:state.width,opacity:state.opacity,strokeUniform:true});shape._arrow=(state.tool==='arrow');}
    else if(state.tool==='star')shape=new fabric.Polygon(starPoints(),{...c,left:ox,top:oy,originX:'center',originY:'center'});
    if(shape)canvas.add(shape);
  });
  canvas.on('mouse:move',o=>{
    if(twoFActive)return;
    if(state.tool==='pen'&&penPts.length){penPreviewTo(canvas.getPointer(o.e));return;}
    if(!shape)return;const p=canvas.getPointer(o.e);
    if(shape.type==='line')shape.set({x2:p.x,y2:p.y});
    else if(state.tool==='circle')shape.set({rx:Math.abs(p.x-ox)/2,ry:Math.abs(p.y-oy)/2,left:Math.min(p.x,ox),top:Math.min(p.y,oy)});
    else if(state.tool==='star'){const r=Math.max(Math.abs(p.x-ox),Math.abs(p.y-oy),4);shape.set({scaleX:r,scaleY:r});}
    else shape.set({width:Math.abs(p.x-ox),height:Math.abs(p.y-oy),left:Math.min(p.x,ox),top:Math.min(p.y,oy)});
    canvas.requestRenderAll();
  });
  canvas.on('mouse:up',()=>{
    if(!shape)return;
    if(shape._arrow){const x1=shape.x1,y1=shape.y1,x2=shape.x2,y2=shape.y2;canvas.remove(shape);shape=null;if(Math.hypot(x2-x1,y2-y1)>5)makeArrow(x1,y1,x2,y2);return;}
    const tiny=shape.type!=='line'&&(shape.width<3&&shape.height<3&&!(shape.rx>2)&&!(shape.scaleX>3));
    if(tiny)canvas.remove(shape);else{ensureName(shape);shape.setCoords();snapshot();}
    shape=null;
  });
  function makeArrow(x1,y1,x2,y2){
    const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);if(len<5)return;
    const ux=dx/len,uy=dy/len,nx=-uy,ny=ux;
    const headLen=Math.min(len,Math.max(14,state.width*3.4)),hw=headLen*0.42,sw=Math.max(2,state.width)/2;
    const bx=x2-ux*headLen,by=y2-uy*headLen;
    const pts=[
      {x:x1+nx*sw,y:y1+ny*sw},{x:bx+nx*sw,y:by+ny*sw},{x:bx+nx*hw,y:by+ny*hw},
      {x:x2,y:y2},{x:bx-nx*hw,y:by-ny*hw},{x:bx-nx*sw,y:by-ny*sw},{x:x1-nx*sw,y:y1-ny*sw}
    ];
    const p=new fabric.Polygon(pts,{fill:state.stroke,opacity:state.opacity,strokeWidth:0});
    counter++;p.name=T('lbl_arrow')+' '+counter;setTool('select');
    canvas.add(p).setActiveObject(p);canvas.requestRenderAll();snapshot();refreshLayers();
  }
  canvas.on('path:created',e=>{if(twoFActive||Date.now()-lastGestureEnd<350){canvas.remove(e.path);return;}if(state.tool==='eraser'&&state.bg==='transparent'){e.path.set({stroke:'#000000',globalCompositeOperation:'destination-out'});e.path.name=T('lbl_eraser')+' '+(++counter);canvas.requestRenderAll();}ensureName(e.path);snapshot();});
  canvas.on('object:modified',()=>{smartGuides=[];snapshot();});

  /* ---------- Pen (bezier/polyline) ---------- */
  let penPts=[],penPrev=null,penLastTap=0,penLastPt=null;
  function penClick(e){
    const p=canvas.getPointer(e);
    if(penPts.length>1){const f=penPts[0];if(Math.hypot(p.x-f.x,p.y-f.y)<16){penFinish(true);return;}}
    const now=Date.now();
    if(penPts.length>=2&&penLastPt&&now-penLastTap<350&&Math.hypot(p.x-penLastPt.x,p.y-penLastPt.y)<20){penPts.pop();penFinish(false);return;}
    penLastTap=now;penLastPt={x:p.x,y:p.y};
    penPts.push({x:p.x,y:p.y});drawPenPrev(penPts);
  }
  function penPreviewTo(p){drawPenPrev(penPts.concat([{x:p.x,y:p.y}]));}
  function drawPenPrev(pts){
    if(penPrev){canvas.remove(penPrev);penPrev=null;}
    if(pts.length<1)return;
    penPrev=new fabric.Polyline(pts,{stroke:state.stroke,strokeWidth:state.width,fill:'',strokeUniform:true,selectable:false,evented:false,objectCaching:false,_helper:true,excludeFromExport:true});
    canvas.add(penPrev);canvas.requestRenderAll();
  }
  function penFinish(close){
    if(penPrev){canvas.remove(penPrev);penPrev=null;}
    if(penPts.length<2){penPts=[];return;}
    const opt={stroke:state.stroke,strokeWidth:state.width,fill:close&&state.fillOn?state.fill:'',opacity:state.opacity,strokeUniform:true};
    const obj=close?new fabric.Polygon(penPts.slice(),opt):new fabric.Polyline(penPts.slice(),opt);
    ensureName(obj);penPts=[];penLastPt=null;setTool('select');canvas.add(obj).setActiveObject(obj);canvas.requestRenderAll();snapshot();refreshLayers();
  }
  function penCancel(){if(penPrev){canvas.remove(penPrev);penPrev=null;}penPts=[];penLastPt=null;canvas.requestRenderAll();}
  $('penDone').onclick=()=>penFinish(false);

  /* ---------- Pipette ---------- */
  function pickColor(e){
    let hex=null;
    try{
      const ctx=canvas.contextContainer||canvas.getContext();
      const r=canvas.getRetinaScaling();
      const rect=canvas.upperCanvasEl.getBoundingClientRect();
      const x=Math.round((e.clientX-rect.left)*r),y=Math.round((e.clientY-rect.top)*r);
      const d=ctx.getImageData(x,y,1,1).data;
      if(d[3]>0)hex='#'+[d[0],d[1],d[2]].map(v=>v.toString(16).padStart(2,'0')).join('');
    }catch(err){hex=null;}
    if(!hex){
      const p=canvas.getPointer(e),objs=canvas.getObjects().filter(o=>!o._helper);
      for(let i=objs.length-1;i>=0;i--){const o=objs[i];if(o.containsPoint&&o.containsPoint(new fabric.Point(p.x,p.y))){const c=o.fill||o.stroke;if(typeof c==='string'&&c!=='transparent'){hex=toHex(c);}break;}}
      if(!hex&&state.bg&&state.bg!=='transparent')hex=toHex(state.bg);
    }
    if(hex){state.stroke=hex;$('strokeColor').value=hex;toast(T('t_color',{v:hex}));}
    else toast(T('t_transparent_here'));
    setTool('select');
  }

  /* ---------- Text ---------- */
  // New text uses font-forge's default family for the page's language (Zakon Text
  // or DejaVu Sans); Inter stays in the list. Until the font arrives the browser
  // draws a system font, then the texts are measured again.
  const TEXT_FAMILY=FontForge.DEFAULT_FAMILY;
  try{FontForge.defineGoogleFamily('Inter',[400,700]);}catch(e){}
  FontForge.useFamily(TEXT_FAMILY,{bold:true}).then(()=>{canvas.getObjects().forEach(o=>{if(o.type==='i-text'&&o.fontFamily===TEXT_FAMILY)remeasure(o);});}).catch(()=>{});
  // one click with the text tool: on a text it edits that text, elsewhere it adds a new text at the pointer; then back to Select
  function textClick(o){
    const tg=o.target;setTool('select');
    if(tg&&tg.type==='i-text'){canvas.setActiveObject(tg);tg.enterEditing();tg.setCursorByClick(o.e);canvas.requestRenderAll();return;}
    addText(canvas.getPointer(o.e));
  }
  function addText(at){const t=new fabric.IText(T('text_default'),{left:at?at.x:canvas.getWidth()/2,top:at?at.y:canvas.getHeight()/2,originX:at?'left':'center',originY:'center',fill:state.stroke,fontFamily:TEXT_FAMILY,fontWeight:600,fontSize:42,opacity:state.opacity});ensureName(t);canvas.add(t).setActiveObject(t);t.enterEditing();t.selectAll();canvas.requestRenderAll();snapshot();}
  const activeText=()=>{const o=canvas.getActiveObject();return o&&o.type==='i-text'?o:null;};
  /* text + font: the site's shared block (src/shared/text-font.js), fed with
     image-editor.js's textFontData (from font-forge.js). Units are fabric.js's:
     letter spacing in 1/1000 em. */
  let textBlock=null;
  const isBold=o=>o.fontWeight==='bold'||Number(o.fontWeight)>=600;
  function syncTextBlock(o){if(textBlock&&o)textBlock.setState({text:o.text,family:o.fontFamily,size:o.fontSize,bold:isBold(o),italic:o.fontStyle==='italic',underline:!!o.underline,letterSpacing:o.charSpacing||0,lineHeight:o.lineHeight||1.16});}
  function remeasure(t){if(fabric.util&&fabric.util.clearFabricFontCache)fabric.util.clearFabricFontCache(t.fontFamily);t.dirty=true;if(t.initDimensions)t.initDimensions();t.setCoords();canvas.requestRenderAll();}
  mountTextFont($('ieTextFont'),{data:ImageEditor.textFontData,value:{family:TEXT_FAMILY,size:42,bold:true},textRows:3,extra:$('ieTextAlign'),
    size:{min:8,max:200,step:1,unit:'px'},letterSpacing:{min:-100,max:800,step:10,unit:'‰'},lineHeight:{min:0.7,max:2.5,step:0.02},
    onInput:(st,key)=>{const t=activeText();if(!t)return;
      if(key==='text')t.set('text',st.text);
      else if(key==='family')t.set('fontFamily',st.family);
      else if(key==='size')t.set('fontSize',st.size);
      else if(key==='bold')t.set('fontWeight',st.bold?'bold':'normal');
      else if(key==='italic')t.set('fontStyle',st.italic?'italic':'normal');
      else if(key==='underline')t.set('underline',st.underline);
      else if(key==='letterSpacing')t.set('charSpacing',st.letterSpacing);
      else if(key==='lineHeight')t.set('lineHeight',st.lineHeight);
      remeasure(t);},          // 'font' (the file for family + bold/italic is loaded): just measure again
    onChange:()=>{if(activeText())snapshot();},
    onUpload:()=>toast(T('t_font_added'))
  }).then(b=>{textBlock=b;const t=activeText();if(t)syncTextBlock(t);});
  canvas.on('text:changed',e=>{if(textBlock&&e.target===activeText())textBlock.setState({text:e.target.text});});
  // the alignment button shows the text's alignment (one of its three icons)
  function alignIcon(a){$('tAlign').querySelectorAll('[data-align]').forEach(i=>i.classList.toggle('d-none',i.dataset.align!==(a||'left')));}
  $('tAlign').onclick=()=>{const t=activeText();if(!t)return;const seq=['left','center','right'];const i=(seq.indexOf(t.textAlign)+1)%3;t.set('textAlign',seq[i]);alignIcon(seq[i]);canvas.requestRenderAll();snapshot();};

  /* ---------- Palette & colors ---------- */
  PALETTE.forEach(c=>{const s=piece('swatch');s.style.background=c;s.title=c;s.setAttribute('aria-label',c);s.onclick=()=>{state.stroke=c;$('strokeColor').value=c;applyColor('stroke',c);};$('palette').appendChild(s);});
  $('strokeColor').oninput=e=>{state.stroke=e.target.value;applyColor('stroke',e.target.value);if(canvas.freeDrawingBrush&&state.tool==='brush')canvas.freeDrawingBrush.color=hexA(e.target.value,state.opacity);};
  $('fillColor').oninput=e=>{state.fill=e.target.value;applyColor('fill',e.target.value);};
  $('fillOn').onchange=e=>{state.fillOn=e.target.checked;const o=canvas.getActiveObject();if(o&&o.type!=='image'&&o.type!=='i-text'){o.set('fill',e.target.checked?state.fill:'transparent');canvas.requestRenderAll();snapshot();}};
  function applyColor(prop,val){const o=canvas.getActiveObject();if(!o)return;if(prop==='fill'){if(o.type==='i-text'||o.type==='image'||state.fillOn)o.set('fill',val);}else{if(o.type==='i-text')o.set('fill',val);else o.set('stroke',val);}canvas.requestRenderAll();snapshot();}

  /* ---------- Brush presets ---------- */
  document.querySelectorAll('#brushTypes [data-brush]').forEach(b=>b.onclick=()=>{state.brush=b.dataset.brush;document.querySelectorAll('#brushTypes .btn').forEach(x=>x.classList.remove('active'));b.classList.add('active');if(state.tool==='brush'||state.tool==='eraser')buildBrush(state.tool);else setTool('brush');});
  document.querySelectorAll('#brushPresets [data-size]').forEach(b=>b.onclick=()=>{const v=+b.dataset.size;state.width=v;$('brushSize').value=v;$('brushOut').textContent=v;if(canvas.freeDrawingBrush)canvas.freeDrawingBrush.width=v;});

  /* ---------- Sliders ---------- */
  $('brushSize').oninput=e=>{state.width=+e.target.value;$('brushOut').textContent=e.target.value;if(canvas.freeDrawingBrush)canvas.freeDrawingBrush.width=state.width;const o=canvas.getActiveObject();if(o&&o.type!=='image'&&o.type!=='i-text'&&o.strokeWidth!=null){o.set('strokeWidth',state.width);canvas.requestRenderAll();}};
  $('brushSize').onchange=()=>canvas.getActiveObject()&&snapshot();
  $('opacity').oninput=e=>{state.opacity=e.target.value/100;$('opacityOut').textContent=e.target.value;const o=canvas.getActiveObject();if(o){o.set('opacity',state.opacity);canvas.requestRenderAll();}};
  $('opacity').onchange=()=>canvas.getActiveObject()&&snapshot();

  /* ---------- Object actions ---------- */
  const withA=fn=>{const o=canvas.getActiveObject();if(!o){toast(T('t_select_first'));return;}fn(o);};
  $('oFront').onclick=()=>withA(o=>{canvas.bringToFront(o);snapshot();refreshLayers();});
  $('oBack').onclick=()=>withA(o=>{canvas.sendToBack(o);snapshot();refreshLayers();});
  $('oFlipH').onclick=()=>withA(o=>{o.set('flipX',!o.flipX);canvas.requestRenderAll();snapshot();});
  $('oFlipV').onclick=()=>withA(o=>{o.set('flipY',!o.flipY);canvas.requestRenderAll();snapshot();});
  $('oDel').onclick=()=>deleteActive();
  $('oDup').onclick=()=>duplicate();
  $('oShadow').onclick=()=>withA(o=>{if(o.shadow){o.set('shadow',null);$('oShadow').classList.remove('active');}else{o.set('shadow',new fabric.Shadow({color:'rgba(0,0,0,.35)',blur:16,offsetX:6,offsetY:8}));$('oShadow').classList.add('active');}canvas.requestRenderAll();snapshot();});
  $('oGroup').onclick=()=>{const a=canvas.getActiveObject();if(a&&a.type==='activeSelection'){a.toGroup();ensureName(canvas.getActiveObject());canvas.requestRenderAll();snapshot();refreshLayers();}else toast(T('t_select_several'));};
  $('oUngroup').onclick=()=>{const a=canvas.getActiveObject();if(a&&a.type==='group'){a.toActiveSelection();canvas.requestRenderAll();snapshot();refreshLayers();}else toast(T('t_select_group'));};
  function deleteActive(){const objs=canvas.getActiveObjects();if(!objs.length){toast(T('t_nothing_delete'));return;}objs.forEach(o=>canvas.remove(o));canvas.discardActiveObject().requestRenderAll();snapshot();refreshLayers();}
  function duplicate(){withA(o=>o.clone(cl=>{cl.set({left:o.left+24,top:o.top+24});cl.name=null;ensureName(cl);canvas.add(cl).setActiveObject(cl);canvas.requestRenderAll();snapshot();refreshLayers();},EXTRA));}

  /* ---------- Clipboard ---------- */
  let clip=null;
  function copy(){const o=canvas.getActiveObject();if(!o)return;o.clone(c=>clip=c,EXTRA);toast(T('t_copied'));}
  function paste(){if(!clip)return;clip.clone(c=>{c.set({left:(clip.left||0)+24,top:(clip.top||0)+24,evented:true});c.name=null;ensureName(c);if(c.type==='activeSelection'){c.canvas=canvas;c.forEachObject(o=>canvas.add(o));c.setCoords();}else canvas.add(c);canvas.setActiveObject(c);canvas.requestRenderAll();snapshot();refreshLayers();},EXTRA);}

  /* ---------- Alignment ---------- */
  document.querySelectorAll('[data-align]').forEach(b=>b.onclick=()=>align(b.dataset.align));
  function align(mode){
    const sel=canvas.getActiveObjects();if(!sel.length){toast(T('t_select_objects'));return;}
    canvas.discardActiveObject();
    if(mode==='dist-h'||mode==='dist-v'){distribute(sel,mode);canvas.requestRenderAll();snapshot();refreshLayers();return;}
    let ref;
    if(sel.length===1)ref={left:0,top:0,width:canvas.getWidth(),height:canvas.getHeight()};
    else{let l=1e9,t=1e9,r=-1e9,b=-1e9;sel.forEach(o=>{const br=o.getBoundingRect(true);l=Math.min(l,br.left);t=Math.min(t,br.top);r=Math.max(r,br.left+br.width);b=Math.max(b,br.top+br.height);});ref={left:l,top:t,width:r-l,height:b-t};}
    sel.forEach(o=>{const br=o.getBoundingRect(true);
      if(mode==='left')o.left+=ref.left-br.left;
      else if(mode==='center')o.left+=ref.left+ref.width/2-(br.left+br.width/2);
      else if(mode==='right')o.left+=ref.left+ref.width-(br.left+br.width);
      else if(mode==='top')o.top+=ref.top-br.top;
      else if(mode==='middle')o.top+=ref.top+ref.height/2-(br.top+br.height/2);
      else if(mode==='bottom')o.top+=ref.top+ref.height-(br.top+br.height);
      o.setCoords();});
    canvas.requestRenderAll();snapshot();refreshLayers();
  }
  function distribute(sel,mode){
    if(sel.length<3){toast(T('t_need3'));return;}
    const ax=mode==='dist-h'?'x':'y';
    const items=sel.map(o=>{const br=o.getBoundingRect(true);return{o,c:ax==='x'?br.left+br.width/2:br.top+br.height/2};}).sort((a,b)=>a.c-b.c);
    const first=items[0].c,last=items[items.length-1].c,gap=(last-first)/(items.length-1);
    items.forEach((it,i)=>{const d=first+gap*i-it.c;if(ax==='x')it.o.left+=d;else it.o.top+=d;it.o.setCoords();});
  }

  /* ---------- Gradient & blend ---------- */
  $('gradAngle').oninput=e=>$('gradOut').textContent=e.target.value;
  $('gradApply').onclick=()=>withA(o=>{if(o.type==='image'){toast(T('t_grad_only'));return;}
    const a=(+$('gradAngle').value)*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
    o.set('fill',new fabric.Gradient({type:'linear',gradientUnits:'percentage',coords:{x1:0.5-dx/2,y1:0.5-dy/2,x2:0.5+dx/2,y2:0.5+dy/2},colorStops:[{offset:0,color:$('gradC1').value},{offset:1,color:$('gradC2').value}]}));
    canvas.requestRenderAll();snapshot();});
  $('gradClear').onclick=()=>withA(o=>{o.set('fill',state.fillOn?state.fill:(o.type==='i-text'?state.stroke:'transparent'));canvas.requestRenderAll();snapshot();});
  $('blendMode').onchange=e=>{const o=canvas.getActiveObject();if(!o){toast(T('t_select_object'));e.target.value='source-over';return;}o.set('globalCompositeOperation',e.target.value);canvas.requestRenderAll();snapshot();};

  /* ---------- Shape library ---------- */
  Object.entries(SHAPES).forEach(([name,d])=>{const b=piece('shape');b.title=T('shape_'+name);b.setAttribute('aria-label',b.title);b.dataset.i18nTitle=b.dataset.i18nLabel='shape_'+name;
    b.querySelector('path').setAttribute('d',d);
    b.onclick=()=>addPathShape(d);$('shapeLib').appendChild(b);});
  function addPathShape(d){const p=new fabric.Path(d,{left:canvas.getWidth()/2,top:canvas.getHeight()/2,originX:'center',originY:'center',fill:state.fillOn?state.fill:state.stroke,scaleX:6,scaleY:6,opacity:state.opacity});ensureName(p);setTool('select');canvas.add(p).setActiveObject(p);canvas.requestRenderAll();snapshot();refreshLayers();}

  /* ---------- Filters ---------- */
  const F=fabric.Image.filters;
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{const o=canvas.getActiveObject();if(!o||o.type!=='image'){toast(T('t_select_image'));return;}const t=b.dataset.filter;
    if(t==='reset'){o.filters=[];document.querySelectorAll('.adj').forEach(s=>{s.value=0;s.nextElementSibling.value=0;});}
    else if(t==='grayscale')tgl(o,new F.Grayscale(),'Grayscale');
    else if(t==='invert')tgl(o,new F.Invert(),'Invert');
    else if(t==='sepia')tgl(o,new F.Sepia(),'Sepia');
    else if(t==='vintage')tgl(o,new F.Vintage(),'Vintage');
    else if(t==='blur')tgl(o,new F.Blur({blur:0.2}),'Blur');
    o.applyFilters();canvas.requestRenderAll();snapshot();});
  function tgl(img,f,name){const i=img.filters.findIndex(x=>x.type===name);if(i>-1)img.filters.splice(i,1);else img.filters.push(f);}
  document.querySelectorAll('.adj').forEach(s=>{
    s.oninput=()=>{s.nextElementSibling.value=s.value;const o=canvas.getActiveObject();if(!o||o.type!=='image')return;setAdj(o,s.dataset.adj,+s.value/100);canvas.requestRenderAll();};
    s.onchange=()=>{const o=canvas.getActiveObject();if(o&&o.type==='image')snapshot();};});
  function setAdj(img,type,val){const map={brightness:['Brightness','brightness'],contrast:['Contrast','contrast'],saturation:['Saturation','saturation']};const[cls,prop]=map[type];let f=img.filters.find(x=>x.type===cls);if(Math.abs(val)<0.01){if(f)img.filters.splice(img.filters.indexOf(f),1);}else{if(!f){f=new F[cls]();img.filters.push(f);}f[prop]=val;}img.applyFilters();}

  /* ---------- Canvas bg / size ---------- */
  // the canvas background: the shared "Background" block (mountBackground, image-forge_ui.js), none (transparent) or a color
  let bgBlock=null;
  const canvasBg=()=>state.bg==='transparent'?{type:'none'}:{type:'color',color:state.bg};
  // "Transparent" comes from the Background block as "transparent" ("none" in projects saved before)
  const setCanvasBg=(bg,final)=>{const clear=bg.type==='none'||bg.type==='transparent';state.bg=clear?'transparent':bg.color;canvas.setBackgroundColor(clear?null:bg.color,()=>canvas.renderAll());if(final){if(clear)toast(T('t_bg_transparent'));snapshot();}};
  const syncBg=()=>{const c=canvas.backgroundColor;state.bg=typeof c==='string'&&c?c:'transparent';if(bgBlock)bgBlock.set(canvasBg());};
  mountBackground($('bgBlock'),{value:canvasBg(),types:['none','color'],presets:false,onInput:bg=>setCanvasBg(bg,false),onChange:bg=>setCanvasBg(bg,true)}).then(b=>{bgBlock=b;});
  $('cw').value=canvas.getWidth();$('ch').value=canvas.getHeight();
  $('applySize').onclick=()=>applySize(+$('cw').value,+$('ch').value);
  $('sizePreset').onchange=e=>{if(!e.target.value)return;if(e.target.value==='image'){fitToImage();e.target.value='';return;}let w,h;if(e.target.value==='screen'){const z=screenSize();if(!z){e.target.value='';return;}w=z.w;h=z.h;}else{[w,h]=e.target.value.split('x').map(Number);}$('cw').value=w;$('ch').value=h;applySize(w,h);e.target.value='';};
  /* "The image's size": the canvas takes the size of the selected picture (or the largest one) and the picture fills it */
  const MAX_SIDE=8192;
  function fitToImage(){const imgs=canvas.getObjects().filter(o=>o.type==='image'&&!o._helper);const a=canvas.getActiveObject();
    const img=(a&&a.type==='image')?a:imgs.sort((x,y)=>y.getScaledWidth()*y.getScaledHeight()-x.getScaledWidth()*x.getScaledHeight())[0];if(!img){toast(T('t_no_image'));return;}
    const k=Math.min(1,MAX_SIDE/Math.max(img.width,img.height)),w=Math.round(img.width*k),h=Math.round(img.height*k);
    const dx=w/2-img.left,dy=h/2-img.top;img.set({angle:0,scaleX:k,scaleY:k});canvas.getObjects().forEach(o=>{if(o!==img){o.left+=dx;o.top+=dy;o.setCoords();}});
    img.set({left:w/2,top:h/2,originX:'center',originY:'center'});img.setCoords();$('cw').value=w;$('ch').value=h;applySize(w,h);refreshLayers();}
  function screenSize(){const sc=document.querySelector('.canvas-scroll');if(!sc)return null;const a=sc.clientWidth-10,b=sc.clientHeight-10;if(a<60||b<60)return null;
    const k=720/Math.min(a,b);return {w:Math.min(1440,Math.round(a*k)),h:Math.min(1440,Math.round(b*k))};}
  function applySize(w,h){w=Math.max(100,w||1000);h=Math.max(100,h||640);canvas.setDimensions({width:w,height:h});canvas.requestRenderAll();fitZoom();snapshot();}

  /* ---------- Crop ---------- */
  let cropRect=null;
  function startCrop(){
    if(cropRect)canvas.remove(cropRect);
    const w=canvas.getWidth(),h=canvas.getHeight();
    cropRect=new fabric.Rect({left:w*0.15,top:h*0.15,width:w*0.7,height:h*0.7,fill:'rgba(109,94,252,0.10)',stroke:'#6d5efc',strokeDashArray:[6,4],strokeWidth:2,strokeUniform:true,cornerColor:'#6d5efc',cornerStrokeColor:'#6d5efc',transparentCorners:false,_helper:true,excludeFromExport:true});
    canvas.forEachObject(o=>{o.selectable=false;o.evented=false;});
    canvas.add(cropRect).setActiveObject(cropRect);canvas.selection=false;
    $('cropBar').classList.remove('d-none');canvas.requestRenderAll();
  }
  $('cropApply').onclick=()=>{if(!cropRect)return;const r=cropRect.getBoundingRect(true);canvas.remove(cropRect);cropRect=null;$('cropBar').classList.add('d-none');
    canvas.getObjects().forEach(o=>{o.left-=r.left;o.top-=r.top;o.setCoords();});
    canvas.setDimensions({width:Math.round(r.width),height:Math.round(r.height)});$('cw').value=Math.round(r.width);$('ch').value=Math.round(r.height);
    setTool('select');fitZoom();snapshot();refreshLayers();toast(T('t_cropped'));};
  $('cropCancel').onclick=()=>cancelCrop();
  function cancelCrop(silent){if(cropRect){canvas.remove(cropRect);cropRect=null;}$('cropBar').classList.add('d-none');if(!silent)setTool('select');else{canvas.selection=true;applySelectable();canvas.requestRenderAll();}}

  /* ---------- Image upload ---------- */
  $('btnUpload').onclick=()=>$('fileInput').click();
  $('fileInput').onchange=e=>{const f=e.target.files[0];if(!f)return;openImageFile(f).then(url=>{fabric.Image.fromURL(url,img=>{
    // the first picture on an empty canvas: the canvas takes its size, so the photo keeps every pixel (export is full size)
    if(!canvas.getObjects().some(o=>!o._helper)){const k=Math.min(1,MAX_SIDE/Math.max(img.width,img.height)),w=Math.round(img.width*k),h=Math.round(img.height*k);
      $('cw').value=w;$('ch').value=h;canvas.setDimensions({width:w,height:h});img.set({left:w/2,top:h/2,originX:'center',originY:'center',scaleX:k,scaleY:k});
      ensureName(img);setTool('select');canvas.add(img).setActiveObject(img);fitZoom();canvas.requestRenderAll();snapshot();refreshLayers();toast(T('t_image_added'));return;}
    const max=Math.min(canvas.getWidth(),canvas.getHeight())*0.85;const sc=Math.min(max/img.width,max/img.height,1);img.set({left:canvas.getWidth()/2,top:canvas.getHeight()/2,originX:'center',originY:'center',scaleX:sc,scaleY:sc});ensureName(img);setTool('select');canvas.add(img).setActiveObject(img);canvas.requestRenderAll();snapshot();refreshLayers();toast(T('t_image_added'));});}).catch(()=>toast(T('t_image_fail')));e.target.value='';};

  /* ---------- Project file (App-Kit: "Save project" in Export, the project file in Import) ---------- */
  const getProject=()=>({w:canvas.getWidth(),h:canvas.getHeight(),bg:state.bg,data:serialize()});
  function openProject(s){applySaved(s,s.data);}
  // shared path for the project file and autosave: canvas size, background, objects
  function applySaved(s,data){if(s.w){canvas.setDimensions({width:s.w,height:s.h});$('cw').value=s.w;$('ch').value=s.h;}if(s.bg&&s.bg!=='transparent'){state.bg=s.bg;}load(data);setTimeout(()=>{history=[data];redo=[];hbtns();fitZoom();},120);}
  function restoreWork(saved){if(!saved||!saved.data)return;applySaved(saved,saved.data);toast(T('t_restored'));}

  /* ---------- Export ---------- */
  let exporting=false;
  /* Saving the picture: the shared "Processing and saving" block (mountSaveBlock, image-forge_ui.js),
     mounted when the Export window first opens. The canvas is drawn at the size asked for (without the zoom) on its own
     background (the block's Background is that one); SVG (vector) is fabric's own SVG while the canvas holds no picture. */
  let saveBlock=null;
  const fileBase=()=>saveBlock?(saveBlock.getState().name||'canvas'):'canvas';
  function atOrigin(fn){exporting=true;const keepV=canvas.viewportTransform.slice();try{canvas.setViewportTransform([1,0,0,1,0,0]);return fn();}finally{exporting=false;canvas.setViewportTransform(keepV);canvas.requestRenderAll();}}
  function ensureSaveBlock(){
    if(saveBlock){saveBlock.refresh();return;}
    mountSaveBlock(document.getElementById('saveBlock'),{
      // fitted in: the scale that fits; cut to fill or stretched: the one that covers (the block then makes it exactly that size)
      render:size=>atOrigin(()=>canvas.toDataURL({format:'png',multiplier:size?Math.max(0.05,(size.fit==='contain'||size.fit==='inside'?Math.min:Math.max)(size.width/canvas.getWidth(),size.height/canvas.getHeight())):1})),
      naturalSize:()=>({width:canvas.getWidth(),height:canvas.getHeight()}),
      // fabric's own SVG is a real vector only without pictures (a photo in it stays a raster <image>): with one, svg (vector) is the canvas traced
      // its text as the real glyphs' outlines (font-forge's fabricSVG), so it looks the same with or without the fonts
      vector:{svg:()=>FontForge.fabricSVG(canvas,()=>atOrigin(()=>canvas.toSVG()),{skip:o=>o._helper,onError:e=>jlog('error',T('t_svg_text')+' '+(e&&e.message||e))}),
              when:{svg:()=>!canvas.backgroundImage&&!canvas.overlayImage&&!canvas.getObjects().some(o=>o.type==='image'&&!o._helper)}},
      name:'canvas',
      // the canvas's own background: the block's Background is the same one as in the settings
      background:{types:['none','color'],presets:false,get:()=>canvasBg(),set:(bg,final)=>{setCanvasBg(bg,final);if(bgBlock)bgBlock.set(bg);}},
      log:(level,msg)=>jlog(level==='ok'?'ok':level,msg)
    }).then(b=>{saveBlock=b;});
  }
  document.getElementById('exportModal').addEventListener('show.bs.modal',ensureSaveBlock);

  /* ---------- Zoom & pan ---------- */
  let zoom=1;
  function clampView(){const sc=document.querySelector('.canvas-scroll');if(!sc)return;const v=canvas.viewportTransform,z=v[0];
    const vw=Math.min(sc.clientWidth,canvas.getWidth()),vh=Math.min(sc.clientHeight,canvas.getHeight()),dw=canvas.getWidth()*z,dh=canvas.getHeight()*z;
    v[4]=dw<=vw?(vw-dw)/2:Math.min(0,Math.max(vw-dw,v[4]));v[5]=dh<=vh?(vh-dh)/2:Math.min(0,Math.max(vh-dh,v[5]));
    canvas.setViewportTransform(v);}
  function setZoom(z,pt){zoom=Math.min(5,Math.max(0.1,z));if(pt)canvas.zoomToPoint(pt,zoom);else canvas.setZoom(zoom);$('zVal').textContent=Math.round(zoom*100)+'%';clampView();canvas.requestRenderAll();}
  function fitZoom(){
    const sc=document.querySelector('.canvas-scroll');
    if(!sc){canvas.setViewportTransform([1,0,0,1,0,0]);setZoom(1);return;}
    const cw=sc.clientWidth,ch=sc.clientHeight;
    if(cw<60||ch<60){canvas.setViewportTransform([1,0,0,1,0,0]);setZoom(1);return;}
    const z=Math.max(0.1,Math.min((cw-10)/canvas.getWidth(),(ch-10)/canvas.getHeight(),1));
    sc.scrollLeft=0;sc.scrollTop=0;
    if(z>=1){canvas.setViewportTransform([1,0,0,1,0,0]);}
    else{const tx=Math.max(0,(cw-z*canvas.getWidth())/2),ty=Math.max(0,(ch-z*canvas.getHeight())/2);canvas.setViewportTransform([z,0,0,z,tx,ty]);}
    zoom=z;$('zVal').textContent=Math.round(z*100)+'%';clampView();canvas.requestRenderAll();
  }
  function zc(){const sc=document.querySelector('.canvas-scroll'),ce=canvas.upperCanvasEl;if(!sc||!ce)return new fabric.Point(canvas.getWidth()/2,canvas.getHeight()/2);const scr=sc.getBoundingClientRect(),cr=ce.getBoundingClientRect();const sx=cr.width?canvas.getWidth()/cr.width:1,sy=cr.height?canvas.getHeight()/cr.height:1;const x=(scr.left+scr.width/2-cr.left)*sx,y=(scr.top+scr.height/2-cr.top)*sy;return new fabric.Point(Math.max(0,Math.min(canvas.getWidth(),x)),Math.max(0,Math.min(canvas.getHeight(),y)));}
  $('zIn').onclick=()=>setZoom(zoom*1.2,zc());$('zOut').onclick=()=>setZoom(zoom/1.2,zc());$('zFit').onclick=fitZoom;
  canvas.on('mouse:wheel',opt=>{const e=opt.e;setZoom(canvas.getZoom()*(0.999**e.deltaY),{x:e.offsetX,y:e.offsetY});e.preventDefault();e.stopPropagation();});
  let panning=false,lx,ly;
  canvas.on('mouse:down',opt=>{if(opt.e.altKey){panning=true;canvas.selection=false;lx=opt.e.clientX;ly=opt.e.clientY;canvas.setCursor('grabbing');}});
  canvas.on('mouse:move',opt=>{if(panning){const v=canvas.viewportTransform;v[4]+=opt.e.clientX-lx;v[5]+=opt.e.clientY-ly;lx=opt.e.clientX;ly=opt.e.clientY;clampView();canvas.requestRenderAll();}});
  canvas.on('mouse:up',()=>{if(panning){panning=false;canvas.selection=(state.tool==='select');}});

  /* ---------- Grid, snap, smart guides ---------- */
  $('gridToggle').onclick=e=>{e.preventDefault();grid.show=!grid.show;$('gridToggle').classList.toggle('active',grid.show);$('gridToggle').setAttribute('aria-pressed',String(grid.show));canvas.requestRenderAll();toast(T('t_grid',{v:T(grid.show?'on':'off')}));};
  $('snapToggle').onclick=e=>{e.preventDefault();grid.snap=!grid.snap;$('snapToggle').classList.toggle('active',grid.snap);$('snapToggle').setAttribute('aria-pressed',String(grid.snap));toast(T('t_snap',{v:T(grid.snap?'on':'off')}));};
  $('guideToggle').onclick=e=>{e.preventDefault();guidesOn=!guidesOn;$('guideToggle').classList.toggle('active',guidesOn);$('guideToggle').setAttribute('aria-pressed',String(guidesOn));toast(T('t_guides',{v:T(guidesOn?'on':'off')}));};
  if(guidesOn){$('guideToggle').classList.add('active');$('guideToggle').setAttribute('aria-pressed','true');}
  canvas.on('object:moving',opt=>{
    const t=opt.target;
    if(grid.snap){t.set({left:Math.round(t.left/grid.size)*grid.size,top:Math.round(t.top/grid.size)*grid.size});return;}
    smartGuides=[];if(!guidesOn||t===cropRect)return;
    const r=t.getBoundingRect(true),W=canvas.getWidth(),H=canvas.getHeight(),thr=6/canvas.getZoom();
    const tX={L:r.left,C:r.left+r.width/2,R:r.left+r.width},tY={T:r.top,M:r.top+r.height/2,B:r.top+r.height};
    let vs=[0,W/2,W],hs=[0,H/2,H];
    canvas.forEachObject(o=>{if(o===t||o._helper)return;const b=o.getBoundingRect(true);vs.push(b.left,b.left+b.width/2,b.left+b.width);hs.push(b.top,b.top+b.height/2,b.top+b.height);});
    let bx=null;['L','C','R'].forEach(k=>vs.forEach(v=>{const d=v-tX[k];if(Math.abs(d)<thr&&(!bx||Math.abs(d)<Math.abs(bx.d)))bx={d,line:v};}));
    if(bx){t.left+=bx.d;smartGuides.push({x:bx.line});}
    let by=null;['T','M','B'].forEach(k=>hs.forEach(v=>{const d=v-tY[k];if(Math.abs(d)<thr&&(!by||Math.abs(d)<Math.abs(by.d)))by={d,line:v};}));
    if(by){t.top+=by.d;smartGuides.push({y:by.line});}
    t.setCoords();
  });
  canvas.on('after:render',()=>{
    const ctx=canvas.getContext(),r=canvas.getRetinaScaling(),z=canvas.getZoom(),v=canvas.viewportTransform,PW=ctx.canvas.width,PH=ctx.canvas.height;
    if(grid.show&&!exporting){ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.strokeStyle='rgba(120,120,150,0.18)';ctx.lineWidth=1;
      const step=grid.size*z*r,ox=(((v[4]*r)%step)+step)%step,oy=(((v[5]*r)%step)+step)%step;
      for(let x=ox;x<PW;x+=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,PH);ctx.stroke();}
      for(let y=oy;y<PH;y+=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(PW,y);ctx.stroke();}ctx.restore();}
    if(!exporting){const dx=v[4]*r,dy=v[5]*r,dw=canvas.getWidth()*z*r,dh=canvas.getHeight()*z*r;
      if(dx>0.5||dy>0.5||dx+dw<PW-0.5||dy+dh<PH-0.5){ctx.save();ctx.setTransform(1,0,0,1,0,0);
        ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--bs-secondary-bg').trim()||'#e9ecef';
        ctx.beginPath();ctx.rect(0,0,PW,PH);ctx.rect(dx,dy,dw,dh);ctx.fill('evenodd');
        ctx.strokeStyle='rgba(109,94,252,.55)';ctx.lineWidth=r;ctx.strokeRect(dx,dy,dw,dh);ctx.restore();}}
    if(smartGuides.length&&!exporting){ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.strokeStyle='#e849b0';ctx.lineWidth=1;
      smartGuides.forEach(g=>{ctx.beginPath();if(g.x!=null){const sx=(g.x*z+v[4])*r;ctx.moveTo(sx,0);ctx.lineTo(sx,PH);}else{const sy=(g.y*z+v[5])*r;ctx.moveTo(0,sy);ctx.lineTo(PW,sy);}ctx.stroke();});ctx.restore();}
  });

  /* ---------- Selection sync ---------- */
  canvas.on('selection:created',sync);canvas.on('selection:updated',sync);canvas.on('selection:cleared',()=>{$('textSection').classList.add('d-none');refreshLayers();});
  function sync(){const o=canvas.getActiveObject();if(!o)return;
    if(o.opacity!=null){$('opacity').value=Math.round(o.opacity*100);$('opacityOut').textContent=$('opacity').value;}
    if(o.strokeWidth){$('brushSize').value=o.strokeWidth;$('brushOut').textContent=o.strokeWidth;}
    const isText=o.type==='i-text';$('textSection').classList.toggle('d-none',!isText);
    if(isText){syncTextBlock(o);alignIcon(o.textAlign);}
    $('oShadow').classList.toggle('active',!!o.shadow);
    $('blendMode').value=o.globalCompositeOperation||'source-over';
    if(o.type==='image'){const g=n=>o.filters.find(x=>x.type===n);set2('brightness',(g('Brightness')?.brightness||0)*100);set2('contrast',(g('Contrast')?.contrast||0)*100);set2('saturation',(g('Saturation')?.saturation||0)*100);}
    refreshLayers();
  }
  function set2(adj,v){const s=document.querySelector(`.adj[data-adj="${adj}"]`);if(s){s.value=v;s.nextElementSibling.value=Math.round(v);}}

  /* ---------- Layers ---------- */
  let layerRAF;
  function scheduleLayers(){cancelAnimationFrame(layerRAF);layerRAF=requestAnimationFrame(refreshLayers);}
  canvas.on('object:added',scheduleLayers);canvas.on('object:removed',scheduleLayers);
  function refreshLayers(){
    const box=$('layersList');const objs=canvas.getObjects().filter(o=>!o._helper);
    if(!objs.length){box.replaceChildren(piece('layers-empty'));return;}
    const active=canvas.getActiveObject();
    box.replaceChildren(...objs.slice().reverse().map(o=>{ensureName(o);
      const el=piece('layer');
      el.classList.toggle('active',o===active);
      let thumb='';try{thumb=o.toDataURL({format:'png',multiplier:Math.min(1,40/Math.max(o.getScaledWidth()||40,o.getScaledHeight()||40))});}catch(e){}
      if(thumb)el.querySelector('.thumb').style.setProperty('--thumb','url('+thumb+')');
      el.querySelector('.lname').textContent=o.name||T('obj');
      // the eye and the lock show the object's state (each button has both icons)
      const flip=(a,off)=>{const b=el.querySelector('[data-a="'+a+'"]');b.querySelector('[data-state="on"]').classList.toggle('d-none',off);b.querySelector('[data-state="off"]').classList.toggle('d-none',!off);b.setAttribute('aria-pressed',String(off));};
      flip('vis',o.visible===false);flip('lock',!!o.locked);
      el.querySelector('.lname').ondblclick=ev=>{ev.stopPropagation();const nn=prompt(T('layer_rename'),o.name);if(nn){o.name=nn;refreshLayers();autosave();}};
      el.onclick=()=>{if(o.locked||o.visible===false)return;setTool('select');canvas.setActiveObject(o);canvas.requestRenderAll();};
      el.querySelectorAll('.acts button').forEach(btn=>btn.onclick=ev=>{ev.stopPropagation();const a=btn.dataset.a;
        if(a==='vis'){o.visible=o.visible===false;canvas.requestRenderAll();autosave();}
        else if(a==='lock'){o.locked=!o.locked;o.selectable=!o.locked;o.evented=!o.locked;if(o.locked&&o===active)canvas.discardActiveObject();canvas.requestRenderAll();autosave();}
        else if(a==='up'){canvas.bringForward(o);snapshot();}
        else if(a==='down'){canvas.sendBackwards(o);snapshot();}
        else if(a==='del'){canvas.remove(o);snapshot();}
        refreshLayers();});
      return el;
    }));
  }

  /* ---------- Clear / undo / redo ---------- */
  $('tClear').onclick=()=>{if(!canvas.getObjects().length)return;if(confirm(T('confirm_clear'))){canvas.getObjects().slice().forEach(o=>canvas.remove(o));canvas.requestRenderAll();snapshot();refreshLayers();toast(T('t_cleared'));}};
  $('undoBtn').onclick=doUndo;$('redoBtn').onclick=doRedo;

  /* ---------- Keyboard ---------- */
  document.addEventListener('keydown',e=>{
    const a=canvas.getActiveObject();if(a&&a.isEditing)return;
    const tag=(e.target.tagName||'').toLowerCase();if(tag==='input'||tag==='textarea'||tag==='select')return;
    const ctrl=e.ctrlKey||e.metaKey;
    if(e.key==='Escape'){if(state.tool==='pen')penCancel();if(state.tool==='crop')cancelCrop();return;}
    if(e.key==='Enter'&&state.tool==='pen'){penFinish(false);return;}
    if(ctrl&&e.key.toLowerCase()==='z'){e.preventDefault();doUndo();return;}
    if(ctrl&&(e.key.toLowerCase()==='y'||(e.shiftKey&&e.key.toLowerCase()==='z'))){e.preventDefault();doRedo();return;}
    if(ctrl&&e.key.toLowerCase()==='c'){e.preventDefault();copy();return;}
    if(ctrl&&e.key.toLowerCase()==='v'){e.preventDefault();paste();return;}
    if(ctrl&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();return;}
    if(ctrl&&e.key.toLowerCase()==='g'){e.preventDefault();$('oGroup').click();return;}
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deleteActive();return;}
    const map={v:'select',b:'brush',e:'eraser',i:'pipette',l:'line',a:'arrow',r:'rect',c:'circle',t:'triangle',s:'star',p:'pen',x:'text'};
    if(map[e.key.toLowerCase()])setTool(map[e.key.toLowerCase()]);
  });

  /* ---------- Full-screen canvas (the settings hidden) ---------- */
  (function(){
    const root=document.querySelector('[data-ol-app]'),btn=$('btnFull');
    btn.onclick=()=>{
      const on=root.classList.toggle('ie-full'),key=on?'full_exit':'full_enter';
      btn.querySelector('[data-full="off"]').classList.toggle('d-none',on);btn.querySelector('[data-full="on"]').classList.toggle('d-none',!on);
      btn.setAttribute('aria-pressed',String(on));btn.title=T(key);btn.setAttribute('aria-label',T(key));btn.dataset.i18nTitle=btn.dataset.i18nLabel=key;
      canvas.calcOffset();
      requestAnimationFrame(()=>requestAnimationFrame(()=>{canvas.calcOffset();fitZoom();}));
    };
  })();


  /* ---------- Boot ---------- */
  /* two-finger drag pans the canvas (touch) */
  (function(){
    const sc=document.querySelector('.canvas-scroll');if(!sc)return;
    let last=null;
    const mid=t=>({x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2});
    sc.addEventListener('touchstart',e=>{
      if(e.touches.length===2){twoFActive=true;shape=null;canvas.discardActiveObject();canvas.requestRenderAll();last=mid(e.touches);}
    },{passive:true});
    sc.addEventListener('touchmove',e=>{
      if(twoFActive&&e.touches.length===2&&last){const m=mid(e.touches);const v=canvas.viewportTransform;v[4]+=(m.x-last.x);v[5]+=(m.y-last.y);clampView();canvas.requestRenderAll();last=m;e.preventDefault();}
    },{passive:false});
    const end=e=>{if(twoFActive&&e.touches.length<2){twoFActive=false;last=null;lastGestureEnd=Date.now();}};
    sc.addEventListener('touchend',end,{passive:true});
    sc.addEventListener('touchcancel',end,{passive:true});
  })();


  (function(){let lastW=window.innerWidth,t=null;
    window.addEventListener('resize',()=>{if(window.innerWidth===lastW)return;lastW=window.innerWidth;clearTimeout(t);t=setTimeout(()=>{canvas.calcOffset();fitZoom();},200);});
  })();
  snapshot();hbtns();
  requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{
    if(!canvas.getObjects().length){const z=screenSize();if(z){canvas.setDimensions({width:z.w,height:z.h});$('cw').value=z.w;$('ch').value=z.h;}}
    fitZoom();history=[serialize()];redo=[];hbtns();
  },30)));

  // the texts this page sets itself (App-Kit changes the language and the data-i18n texts)
  function refreshText(){refreshLayers();}
  return { getWork, restoreWork, getProject, openProject, fileBase, refreshText, redraw: () => canvas.requestRenderAll() };
}
