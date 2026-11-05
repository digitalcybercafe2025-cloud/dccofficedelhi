// High-performance, zero-dependency, pure JS multi-page PDF builder
// Conforms to Adobe PDF 1.4 specification with standard /DCTDecode JPEG streams.
// Works 100% offline in browser, Electron, and node environments without external binaries.

export function createMultiPagePdfFromImages(images) {
  if (!images || images.length === 0) {
    throw new Error('No images provided for PDF generation');
  }

  const catalogObjId = 1;
  const pagesObjId = 2;
  let nextObjId = 3;

  const pageObjectIds = [];
  const pageEntries = [];
  const enc = new TextEncoder();

  for (let i = 0; i < images.length; i++) {
    const item = images[i];
    const dataUrl = typeof item === 'string' ? item : item.dataUrl;
    const width = item.width || 2480;
    const height = item.height || 3508;

    const pageObjId = nextObjId++;
    const contentObjId = nextObjId++;
    const imageObjId = nextObjId++;

    pageObjectIds.push(pageObjId);

    // Convert dataUrl to Uint8Array
    const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    const binStr = atob(b64);
    const jpegBytes = new Uint8Array(binStr.length);
    for (let k = 0; k < binStr.length; k++) {
      jpegBytes[k] = binStr.charCodeAt(k);
    }

    // Points at 72 DPI standard A4 / page boundary (72 pt / inch)
    const ptWidth = Math.round((width * 72) / 300) || width;
    const ptHeight = Math.round((height * 72) / 300) || height;

    const contentStream = `q\n${ptWidth} 0 0 ${ptHeight} 0 0 cm\n/Im1 Do\nQ\n`;
    const contentBytes = enc.encode(contentStream);

    pageEntries.push({
      pageObjId,
      contentObjId,
      imageObjId,
      ptWidth,
      ptHeight,
      contentBytes,
      imageBytes: jpegBytes,
      width,
      height
    });
  }

  const chunks = [];
  chunks.push(enc.encode('%PDF-1.4\n'));
  const offsets = [];

  function addObj(id, contentUint8OrStr) {
    let curOffset = 0;
    for (let i = 0; i < chunks.length; i++) {
      curOffset += chunks[i].length;
    }
    offsets[id] = curOffset;

    chunks.push(enc.encode(`${id} 0 obj\n`));
    if (typeof contentUint8OrStr === 'string') {
      chunks.push(enc.encode(contentUint8OrStr));
    } else {
      chunks.push(contentUint8OrStr);
    }
    chunks.push(enc.encode('\nendobj\n'));
  }

  // 1. Catalog
  addObj(catalogObjId, `<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`);

  // 2. Pages
  const kidsStr = pageObjectIds.map(id => `${id} 0 R`).join(' ');
  addObj(pagesObjId, `<< /Type /Pages /Kids [${kidsStr}] /Count ${pageObjectIds.length} >>`);

  // 3. Page entries
  for (const p of pageEntries) {
    addObj(
      p.pageObjId,
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 ${p.ptWidth} ${p.ptHeight}] /Contents ${p.contentObjId} 0 R /Resources << /XObject << /Im1 ${p.imageObjId} 0 R >> >> >>`
    );

    const cHead = enc.encode(`<< /Length ${p.contentBytes.length} >>\nstream\n`);
    const cTail = enc.encode('\nendstream');
    const combinedContent = new Uint8Array(cHead.length + p.contentBytes.length + cTail.length);
    combinedContent.set(cHead, 0);
    combinedContent.set(p.contentBytes, cHead.length);
    combinedContent.set(cTail, cHead.length + p.contentBytes.length);
    addObj(p.contentObjId, combinedContent);

    const imgHead = enc.encode(
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.imageBytes.length} >>\nstream\n`
    );
    const imgTail = enc.encode('\nendstream');
    const combinedImg = new Uint8Array(imgHead.length + p.imageBytes.length + imgTail.length);
    combinedImg.set(imgHead, 0);
    combinedImg.set(p.imageBytes, imgHead.length);
    combinedImg.set(imgTail, imgHead.length + p.imageBytes.length);
    addObj(p.imageObjId, combinedImg);
  }

  let xrefOffset = 0;
  for (let i = 0; i < chunks.length; i++) {
    xrefOffset += chunks[i].length;
  }

  let xrefStr = `xref\n0 ${nextObjId}\n0000000000 65535 f \n`;
  for (let i = 1; i < nextObjId; i++) {
    const off = String(offsets[i]).padStart(10, '0');
    xrefStr += `${off} 00000 n \n`;
  }
  chunks.push(enc.encode(xrefStr));

  const trailerStr = `trailer\n<< /Size ${nextObjId} /Root ${catalogObjId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(enc.encode(trailerStr));

  let totalLen = 0;
  for (let i = 0; i < chunks.length; i++) {
    totalLen += chunks[i].length;
  }
  const fullBytes = new Uint8Array(totalLen);
  let pos = 0;
  for (let i = 0; i < chunks.length; i++) {
    fullBytes.set(chunks[i], pos);
    pos += chunks[i].length;
  }

  // Convert binary to base64 safely in chunks
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < fullBytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, fullBytes.subarray(i, i + chunkSize));
  }
  const pdfB64 = btoa(binary);

  return {
    success: true,
    pdfDataUrl: `data:application/pdf;base64,${pdfB64}`,
    totalPages: images.length,
    bytes: fullBytes
  };
}
