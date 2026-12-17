import { crc32 } from "node:zlib";
import type { Page } from "@playwright/test";

/** A real PDF with a table of contents, printed by the browser. */
export async function makePdf(page: Page, html: string) {
  await page.setContent(html);
  return page.pdf({ outline: true, tagged: true });
}

/** A small real Word file: one heading, then paragraphs. */
export function makeDocx(heading: string, paragraphs: string[]) {
  const main = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const package_ = "http://schemas.openxmlformats.org/package/2006";
  const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const word = "application/vnd.openxmlformats-officedocument.wordprocessingml";
  const relation = (id: string, type: string, target: string) =>
    `<Relationships xmlns="${package_}/relationships"><Relationship Id="${id}" Type="${office}/${type}" Target="${target}"/></Relationships>`;
  const text = (words: string) => `<w:r><w:t>${words}</w:t></w:r>`;
  return zip({
    "[Content_Types].xml":
      `<Types xmlns="${package_}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Override PartName="/word/document.xml" ContentType="${word}.document.main+xml"/>` +
      `<Override PartName="/word/styles.xml" ContentType="${word}.styles+xml"/></Types>`,
    "_rels/.rels": relation("r1", "officeDocument", "word/document.xml"),
    "word/_rels/document.xml.rels": relation("r1", "styles", "styles.xml"),
    "word/styles.xml": `<w:styles xmlns:w="${main}"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`,
    "word/document.xml":
      `<w:document xmlns:w="${main}"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${text(heading)}</w:p>` +
      `${paragraphs.map((words) => `<w:p>${text(words)}</w:p>`).join("")}</w:body></w:document>`,
  });
}

/** A zip file whose contents are stored as they are. */
function zip(files: Record<string, string>) {
  const bodies: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const [path, data] = [Buffer.from(name), Buffer.from(content)];
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0);
    about.writeUInt32LE(crc32(data), 10);
    about.writeUInt32LE(data.length, 14);
    about.writeUInt32LE(data.length, 18);
    about.writeUInt16LE(path.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    entries.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), about, place, path);
    const body = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), about, path, data]);
    bodies.push(body);
    offset += body.length;
  }
  const directory = Buffer.concat(entries);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(Object.keys(files).length, 4);
  end.writeUInt16LE(Object.keys(files).length, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...bodies, directory, Buffer.from("PK\x05\x06", "latin1"), end]);
}
