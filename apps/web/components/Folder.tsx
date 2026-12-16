// Colours from the landing page: moss, rain, clay, straw, teal and rust.
const HUES = ["#9dbb9b", "#7ea7b3", "#cf9676", "#d3b368", "#6f9f99", "#b9776a"];

/** The same space always gets the same colour. */
export function hueOf(id: string) {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return HUES[sum % HUES.length]!;
}

/** Decoration only. `size` is the font size that everything in styles/folder.css is drawn from. */
export function Folder({
  hue = HUES[0],
  size,
  open,
  enter,
}: {
  hue?: string;
  size?: string;
  open?: boolean;
  enter?: boolean;
}) {
  return (
    <div
      aria-hidden
      className={`folder ${open ? "folder-open" : ""} ${enter ? "folder-enter" : ""}`}
      style={{ "--hue": hue, fontSize: size } as React.CSSProperties}
    >
      <div className="folder-back" />
      <div className="sheet sheet-1" />
      <div className="sheet sheet-3" />
      <div className="sheet sheet-2" />
      <div className="folder-front" />
    </div>
  );
}
