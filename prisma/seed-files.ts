import zlib from "node:zlib";

/* ---------- tiny PNG encoder (RGB, no deps) ---------- */
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Draws a soft diagonal gradient with a few circles, so thumbnails look like real artwork. */
export function makePng(w: number, h: number, from: string, to: string, blobs: { x: number; y: number; r: number; c: string }[] = []) {
  const a = hex(from), b = hex(to);
  const raw = Buffer.alloc((w * 3 + 1) * h);
  const bl = blobs.map((o) => ({ ...o, rgb: hex(o.c) }));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const t = (x / w + y / h) / 2;
      let px = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
      for (const o of bl) {
        const d = Math.hypot(x - o.x * w, y - o.y * h) / (o.r * w);
        if (d < 1) {
          const k = Math.min(1, (1 - d) * 3) * 0.85;
          px = px.map((v, i) => v + (o.rgb[i] - v) * k);
        }
      }
      const off = y * (w * 3 + 1) + 1 + x * 3;
      raw[off] = px[0];
      raw[off + 1] = px[1];
      raw[off + 2] = px[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ---------- tiny single-page PDF writer ---------- */
export function makePdf(title: string, lines: string[]) {
  const esc = (s: string) => s.replace(/[’‘]/g, "'").replace(/[«»]/g, '"').replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  let y = 760;
  const ops = [`BT /F2 22 Tf 56 ${y} Td (${esc(title)}) Tj ET`, "0.92 0.42 0.4 RG 2 w 56 742 m 540 742 l S"];
  y = 712;
  for (const l of lines) {
    const bold = l.startsWith("# ");
    ops.push(`BT /${bold ? "F2" : "F1"} ${bold ? 14 : 11} Tf 56 ${y} Td (${esc(bold ? l.slice(2) : l)}) Tj ET`);
    y -= bold ? 24 : 17;
  }
  const stream = ops.join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/* ---------- SVG artwork ---------- */
export function svgFlow() {
  const steps = ["Devis validé", "BAT PAO", "Validation client", "Production", "Expédition"];
  const boxes = steps
    .map((s, i) => {
      const x = 30 + i * 150;
      return `<rect x="${x}" y="70" width="120" height="56" rx="12" fill="${i === 3 ? "#eb6a65" : "#1e3151"}"/><text x="${x + 60}" y="103" font-family="Helvetica" font-size="14" fill="#fff" text-anchor="middle">${s}</text>${i < steps.length - 1 ? `<path d="M${x + 124} 98h22" stroke="#1e3151" stroke-width="2" marker-end="url(#a)"/>` : ""}`;
    })
    .join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="790" height="200" viewBox="0 0 790 200"><defs><marker id="a" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0l8 4-8 4z" fill="#1e3151"/></marker></defs><rect width="790" height="200" fill="#f5f5f5"/><text x="30" y="40" font-family="Helvetica" font-weight="bold" font-size="18" fill="#1e3151">Circuit d’une commande personnalisée</text>${boxes}<text x="30" y="170" font-family="Helvetica" font-size="12" fill="#6b6a63">Étape en corail : là où les commandes attendent le plus (2,4 jours en moyenne).</text></svg>`);
}

export function svgLogos() {
  const marks = ["#1e3151", "#eb6a65", "#e7711b", "#3e7c6b"]
    .map((c, i) => `<g transform="translate(${30 + i * 140} 40)"><rect width="100" height="100" rx="26" fill="${c}"/><path d="M22 52 50 28l28 24" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="38" cy="68" r="8" fill="#fff"/><circle cx="62" cy="68" r="8" fill="#f2c14e"/><text x="50" y="128" font-family="Helvetica" font-size="12" fill="#1e3151" text-anchor="middle">Proposition ${String.fromCharCode(65 + i)}</text></g>`)
    .join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="590" height="200" viewBox="0 0 590 200"><rect width="590" height="200" fill="#fff"/>${marks}</svg>`);
}

export function svgChart(title: string, values: number[], color = "#1e3151") {
  const max = Math.max(...values);
  const bars = values
    .map((v, i) => {
      const h = (v / max) * 140;
      return `<rect x="${40 + i * 44}" y="${190 - h}" width="30" height="${h}" rx="4" fill="${i === values.length - 1 ? "#eb6a65" : color}"/><text x="${55 + i * 44}" y="210" font-family="Helvetica" font-size="10" fill="#6b6a63" text-anchor="middle">S${i + 1}</text>`;
    })
    .join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${80 + values.length * 44}" height="230"><rect width="100%" height="100%" fill="#fff"/><text x="40" y="30" font-family="Helvetica" font-weight="bold" font-size="15" fill="#1e3151">${title}</text>${bars}</svg>`);
}
