// Small sample files made on the spot, so the repository holds no media.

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

/** A drawn landscape as PNG and a two-second film as WebM, both made by the page itself. */
export async function sampleMedia(page) {
  const made = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 800 });
    const c = canvas.getContext('2d');
    const paint = (time) => {
      c.fillStyle = '#BFE3F5'; c.fillRect(0, 0, 1280, 800);
      c.fillStyle = '#FFD9A0'; c.beginPath(); c.arc(300 + time * 300, 230, 80, 0, 7); c.fill();
      for (const [color, y, w] of [['#7FB8A4', 420, 300], ['#4C9480', 520, 210], ['#24604F', 640, 150]]) {
        c.fillStyle = color; c.beginPath(); c.moveTo(0, 800);
        for (let x = 0; x <= 1280; x += 10) c.lineTo(x, y + Math.sin(x / w) * 70);
        c.lineTo(1280, 800); c.fill();
      }
    };
    const base64 = async (blob) => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(text);
    };
    paint(0);
    const png = await base64(await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); }));
    const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    for (let i = 0; i <= 40; i += 1) { paint(i / 20); await new Promise((resolve) => { setTimeout(resolve, 50); }); }
    recorder.stop();
    await stopped;
    return { png, webm: await base64(new Blob(chunks)) };
  });
  return { png: Buffer.from(made.png, 'base64'), webm: Buffer.from(made.webm, 'base64') };
}
