// Small sample files. The two films were recorded once from a drawing, the rest is made on the spot.
import { readFile } from 'node:fs/promises';

export function samplePdf(text = 'Sample invoice') {
  const content = `BT /F1 36 Tf 60 700 Td (${text}) Tj 0 -50 Td /F1 16 Tf (Example data only) Tj ET 0.12 0.71 0.48 rg 60 560 300 12 re f`;
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let body = '%PDF-1.4\n';
  const offsets = parts.map((part, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${part}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  const start = body.length;
  return Buffer.from(`${body}xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
}

/** A drawn landscape as PNG, made by the page, and two-second films of the same place. */
export async function sampleMedia(page) {
  const png = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 800 });
    const c = canvas.getContext('2d');
    c.fillStyle = '#BFE3F5';
    c.fillRect(0, 0, 1280, 800);
    c.fillStyle = '#FFD9A0';
    c.beginPath();
    c.arc(300, 230, 80, 0, 7);
    c.fill();
    for (const [color, y, w] of [['#7FB8A4', 420, 300], ['#4C9480', 520, 210], ['#24604F', 640, 150]]) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, 800);
      for (let x = 0; x <= 1280; x += 10) c.lineTo(x, y + Math.sin(x / w) * 70);
      c.lineTo(1280, 800);
      c.fill();
    }
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const film = (type) => readFile(new URL(`media/film.${type}`, import.meta.url));
  return { png: Buffer.from(png, 'base64'), webm: await film('webm'), mp4: await film('mp4') };
}
