import { useEffect, useState } from "react";
import ImageEditor from "@openlibsdev/image-editor";

const box = { width: 96, height: 64, borderRadius: 8, color: "#fff", font: "12px monospace", display: "grid", placeItems: "center" };

export default function ColorSwatch({ name = "dark blue", lang = "en" }) {
  const [hex, setHex] = useState(null);

  // find the color by its name, in the given language
  useEffect(() => {
    let live = true;
    ImageEditor.findNamedColor(name, lang).then(c => {
      if (live) setHex(c ? ImageEditor.toHex(c.hex || c.value || c.color) : null);
    });
    return () => { live = false; };
  }, [name, lang]);

  if (!hex) return <p>No color named “{name}”</p>;
  return (
    <div style={{ display: "flex", gap: 8 }}>
      <div style={{ ...box, background: hex }}>{hex}</div>
      <div style={{ ...box, background: ImageEditor.hexA(hex, 0.5) }}>50%</div>
    </div>
  );
}
