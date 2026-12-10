import {
  PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  StandardFonts,
  rgb,
  type RGB,
} from 'pdf-lib';

/** US Letter, in points. */
export const LETTER: [number, number] = [612, 792];

export const INK = rgb(0.12, 0.1, 0.08);
export const MUTED = rgb(0.42, 0.39, 0.35);
export const ACCENT = rgb(0.69, 0.27, 0.16);
export const LINE = rgb(0.84, 0.8, 0.74);
export const WASH = rgb(0.965, 0.95, 0.925);

export interface Fonts {
  serif: PDFFont;
  serifBold: PDFFont;
  serifItalic: PDFFont;
  sans: PDFFont;
  sansBold: PDFFont;
}

export interface TextOpts {
  font?: PDFFont;
  size?: number;
  color?: RGB;
  x?: number;
  width?: number;
  lineHeight?: number;
  align?: 'left' | 'center' | 'right';
  /** Extra space between letters, for small-caps style labels. */
  tracking?: number;
}

const CP1252_EXTRAS = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const REPLACEMENTS: Record<string, string> = {
  '→': '->',
  '←': '<-',
  '≈': '~',
  '≤': '<=',
  '≥': '>=',
  '−': '-',
  '‐': '-',
  '‑': '-',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  '✓': 'v',
  Ł: 'L',
  ł: 'l',
  Đ: 'D',
  đ: 'd',
  ı: 'i',
  ß: 'ß',
};

/**
 * The 14 standard PDF fonts only cover Windows-1252. Keep what they can
 * draw, decompose accented letters they can't, and replace the rest.
 */
export function pdfSafe(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (
      ch === '\n' ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      CP1252_EXTRAS.has(ch)
    ) {
      out += ch;
    } else if (ch in REPLACEMENTS) {
      out += REPLACEMENTS[ch];
    } else if (ch === '\t') {
      out += '  ';
    } else {
      const base = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
      out += base && base !== ch && [...base].every((c) => c.charCodeAt(0) < 0x100) ? base : '?';
    }
  }
  return out;
}

export function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const para of pdfSafe(text).split('\n')) {
    const words = para.split(/ +/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      // A single word wider than the line: break it.
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

export function sniffImage(bytes: Uint8Array): 'jpg' | 'png' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return 'png';
  return null;
}

/**
 * A tiny flowing-layout engine on top of pdf-lib: a cursor that moves down
 * the page, wraps text, breaks pages and stamps a footer on each page.
 */
export class Writer {
  page!: PDFPage;
  y = 0;
  readonly margin: number;
  readonly bottom: number;
  private footerText = '';

  private constructor(
    readonly doc: PDFDocument,
    readonly fonts: Fonts,
    readonly size: [number, number],
    margin: number,
  ) {
    this.margin = margin;
    this.bottom = margin + 28;
    this.newPage();
  }

  static async create(
    meta: { title: string; author: string; subject: string; keywords?: string[] },
    size: [number, number] = LETTER,
    margin = 60,
  ): Promise<Writer> {
    const doc = await PDFDocument.create();
    doc.setTitle(pdfSafe(meta.title));
    doc.setAuthor(pdfSafe(meta.author));
    doc.setSubject(pdfSafe(meta.subject));
    doc.setKeywords((meta.keywords ?? []).map(pdfSafe));
    doc.setCreator('Easelkeep');
    doc.setProducer('Easelkeep (pdf-lib)');
    const now = new Date();
    doc.setCreationDate(now);
    doc.setModificationDate(now);
    const fonts: Fonts = {
      serif: await doc.embedFont(StandardFonts.TimesRoman),
      serifBold: await doc.embedFont(StandardFonts.TimesRomanBold),
      serifItalic: await doc.embedFont(StandardFonts.TimesRomanItalic),
      sans: await doc.embedFont(StandardFonts.Helvetica),
      sansBold: await doc.embedFont(StandardFonts.HelveticaBold),
    };
    return new Writer(doc, fonts, size, margin);
  }

  get width(): number {
    return this.size[0] - this.margin * 2;
  }

  get left(): number {
    return this.margin;
  }

  newPage(): void {
    this.page = this.doc.addPage(this.size);
    this.y = this.size[1] - this.margin;
  }

  /** Starts a new page if fewer than `height` points remain. */
  ensure(height: number): void {
    if (this.y - height < this.bottom) this.newPage();
  }

  space(h: number): void {
    this.y -= h;
  }

  setFooter(text: string): void {
    this.footerText = text;
  }

  measure(text: string, opts: TextOpts = {}): number {
    const font = opts.font ?? this.fonts.serif;
    const size = opts.size ?? 11;
    const lh = opts.lineHeight ?? size * 1.35;
    return wrapText(text, font, size, opts.width ?? this.width).length * lh;
  }

  /** Draws wrapped text at the cursor and moves it down. */
  text(text: string, opts: TextOpts = {}): number {
    const font = opts.font ?? this.fonts.serif;
    const size = opts.size ?? 11;
    const color = opts.color ?? INK;
    const x0 = opts.x ?? this.left;
    const width = opts.width ?? this.width;
    const lh = opts.lineHeight ?? size * 1.35;
    const lines = wrapText(text, font, size, width);
    const start = this.y;
    for (const line of lines) {
      this.ensure(lh);
      const w = this.widthOf(line, font, size, opts.tracking);
      const x =
        opts.align === 'center'
          ? x0 + (width - w) / 2
          : opts.align === 'right'
            ? x0 + width - w
            : x0;
      this.drawLine(line, x, this.y - size, font, size, color, opts.tracking);
      this.y -= lh;
    }
    return start - this.y;
  }

  /** Draws text at a fixed position without moving the cursor. */
  at(text: string, x: number, y: number, opts: TextOpts = {}): void {
    const font = opts.font ?? this.fonts.serif;
    const size = opts.size ?? 11;
    const safe = pdfSafe(text);
    const w = this.widthOf(safe, font, size, opts.tracking);
    const width = opts.width ?? 0;
    const dx = opts.align === 'center' ? (width - w) / 2 : opts.align === 'right' ? width - w : 0;
    this.drawLine(safe, x + dx, y, font, size, opts.color ?? INK, opts.tracking);
  }

  private widthOf(text: string, font: PDFFont, size: number, tracking = 0): number {
    return font.widthOfTextAtSize(text, size) + tracking * Math.max(0, text.length - 1);
  }

  private drawLine(
    text: string,
    x: number,
    y: number,
    font: PDFFont,
    size: number,
    color: RGB,
    tracking = 0,
  ) {
    if (!tracking) {
      this.page.drawText(text, { x, y, font, size, color });
      return;
    }
    let cx = x;
    for (const ch of text) {
      this.page.drawText(ch, { x: cx, y, font, size, color });
      cx += font.widthOfTextAtSize(ch, size) + tracking;
    }
  }

  /** Small letter-spaced uppercase label, used as section eyebrows. */
  label(text: string, opts: TextOpts = {}): void {
    this.text(text.toUpperCase(), {
      font: this.fonts.sansBold,
      size: 7.5,
      color: opts.color ?? ACCENT,
      tracking: 1.4,
      lineHeight: 12,
      ...opts,
    });
  }

  rule(color: RGB = LINE, thickness = 0.75, x = this.left, width = this.width): void {
    this.page.drawLine({
      start: { x, y: this.y },
      end: { x: x + width, y: this.y },
      thickness,
      color,
    });
  }

  rect(x: number, y: number, w: number, h: number, color: RGB, border?: RGB): void {
    this.page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color,
      borderColor: border,
      borderWidth: border ? 0.75 : 0,
    });
  }

  async image(bytes: Uint8Array | null | undefined): Promise<PDFImage | null> {
    if (!bytes || bytes.length < 8) return null;
    try {
      const kind = sniffImage(bytes);
      if (kind === 'jpg') return await this.doc.embedJpg(bytes);
      if (kind === 'png') return await this.doc.embedPng(bytes);
    } catch {
      // A damaged photo should never stop a document from printing.
    }
    return null;
  }

  /** Draws an image scaled to fit inside a box; returns the drawn size. */
  fit(
    img: PDFImage,
    x: number,
    top: number,
    maxW: number,
    maxH: number,
    align: 'left' | 'center' = 'left',
  ) {
    const scale = Math.min(maxW / img.width, maxH / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    const dx = align === 'center' ? (maxW - w) / 2 : 0;
    this.page.drawImage(img, { x: x + dx, y: top - h, width: w, height: h });
    return { w, h, x: x + dx };
  }

  /** A row of signature lines, each with a caption underneath. */
  signatures(blocks: { title: string; lines: string[] }[]): void {
    const gap = 28;
    const colW = (this.width - gap * (blocks.length - 1)) / blocks.length;
    const rows = Math.max(...blocks.map((b) => b.lines.length));
    this.ensure(24 + rows * 40);
    this.label(blocks.length > 1 ? 'Signatures' : blocks[0]!.title);
    if (blocks.length > 1) {
      const y = this.y;
      blocks.forEach((b, i) =>
        this.at(b.title, this.left + i * (colW + gap), y - 9, {
          font: this.fonts.serifBold,
          size: 10.5,
        }),
      );
      this.space(14);
    }
    for (let r = 0; r < rows; r++) {
      this.space(26);
      blocks.forEach((b, i) => {
        const caption = b.lines[r];
        if (!caption) return;
        const x = this.left + i * (colW + gap);
        this.page.drawLine({
          start: { x, y: this.y },
          end: { x: x + colW, y: this.y },
          thickness: 0.6,
          color: MUTED,
        });
        this.at(caption, x, this.y - 10, { font: this.fonts.sans, size: 7.5, color: MUTED });
      });
      this.space(12);
    }
  }

  async save(): Promise<Uint8Array> {
    const pages = this.doc.getPages();
    pages.forEach((page, i) => {
      const y = this.margin - 18;
      page.drawLine({
        start: { x: this.margin, y: y + 12 },
        end: { x: this.size[0] - this.margin, y: y + 12 },
        thickness: 0.5,
        color: LINE,
      });
      const footer = pdfSafe(this.footerText);
      const numbers = `Page ${i + 1} of ${pages.length}`;
      const nw = this.fonts.sans.widthOfTextAtSize(numbers, 7);
      const lines = wrapText(footer, this.fonts.sans, 7, this.width - nw - 24);
      lines.slice(0, 2).forEach((line, li) =>
        page.drawText(line, {
          x: this.margin,
          y: y - li * 9,
          size: 7,
          font: this.fonts.sans,
          color: MUTED,
        }),
      );
      page.drawText(numbers, {
        x: this.size[0] - this.margin - nw,
        y,
        size: 7,
        font: this.fonts.sans,
        color: MUTED,
      });
    });
    return this.doc.save();
  }
}
