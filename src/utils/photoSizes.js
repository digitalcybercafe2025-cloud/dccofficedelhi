// Standard Photo Size Categories & Aspect Ratios
export const PASSPORT_PHOTO_SIZES = [
  {
    id: 'in_passport',
    name: 'Indian Passport',
    widthMm: 35,
    heightMm: 45,
    ratio: 35 / 45, // ~0.7778 (0.77)
    cols: 6,
    presetCopies: [6, 12, 18, 24],
    desc: '3.5 x 4.5 cm (ratio 0.77)'
  },
  {
    id: 'in_pan',
    name: 'PAN Card',
    widthMm: 25,
    heightMm: 35,
    ratio: 25 / 35, // ~0.7143 (0.71)
    cols: 8,
    presetCopies: [8, 16, 24, 32],
    desc: '2.5 x 3.5 cm (ratio 0.71)'
  },
  {
    id: 'us_visa',
    name: 'US Visa',
    widthMm: 51,
    heightMm: 51,
    ratio: 1.0, // 1.0 (Square)
    cols: 4,
    presetCopies: [4, 8, 12, 16],
    desc: '5.1 x 5.1 cm (ratio 1.0)'
  },
  {
    id: 'stamp_size',
    name: 'Stamp Size',
    widthMm: 20,
    heightMm: 25,
    ratio: 20 / 25, // 0.8
    cols: 9,
    presetCopies: [9, 18, 27, 36],
    desc: '2.0 x 2.5 cm (ratio 0.8)'
  },
  {
    id: 'custom',
    name: 'Custom',
    widthMm: 35,
    heightMm: 45,
    ratio: 35 / 45,
    cols: 6,
    presetCopies: [6, 12, 18, 24],
    desc: 'Editable dimensions (W x H) inputs'
  }
];

export function getPhotoSizeById(id) {
  return PASSPORT_PHOTO_SIZES.find((s) => s.id === id) || PASSPORT_PHOTO_SIZES[0];
}

export function calculateColsForWidth(widthMm) {
  const w = parseFloat(widthMm) || 35;
  // Printable width of A4 is ~200mm (210mm minus margins)
  const computed = Math.floor(200 / w);
  return Math.max(1, Math.min(12, computed));
}

export function getDpiPixelDimensions(widthMm, heightMm, dpi = 300) {
  const mmW = parseFloat(widthMm) || 35;
  const mmH = parseFloat(heightMm) || 45;
  const dpiVal = parseInt(dpi, 10) || 300;
  return {
    width: Math.round((mmW / 25.4) * dpiVal),
    height: Math.round((mmH / 25.4) * dpiVal)
  };
}
