import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

// Every sheet in the model is drawn here, so its words stay sharp and no image files are needed.
export const INK = "#f1f1ef";
export const SAGE = "#a3bba2";
const PAPER = "#eceae2";
const PRINT = "#2b2d2a";
const FAINT = "#b9b8ae";
const MARK = "#c3dcc0";
const FONT = '"Instrument Sans Variable", Arial, sans-serif';
const PX = 280; // pixels for each unit of the model

type Context = CanvasRenderingContext2D;

function texture(width: number, height: number, draw: (c: Context, w: number, h: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width * PX;
  canvas.height = height * PX;
  const c = canvas.getContext("2d")!;
  c.scale(PX, PX);
  draw(c, width, height);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Returns how wide the text came out. */
function write(c: Context, text: string, x: number, y: number, size: number, colour: string, weight = 450) {
  // Browsers handle fractions of a pixel badly as a font size, so draw large and scale down.
  c.save();
  c.translate(x, y);
  c.scale(size / 100, size / 100);
  c.font = `${weight} 100px ${FONT}`;
  c.fillStyle = colour;
  c.fillText(text, 0, 0);
  const width = (c.measureText(text).width * size) / 100;
  c.restore();
  return width;
}

function lines(c: Context, x: number, y: number, width: number, count: number) {
  c.fillStyle = FAINT;
  for (let i = 0; i < count; i++) {
    const length = i === count - 1 ? 0.55 : 0.86 + 0.14 * Math.sin(i * 2.3);
    c.fillRect(x, y + i * 0.095, width * length, 0.026);
  }
}

/** Paper with fibres and slightly darker edges. */
function paper(c: Context, w: number, h: number) {
  c.fillStyle = PAPER;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    c.fillStyle = i % 3 ? "rgba(90,84,66,.07)" : "rgba(255,255,255,.35)";
    const long = Math.random() * 0.05;
    c.fillRect(Math.random() * w, Math.random() * h, i % 2 ? long : 0.005, i % 2 ? 0.005 : long);
  }
  const edge = c.createRadialGradient(w / 2, h / 2, Math.hypot(w, h) * 0.28, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  edge.addColorStop(0, "rgba(80,74,56,0)");
  edge.addColorStop(1, "rgba(80,74,56,.22)");
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h);
}

function canvasOf(size: number, draw: (c: Context) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!);
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

/** Dark honed stone: cloudy, speckled and crossed by a few pale veins. */
export function stone() {
  const map = canvasOf(1024, (c) => {
    c.fillStyle = "#3d413e";
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      const r = 60 + Math.random() * 190;
      const cloud = c.createRadialGradient(x, y, 0, x, y, r);
      cloud.addColorStop(0, i % 2 ? "rgba(20,23,21,.22)" : "rgba(140,150,142,.13)");
      cloud.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = cloud;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 15000; i++) {
      c.fillStyle = i % 4 ? "rgba(12,14,13,.4)" : "rgba(214,224,214,.3)";
      const size = Math.random() * 2.4;
      c.fillRect(Math.random() * 1024, Math.random() * 1024, size, size);
    }
    for (let i = 0; i < 9; i++) {
      let x = Math.random() * 1024;
      let y = 0;
      c.strokeStyle = `rgba(190,214,194,${0.14 + Math.random() * 0.26})`;
      c.lineWidth = 0.8 + Math.random() * 2;
      c.beginPath();
      c.moveTo(x, y);
      while (y < 1024) {
        x += (Math.random() - 0.42) * 62;
        y += 14 + Math.random() * 34;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });
  map.colorSpace = SRGBColorSpace;
  return map;
}

/** Fine bumps, so light catches a surface unevenly. */
export const grain = () =>
  canvasOf(512, (c) => {
    const image = c.createImageData(512, 512);
    for (let i = 0; i < image.data.length; i += 4) {
      const value = 110 + Math.random() * 90;
      image.data.set([value, value, value, 255], i);
    }
    c.putImageData(image, 0, 0);
  });

/** A page with one passage marked: the one that answers the question. */
export const markedPage = (name: string, passage: string[]) =>
  texture(1.3, 1.7, (c, w, h) => {
    paper(c, w, h);
    write(c, name, 0.13, 0.25, 0.125, PRINT, 600);
    lines(c, 0.13, 0.38, w - 0.26, 4);
    c.fillStyle = MARK;
    c.fillRect(0.08, 0.79, w - 0.16, 0.13 * passage.length + 0.1);
    passage.forEach((line, i) => write(c, line, 0.13, 0.93 + i * 0.13, 0.094, PRINT, 500));
    lines(c, 0.13, 1.0 + 0.13 * passage.length, w - 0.26, 3);
  });

export const page = (name: string) =>
  texture(1.3, 1.7, (c, w, h) => {
    paper(c, w, h);
    write(c, name, 0.13, 0.25, 0.125, PRINT, 600);
    lines(c, 0.13, 0.38, w - 0.26, 5);
    lines(c, 0.13, 0.96, w - 0.26, 6);
  });

export const sheet = (name: string) =>
  texture(1.3, 1.7, (c, w, h) => {
    paper(c, w, h);
    write(c, name, 0.13, 0.25, 0.125, PRINT, 600);
    c.strokeStyle = FAINT;
    c.lineWidth = 0.012;
    for (let row = 0; row < 8; row++) {
      c.strokeRect(0.13, 0.38 + row * 0.145, w - 0.26, 0.145);
      c.fillStyle = FAINT;
      c.fillRect(0.18, 0.44 + row * 0.145, 0.34, 0.026);
      c.fillRect(0.92, 0.44 + row * 0.145, 0.08 + 0.12 * Math.abs(Math.sin(row * 1.7)), 0.026);
    }
    c.strokeRect(0.13, 0.38, 0.72, 1.16);
  });

/** A photo of a dripping kitchen tap. */
export const photo = (name: string) =>
  texture(1.7, 1.3, (c, w, h) => {
    paper(c, w, h);
    write(c, name, 0.1, 0.2, 0.125, PRINT, 600);
    c.translate(0, 0.2);
    const wall = c.createLinearGradient(0, 0.08, 0, 1);
    wall.addColorStop(0, "#8fa3a6");
    wall.addColorStop(1, "#5f7376");
    c.fillStyle = wall;
    c.fillRect(0.08, 0.08, w - 0.16, 0.95);
    c.fillStyle = "rgba(255,255,255,.16)";
    for (let x = 0.36; x < 1.6; x += 0.28) c.fillRect(x, 0.08, 0.01, 0.62);
    for (let y = 0.3; y < 0.7; y += 0.2) c.fillRect(0.08, y, w - 0.16, 0.01);
    c.fillStyle = "#dfe3e0";
    c.fillRect(0.08, 0.7, w - 0.16, 0.33);
    c.fillStyle = "#9da7a6";
    c.beginPath();
    c.ellipse(0.95, 0.85, 0.5, 0.1, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#f4f5f3";
    c.lineCap = "round";
    c.lineWidth = 0.085;
    c.beginPath();
    c.moveTo(0.52, 0.74);
    c.lineTo(0.52, 0.42);
    c.arc(0.7, 0.42, 0.18, Math.PI, 0);
    c.lineTo(0.88, 0.5);
    c.stroke();
    c.fillStyle = "#d4e9ee";
    c.beginPath();
    c.arc(0.88, 0.68, 0.032, 0, Math.PI * 2);
    c.fill();
  });

export const recording = (name: string) =>
  texture(1.7, 1.0, (c, w, h) => {
    c.fillStyle = "#3d4d45";
    c.fillRect(0, 0, w, h);
    c.fillStyle = SAGE;
    for (let i = 0; i < 34; i++) {
      const tall = 0.06 + 0.4 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37));
      c.fillRect(0.14 + i * 0.042, 0.38 - tall / 2, 0.02, tall);
    }
    write(c, name, 0.14, 0.86, 0.125, INK, 600);
  });

/** A passage lifted out of its document. */
export const passage = (source: string, text: string[], used: boolean) =>
  texture(1.9, 0.82, (c, w, h) => {
    paper(c, w, h);
    c.fillStyle = used ? MARK : FAINT;
    c.fillRect(0, 0, w, 0.28);
    write(c, source, 0.12, 0.19, 0.115, "#454842", 550);
    text.forEach((line, i) => write(c, line, 0.12, 0.48 + i * 0.18, 0.14, used ? PRINT : "#85877f", 550));
  });

function box(c: Context, w: number, h: number, radius: number, fill: string, edge: string) {
  c.beginPath();
  c.roundRect(0.01, 0.01, w - 0.02, h - 0.02, radius);
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = edge;
  c.lineWidth = 0.015;
  c.stroke();
}

export const thought = (text: string) =>
  texture(2.1, 0.46, (c, w, h) => {
    box(c, w, h, 0.1, "#313a33", "#6f8570");
    write(c, text, 0.16, 0.28, 0.16, INK, 520);
  });

/** The answer, which can be shown with only its first words written. */
export function answer() {
  const lines = [
    ["You", "need", "to", "give", "90", "days’", "written"],
    ["notice.", "[1]", "The", "lease", "said", "60", "days,"],
    ["until", "the", "amendment", "replaced", "it.", "[2]"],
  ];
  const words = lines.flat().length;
  let written = -1;
  const draw = (c: Context, w: number, h: number) => {
    c.clearRect(0, 0, w, h);
    box(c, w, h, 0.14, "#262826", "#5c655b");
    const chip = (number: string, x: number, y: number) => {
      c.fillStyle = SAGE;
      c.beginPath();
      c.roundRect(x, y - 0.2, 0.24, 0.26, 0.06);
      c.fill();
      write(c, number, x + 0.075, y - 0.01, 0.17, "#161a16", 650);
    };
    write(c, "How much notice do I have to give?", 0.3, 0.46, 0.17, "#b3b5ae", 480);
    let left = written;
    lines.forEach((line, row) => {
      let x = 0.3;
      const y = 0.95 + row * 0.33;
      for (const word of line) {
        if (left-- <= 0) return;
        if (word.startsWith("[")) {
          chip(word[1]!, x, y);
          x += 0.32;
        } else {
          x += write(c, word, x, y, 0.235, INK, 500) + 0.068;
        }
      }
    });
    c.fillStyle = "#3b3f3a";
    c.fillRect(0.3, 1.88, w - 0.6, 0.012);
    const source = (number: string, name: string, x: number) => {
      chip(number, x, 2.21);
      write(c, name, x + 0.33, 2.19, 0.15, "#d3d5ce", 480);
    };
    if (written > words) source("1", "Amendment, section 2", 0.3);
    if (written > words + 1) source("2", "Lease 2025, page 11", 2.5);
  };
  const map = texture(4.6, 2.5, draw);
  return {
    map,
    /** `part` is how much of the answer is written, from 0 to 1. */
    show(part: number) {
      const next = Math.round(part * (words + 2));
      if (next === written) return;
      written = next;
      const canvas = map.image as HTMLCanvasElement;
      draw(canvas.getContext("2d")!, 4.6, 2.5);
      map.needsUpdate = true;
    },
  };
}

/** One word of a sentence that stands in the scene. Widths are in units of the model. */
export function word(text: string, size: number) {
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = `560 100px ${FONT}`;
  const width = (probe.measureText(text).width * size) / 100;
  const height = size * 1.3;
  return {
    width,
    height,
    map: texture(width + 0.04, height, (c) => write(c, text, 0.02, size * 0.95, size, INK, 560)),
  };
}

/** The words along the front edge of a floor. */
export const floorName = (number: number, name: string) =>
  texture(6, 0.5, (c) => {
    write(c, String(number), 0.1, 0.345, 0.28, SAGE, 600);
    write(c, name, 0.42, 0.345, 0.28, INK, 520);
  });

export const tag = (text: string, strong = false) =>
  texture(1.8, 0.36, (c, w) => {
    c.textAlign = "center";
    write(c, text, w / 2, 0.25, 0.22, strong ? INK : "#b3b5ae", strong ? 600 : 480);
  });
