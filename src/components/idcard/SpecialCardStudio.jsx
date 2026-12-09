import React, { useState, useRef, useEffect } from 'react';
import {
  Layers,
  FileText,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Download,
  Printer,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Crop,
  Settings,
  FolderOpen,
  FileUp,
  LayoutGrid,
  Check,
  X,
  Sliders,
  Maximize2,
  RotateCcw,
  Loader2,
  Upload,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Minus,
  Lock,
  Unlock,
  Undo2,
  Redo2
} from 'lucide-react';
import PerspectiveCropModal from '../modals/PerspectiveCropModal';
import PdfPasswordModal from '../modals/PdfPasswordModal';
import { exportSpecialCardSheet, autoDeskewIDCard, autoCropDocument, autoCropIDCard, convertPdfToImage, compileDocumentPdf } from '../../utils/api';
import { renderAllPdfPages } from '../../utils/pdfHelper';

export default function SpecialCardStudio({
  activePrinter = 'EPSOND9CD10 (L3560 Series)',
  adjustments = null,
  onChangeAdjustments = null
}) {
  // Mode switcher: 'cards' or 'docs'
  const [activeMode, setActiveMode] = useState('cards');
  const [notification, setNotification] = useState('');
  const [isDeskewing, setIsDeskewing] = useState(null); // 'front' | 'back' | null
  const [isAutoCropping, setIsAutoCropping] = useState(false);
  const [isCompilingPdf, setIsCompilingPdf] = useState(false);
  const [docsPrintQueue, setDocsPrintQueue] = useState([]);
  const [selectedDocPreviewIdx, setSelectedDocPreviewIdx] = useState(null);

  const showNotification = (msg) => {
    setNotification(msg);
    setTimeout(() => setNotification(''), 3000);
  };

  const readFileAsDataUrl = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const urlToDataUrl = async (url) => {
    if (typeof url === 'string' && url.startsWith('data:')) return url;
    const res = await fetch(url);
    const blob = await res.blob();
    return readFileAsDataUrl(blob);
  };

  // --- Photo Album (Cards) Mode State (Starts completely empty) ---
  const [cardsList, setCardsList] = useState([]);
  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const [activeSide, setActiveSide] = useState('front'); // 'front' or 'back' container selection
  const [dragOverSide, setDragOverSide] = useState(null); // 'front' | 'back' | null for drag-drop visual cues
  const [gridMode, setGridMode] = useState('default'); // 'default' (5x2 = 10), '2', '4', '6', '8', 'custom'
  const [cardScale, setCardScale] = useState(100);
  const [marginX, setMarginX] = useState(16);
  const [marginY, setMarginY] = useState(16);
  const [cardGap, setCardGap] = useState(4); // Default B-Gap = 4px
  const [cardZoom, setCardZoom] = useState(100); // Zooms entire A4 sheet (default 100%)
  const [cornerRadius, setCornerRadius] = useState(4); // Card corner radius in px (0 = sharp, up to 24px)
  const [printQueue, setPrintQueue] = useState([]);
  const historyRef = useRef({ list: [[]], index: 0 });
  const [historyMeta, setHistoryMeta] = useState({ index: 0, length: 1 });
  const [selectedPrintIds, setSelectedPrintIds] = useState([]);
  const [hoverSlotIndex, setHoverSlotIndex] = useState(null);

  // Photo-Selective vs Full-Card Adjustment State (Exact Aadhaar Card Parity)
  const [photoBox, setPhotoBox] = useState({ x: 6.6, y: 17, width: 20, height: 38 });
  const [isPhotoSelected, setIsPhotoSelected] = useState(false);
  const [photoBoxSide, setPhotoBoxSide] = useState('front');
  const photoBoxActionRef = useRef(null);

  // Custom Grid & Card Sizing (Pre-filled with standard CR80 ID card dimensions)
  const [customCardWidth, setCustomCardWidth] = useState(85.6);
  const [customCardHeight, setCustomCardHeight] = useState(54);
  const [customCardsPerPage, setCustomCardsPerPage] = useState(10);
  const [customRows, setCustomRows] = useState(5);
  const [customCols, setCustomCols] = useState(2);

  // Interactive A4 Sheet Pointer State (Drag & Drop + 360° Rotation)
  const a4SheetRef = useRef(null);
  const slotRefs = useRef([]);
  const pointerActionRef = useRef(null);
  const printQueueRef = useRef(printQueue);
  useEffect(() => {
    printQueueRef.current = printQueue;
  }, [printQueue]);

  const commitPrintQueue = (nextQueueOrUpdater) => {
    const prev = printQueueRef.current;
    const next = typeof nextQueueOrUpdater === 'function' ? nextQueueOrUpdater(prev) : nextQueueOrUpdater;
    const hist = historyRef.current;
    const sliced = hist.list.slice(0, hist.index + 1);
    const updatedList = [...sliced, next].slice(-40);
    const nextIndex = updatedList.length - 1;
    historyRef.current = { list: updatedList, index: nextIndex };
    printQueueRef.current = next;
    setPrintQueue(next);
    setHistoryMeta({ index: nextIndex, length: updatedList.length });
  };

  const handleUndoPrint = () => {
    const hist = historyRef.current;
    if (hist.index <= 0) return;
    const newIdx = hist.index - 1;
    const targetQueue = hist.list[newIdx] || [];
    historyRef.current = { ...hist, index: newIdx };
    printQueueRef.current = targetQueue;
    setPrintQueue(targetQueue);
    setHistoryMeta({ index: newIdx, length: hist.list.length });
    setSelectedPrintIds([]);
  };

  const handleRedoPrint = () => {
    const hist = historyRef.current;
    if (hist.index >= hist.list.length - 1) return;
    const newIdx = hist.index + 1;
    const targetQueue = hist.list[newIdx] || [];
    historyRef.current = { ...hist, index: newIdx };
    printQueueRef.current = targetQueue;
    setPrintQueue(targetQueue);
    setHistoryMeta({ index: newIdx, length: hist.list.length });
    setSelectedPrintIds([]);
  };

  // Keyboard Undo (Ctrl+Z) & Redo (Ctrl+Y / Ctrl+Shift+Z) for Photo Album Print Sheet
  useEffect(() => {
    const onKeyDown = (e) => {
      if (activeMode !== 'cards') return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndoPrint();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        handleRedoPrint();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMode]);

  // 4-Point Free Perspective Crop Modal State (Cards & Docs mode)
  const [perspectiveModalState, setPerspectiveModalState] = useState({
    isOpen: false,
    imageSrc: null,
    targetSide: 'front', // 'front' | 'back' | 'doc'
    preset: 'card', // 'card' | 'a4' | 'auto'
    title: 'Manual Crop • Photo Album • Front Side'
  });

  // PDF Password Modal State (for Aadhaar / PAN / e-ID password-protected PDFs)
  const [pdfPasswordState, setPdfPasswordState] = useState({
    isOpen: false,
    fileName: '',
    dataUrl: null,
    targetSide: 'front',
    errorMessage: '',
    isSubmitting: false
  });

  const fileInputRef = useRef(null);
  const docFileInputRef = useRef(null);
  const replaceFrontRef = useRef(null);
  const replaceBackRef = useRef(null);

  // --- Docs Mode State (Starts empty) ---
  const [docName, setDocName] = useState('No Document Loaded');
  const [docPages, setDocPages] = useState([]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [docZoom, setDocZoom] = useState(100);
  const [docFit, setDocFit] = useState(true);
  const [docFormat, setDocFormat] = useState('JPG');
  const [docDpi, setDocDpi] = useState('300');
  const [docTargetSize, setDocTargetSize] = useState('200');
  const [printerCopies, setPrinterCopies] = useState(1);
  const [printMode, setPrintMode] = useState('single');
  const [pageLayoutCount, setPageLayoutCount] = useState('1');

  const currentDocOrientation = docPages[activePageIdx]?.orientation || 'portrait';

  const activeCard = cardsList.length > 0 && activeCardIndex >= 0 && activeCardIndex < cardsList.length ? cardsList[activeCardIndex] : null;
  const selectedCardsCount = cardsList.filter(c => c.selected).length;
  const selectedPagesCount = docPages.filter(p => p.selected).length;

  // Fallback strict coordinate crop for A4 portrait dual-card sheets (Aadhaar / PAN / Voter / Ayushman)
  const enforceStrictDualCardCrop = (srcUrl, targetSide) => {
    return new Promise((resolve) => {
      if (!srcUrl) return resolve({ isDualCard: false, cropped: srcUrl });
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const W = img.naturalWidth || img.width;
        const H = img.naturalHeight || img.height;
        const isPortraitA4 = H / W > 1.15;
        if (!isPortraitA4) {
          return resolve({ isDualCard: false, cropped: srcUrl });
        }

        // Standard Aadhaar Dual Cuttable Strip (Left = Front, Right = Back)
        const frontBox = {
          x: Math.round(W * 0.072),
          y: Math.round(H * 0.722),
          width: Math.round(W * 0.428),
          height: Math.round(H * 0.212)
        };
        const backBox = {
          x: Math.round(W * 0.500),
          y: Math.round(H * 0.722),
          width: Math.round(W * 0.428),
          height: Math.round(H * 0.212)
        };

        const cropToCanvas = (box) => {
          const scaleFactor = 3;
          const c = document.createElement('canvas');
          c.width = Math.round(box.width * scaleFactor);
          c.height = Math.round(box.height * scaleFactor);
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.scale(scaleFactor, scaleFactor);
          ctx.drawImage(img, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
          return c.toDataURL('image/png');
        };

        const frontCropped = cropToCanvas(frontBox);
        const backCropped = cropToCanvas(backBox);
        resolve({
          isDualCard: true,
          front: frontCropped,
          back: backCropped,
          cropped: targetSide === 'front' ? frontCropped : backCropped
        });
      };
      img.onerror = () => resolve({ isDualCard: false, cropped: srcUrl });
      img.src = srcUrl;
    });
  };

  // Auto-crop dual-sided ID cards (Aadhaar/PAN/Voter/etc.) or deskew single card into Front/Back frames
  const processExtractedCardImage = async (imageDataUrl, targetSide, cardName = '') => {
    setIsDeskewing(targetSide);
    setActiveSide(targetSide);
    showNotification('Detecting card bounds & auto-cropping Front / Back...');

    let frontImg = null;
    let backImg = null;
    let singleImg = imageDataUrl;
    let isDual = false;

    try {
      const cropRes = await autoCropIDCard(imageDataUrl, targetSide, 'aadhaar');
      if (cropRes && cropRes.isDualCard && cropRes.front?.croppedImage && cropRes.back?.croppedImage) {
        isDual = true;
        frontImg = cropRes.front.croppedImage;
        backImg = cropRes.back.croppedImage;
        const pBox = cropRes?.front?.photoBox || cropRes?.photoBox;
        if (pBox) setPhotoBox(pBox);
        showNotification('✨ Auto-cropped Front & Back sides from document!');
      } else if (cropRes && cropRes.detected && cropRes.croppedImage) {
        singleImg = cropRes.croppedImage;
        showNotification('✨ Card auto-cropped & straightened!');
      } else {
        const strictRes = await enforceStrictDualCardCrop(imageDataUrl, targetSide);
        if (strictRes.isDualCard) {
          isDual = true;
          frontImg = strictRes.front;
          backImg = strictRes.back;
          showNotification('✨ Auto-cropped Front & Back sides!');
        } else {
          const deskewRes = await autoDeskewIDCard(imageDataUrl);
          if (deskewRes && deskewRes.success && (deskewRes.dataUrl || deskewRes.image)) {
            singleImg = deskewRes.dataUrl || deskewRes.image;
          }
          showNotification('Loaded image into card frame.');
        }
      }
    } catch (err) {
      console.warn('Auto-crop fallback:', err);
      const strictRes = await enforceStrictDualCardCrop(imageDataUrl, targetSide);
      if (strictRes.isDualCard) {
        isDual = true;
        frontImg = strictRes.front;
        backImg = strictRes.back;
        showNotification('✨ Auto-cropped Front & Back sides!');
      } else {
        showNotification('Loaded image into card frame.');
      }
    } finally {
      setIsDeskewing(null);
    }

    setCardsList((prevCards) => {
      if (prevCards.length === 0 || activeCardIndex < 0 || activeCardIndex >= prevCards.length) {
        const newCard = {
          id: `card_${Date.now()}`,
          name: cardName || 'Photo Album Card',
          type: 'custom',
          front: isDual ? frontImg : (targetSide === 'front' ? singleImg : null),
          frontRaw: isDual || targetSide === 'front' ? imageDataUrl : null,
          back: isDual ? backImg : (targetSide === 'back' ? singleImg : null),
          backRaw: isDual || targetSide === 'back' ? imageDataUrl : null,
          selected: true
        };
        setActiveCardIndex(0);
        return [newCard];
      } else {
        const updated = [...prevCards];
        const current = { ...updated[activeCardIndex] };
        if (isDual) {
          current.front = frontImg;
          current.frontRaw = imageDataUrl;
          current.back = backImg;
          current.backRaw = imageDataUrl;
        } else if (targetSide === 'front') {
          current.front = singleImg;
          current.frontRaw = imageDataUrl;
        } else {
          current.back = singleImg;
          current.backRaw = imageDataUrl;
        }
        if (cardName && (!current.name || current.name.startsWith('Card '))) {
          current.name = cardName;
        }
        updated[activeCardIndex] = current;
        return updated;
      }
    });
  };

  // Handle File / PDF / Image upload or drop for Photo Album Front & Back frames
  const processAndAssignSideImage = async (fileOrUrl, targetSide, cardName = '') => {
    if (!fileOrUrl) return;
    setIsDeskewing(targetSide);
    setActiveSide(targetSide);

    let rawDataUrl = '';
    const isPdfFile =
      (fileOrUrl instanceof File &&
        (fileOrUrl.type === 'application/pdf' || fileOrUrl.name?.toLowerCase().endsWith('.pdf')));

    try {
      if (fileOrUrl instanceof File || fileOrUrl instanceof Blob) {
        rawDataUrl = await readFileAsDataUrl(fileOrUrl);
      } else if (typeof fileOrUrl === 'string') {
        rawDataUrl = await urlToDataUrl(fileOrUrl);
      }
    } catch (err) {
      console.error('Failed reading file:', err);
      setIsDeskewing(null);
      showNotification('Could not read file.');
      return;
    }

    const isPdfDataUrl = isPdfFile || rawDataUrl.startsWith('data:application/pdf');
    if (isPdfDataUrl) {
      showNotification('Converting PDF at 300 DPI & detecting Front/Back...');
      try {
        const pdfRes = await convertPdfToImage(rawDataUrl, 0, 300, null, 'aadhaar');
        if (pdfRes?.dataUrl || pdfRes?.image) {
          await processExtractedCardImage(pdfRes.dataUrl || pdfRes.image, targetSide, cardName);
          return;
        }
      } catch (pdfErr) {
        const msg = (pdfErr?.message || '').toLowerCase();
        if (msg.includes('password') || msg.includes('401') || msg.includes('encrypted')) {
          setIsDeskewing(null);
          setPdfPasswordState({
            isOpen: true,
            fileName: fileOrUrl?.name || 'Document.pdf',
            dataUrl: rawDataUrl,
            targetSide,
            errorMessage: '',
            isSubmitting: false
          });
          return;
        }
        // Client-side PDF.js fallback for non-encrypted PDFs
        try {
          const pages = await renderAllPdfPages(rawDataUrl);
          if (pages && pages.length > 0) {
            await processExtractedCardImage(pages[0].dataUrl, targetSide, cardName);
            return;
          }
        } catch (fallbackErr) {
          console.error('PDF fallback error:', fallbackErr);
        }
        setIsDeskewing(null);
        showNotification('Could not process PDF file.');
        return;
      }
    }

    await processExtractedCardImage(rawDataUrl, targetSide, cardName);
  };

  const handlePdfPasswordSubmit = async (password) => {
    setPdfPasswordState((prev) => ({ ...prev, isSubmitting: true, errorMessage: '' }));
    try {
      const pdfRes = await convertPdfToImage(pdfPasswordState.dataUrl, 0, 300, password, 'aadhaar');
      const imgUrl = pdfRes?.dataUrl || pdfRes?.image;
      if (!imgUrl) throw new Error('Failed to unlock PDF page.');

      const savedSide = pdfPasswordState.targetSide || 'front';
      const savedName = (pdfPasswordState.fileName || '').replace(/\.[^/.]+$/, '');
      setPdfPasswordState({
        isOpen: false,
        fileName: '',
        dataUrl: null,
        targetSide: 'front',
        errorMessage: '',
        isSubmitting: false
      });
      await processExtractedCardImage(imgUrl, savedSide, savedName);
    } catch (err) {
      setPdfPasswordState((prev) => ({
        ...prev,
        isSubmitting: false,
        errorMessage: err?.message || 'Incorrect PDF password. Please try again.'
      }));
    }
  };

  const buildCardFilterString = (adjs) => {
    if (!adjs) return 'none';
    const b = adjs.brightness ?? 100;
    const c = adjs.contrast ?? 100;
    const s = adjs.saturation ?? 100;
    let f = `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
    if (adjs.beautify) f += ' contrast(1.12) brightness(1.08) saturate(1.15)';
    if (adjs.autoCorrect) f += ' contrast(1.18) brightness(1.05)';
    return f;
  };

  // Drag & corner-resize listener for Photo Selection Box inside Front/Back card frames
  useEffect(() => {
    const onMove = (e) => {
      const act = photoBoxActionRef.current;
      if (!act) return;
      const container = document.getElementById(`special-card-${act.side}-container`);
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const dx = ((e.clientX - act.startX) / rect.width) * 100;
      const dy = ((e.clientY - act.startY) / rect.height) * 100;
      let { x, y, width, height } = act.origBox;

      if (act.mode === 'move') {
        x = Math.max(0, Math.min(100 - width, x + dx));
        y = Math.max(0, Math.min(100 - height, y + dy));
      } else {
        if (act.mode.includes('e')) width = Math.max(8, Math.min(100 - x, width + dx));
        if (act.mode.includes('s')) height = Math.max(10, Math.min(100 - y, height + dy));
        if (act.mode.includes('w')) {
          const nx = Math.max(0, Math.min(x + width - 8, x + dx));
          width = width + (x - nx);
          x = nx;
        }
        if (act.mode.includes('n')) {
          const ny = Math.max(0, Math.min(y + height - 10, y + dy));
          height = height + (y - ny);
          y = ny;
        }
      }
      setPhotoBox({ x, y, width, height });
    };
    const onUp = () => {
      photoBoxActionRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  // Flatten adjustments onto either the selected photo box ONLY, or the entire card
  const applySelectivePhotoAdjustments = (dataUrl, adjs, box) => {
    if (!dataUrl) return Promise.resolve(dataUrl);
    const hasAdj = adjs && (
      (adjs.brightness !== undefined && adjs.brightness !== 100) ||
      (adjs.contrast !== undefined && adjs.contrast !== 100) ||
      (adjs.saturation !== undefined && adjs.saturation !== 100) ||
      adjs.beautify ||
      adjs.autoCorrect
    );
    if (!hasAdj) return Promise.resolve(dataUrl);

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(dataUrl);

          // Draw base unadjusted card
          ctx.drawImage(img, 0, 0, w, h);

          // Apply filter ONLY to selected photo region
          const sx = Math.max(0, Math.round((box.x / 100) * w));
          const sy = Math.max(0, Math.round((box.y / 100) * h));
          const sw = Math.max(4, Math.min(w - sx, Math.round((box.width / 100) * w)));
          const sh = Math.max(4, Math.min(h - sy, Math.round((box.height / 100) * h)));

          ctx.save();
          ctx.beginPath();
          ctx.rect(sx, sy, sw, sh);
          ctx.clip();
          ctx.filter = buildCardFilterString(adjs);
          ctx.drawImage(img, 0, 0, w, h);
          ctx.restore();

          resolve(canvas.toDataURL('image/png'));
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  };

  // Flatten adjustments onto image bitmap using high-performance Canvas matrix operations
  const applyAdjustmentsToImage = (dataUrl, adjs) => {
    if (!dataUrl) return Promise.resolve(dataUrl);
    const hasAdj = adjs && (
      (adjs.brightness !== undefined && adjs.brightness !== 100) ||
      (adjs.contrast !== undefined && adjs.contrast !== 100) ||
      (adjs.saturation !== undefined && adjs.saturation !== 100) ||
      adjs.beautify ||
      adjs.autoCorrect
    );
    if (!hasAdj) return Promise.resolve(dataUrl);

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(dataUrl);

          let filterStr = `brightness(${adjs.brightness ?? 100}%) contrast(${adjs.contrast ?? 100}%) saturate(${adjs.saturation ?? 100}%)`;
          if (adjs.beautify) filterStr += ' contrast(1.12) brightness(1.08) saturate(1.15)';
          if (adjs.autoCorrect) filterStr += ' contrast(1.18) brightness(1.05)';
          ctx.filter = filterStr;
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/jpeg', 0.95));
        } catch (e) {
          console.warn('applyAdjustmentsToImage error:', e);
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  };

  // Computer Vision: Automatic Document Corner Detection, Perspective Rectification & Paper Contrast
  const handleAutoCropDocument = async () => {
    const curPage = docPages[activePageIdx];
    if (!curPage?.img) {
      showNotification('No active document loaded to auto-crop!');
      return;
    }

    setIsAutoCropping(true);
    showNotification('✨ Detecting document boundaries, straightening perspective & normalizing paper...');
    try {
      const srcToCrop = curPage.imgRaw || curPage.img;
      const res = await autoCropDocument(srcToCrop);
      if (res && res.dataUrl) {
        const updated = [...docPages];
        updated[activePageIdx] = {
          ...updated[activePageIdx],
          img: res.dataUrl,
          imgRaw: res.dataUrl
        };
        setDocPages(updated);
        showNotification(
          res.detected
            ? '✨ Document auto-cropped & perspective straightened successfully!'
            : '✨ Document contrast & paper normalized!'
        );
      } else {
        showNotification('Auto-crop completed.');
      }
    } catch (err) {
      console.error('Auto crop document error:', err);
      showNotification('Auto-crop error. Please try manual crop.');
    } finally {
      setIsAutoCropping(false);
    }
  };

  // Per-Document State: Rotate Active Document (90 degrees)
  const handleRotateActiveDoc = () => {
    if (!docPages[activePageIdx]) return;
    const currentAngle = docPages[activePageIdx].rotateAngle || 0;
    const nextAngle = (currentAngle + 90) % 360;
    setDocPages(prev => {
      const updated = [...prev];
      updated[activePageIdx] = {
        ...updated[activePageIdx],
        rotateAngle: nextAngle
      };
      return updated;
    });
    showNotification(`Rotated Page ${docPages[activePageIdx].pageNum || (activePageIdx + 1)} to ${nextAngle}°`);
  };

  // Per-Document State: Zoom In Active Document (Increases document size on A4 sheet)
  const handleZoomInActiveDoc = () => {
    if (!docPages[activePageIdx]) return;
    const currentScale = docPages[activePageIdx].scaleFactor || 1.0;
    const nextScale = Math.min(3.0, Number((currentScale + 0.1).toFixed(2)));
    setDocPages(prev => {
      const updated = [...prev];
      updated[activePageIdx] = {
        ...updated[activePageIdx],
        scaleFactor: nextScale
      };
      return updated;
    });
    setDocFit(false);
  };

  // Per-Document State: Zoom Out Active Document (Decreases document size on A4 sheet)
  const handleZoomOutActiveDoc = () => {
    if (!docPages[activePageIdx]) return;
    const currentScale = docPages[activePageIdx].scaleFactor || 1.0;
    const nextScale = Math.max(0.2, Number((currentScale - 0.1).toFixed(2)));
    setDocPages(prev => {
      const updated = [...prev];
      updated[activePageIdx] = {
        ...updated[activePageIdx],
        scaleFactor: nextScale
      };
      return updated;
    });
    setDocFit(false);
  };

  // Per-Document State: Reset Zoom & Fit Page
  const handleResetFitActiveDoc = () => {
    if (!docPages[activePageIdx]) return;
    setDocPages(prev => {
      const updated = [...prev];
      updated[activePageIdx] = {
        ...updated[activePageIdx],
        scaleFactor: 1.0
      };
      return updated;
    });
    setDocFit(true);
    showNotification('Document fit actual size to A4 sheet');
  };

  // Per-Document State: Toggle A4 Sheet Orientation (Portrait ↔ Landscape)
  const handleToggleDocOrientation = (targetOrientation) => {
    if (!docPages[activePageIdx]) return;
    const currentOri = docPages[activePageIdx].orientation || 'portrait';
    const nextOri = targetOrientation || (currentOri === 'portrait' ? 'landscape' : 'portrait');
    setDocPages(prev => {
      const updated = [...prev];
      updated[activePageIdx] = {
        ...updated[activePageIdx],
        orientation: nextOri
      };
      return updated;
    });
    showNotification(`A4 Sheet switched to ${nextOri.toUpperCase()} mode`);
  };

  // Select active document page and restore its specific adjustments to the panel
  const handleSelectDocPage = (idx) => {
    setActivePageIdx(idx);
    if (onChangeAdjustments) {
      const pageAdjs = docPages[idx]?.adjustments || {
        brightness: 100,
        contrast: 100,
        saturation: 100,
        beautify: false,
        autoCorrect: false
      };
      onChangeAdjustments(pageAdjs);
    }
  };

  // Auto-persist active adjustments onto the currently selected document
  useEffect(() => {
    if (!adjustments || docPages.length === 0 || activePageIdx < 0 || activePageIdx >= docPages.length) return;
    setDocPages(prev => {
      if (!prev[activePageIdx]) return prev;
      const cur = prev[activePageIdx].adjustments;
      if (
        cur?.brightness === adjustments.brightness &&
        cur?.contrast === adjustments.contrast &&
        cur?.saturation === adjustments.saturation &&
        cur?.beautify === adjustments.beautify &&
        cur?.autoCorrect === adjustments.autoCorrect
      ) {
        return prev;
      }
      const updated = [...prev];
      updated[activePageIdx] = {
        ...updated[activePageIdx],
        adjustments: { ...adjustments }
      };
      return updated;
    });
  }, [adjustments, activePageIdx, docPages.length]);

  // Add Selected or Active Document Pages from Ribbon directly into Print Preview array with individual rotation & zoom
  const handleDocAddToPrintPreview = async () => {
    const selectedPages = docPages.filter(p => p.selected);
    const pagesToAdd = selectedPages.length > 0
      ? selectedPages
      : (docPages[activePageIdx]?.img ? [docPages[activePageIdx]] : []);

    if (pagesToAdd.length === 0) {
      showNotification('No active or selected document pages to add!');
      return;
    }

    showNotification(`Adding ${pagesToAdd.length} document(s) to A4 Print Preview...`);
    const newItems = [];
    for (let i = 0; i < pagesToAdd.length; i++) {
      const p = pagesToAdd[i];
      const pageIndex = docPages.indexOf(p);
      const displayNum = p.pageNum || (pageIndex >= 0 ? pageIndex + 1 : i + 1);
      const adjustedImg = await applyAdjustmentsToImage(p.img, adjustments);
      newItems.push({
        id: `doc_print_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`,
        pageNum: displayNum,
        name: `${docName} - Page ${displayNum}`,
        img: adjustedImg,
        rotateAngle: p.rotateAngle || 0,
        scaleFactor: p.scaleFactor || 1.0,
        marginX: p.marginX || 0,
        marginY: p.marginY || 0,
        orientation: p.orientation || currentDocOrientation || 'portrait'
      });
    }

    setDocsPrintQueue(prev => [...prev, ...newItems]);
    showNotification(`Added ${newItems.length} document(s) to A4 Print Preview!`);
  };

  // Interactive A4 Print Preview: Adjust Scale (XY)
  const handleScalePreviewPage = (idx, delta, e) => {
    e?.stopPropagation();
    setDocsPrintQueue(prev => {
      const updated = [...prev];
      if (!updated[idx]) return prev;
      const cur = updated[idx].scaleFactor || 1.0;
      const next = Math.max(0.3, Math.min(2.5, Math.round((cur + delta) * 100) / 100));
      updated[idx] = { ...updated[idx], scaleFactor: next };
      return updated;
    });
  };

  // Interactive A4 Print Preview: Adjust X Margin (Left & Right)
  const handleMarginXPreviewPage = (idx, delta, e) => {
    e?.stopPropagation();
    setDocsPrintQueue(prev => {
      const updated = [...prev];
      if (!updated[idx]) return prev;
      const cur = updated[idx].marginX || 0;
      const next = Math.max(0, Math.min(60, cur + delta));
      updated[idx] = { ...updated[idx], marginX: next };
      return updated;
    });
  };

  // Interactive A4 Print Preview: Adjust Y Margin (Top & Bottom)
  const handleMarginYPreviewPage = (idx, delta, e) => {
    e?.stopPropagation();
    setDocsPrintQueue(prev => {
      const updated = [...prev];
      if (!updated[idx]) return prev;
      const cur = updated[idx].marginY || 0;
      const next = Math.max(0, Math.min(60, cur + delta));
      updated[idx] = { ...updated[idx], marginY: next };
      return updated;
    });
  };

  // Interactive A4 Print Preview: Rotate individual page 90 degrees
  const handleRotatePreviewPage = (idx, e) => {
    e?.stopPropagation();
    const item = docsPrintQueue[idx];
    if (!item?.img) return;
    setDocsPrintQueue(prev => {
      const updated = [...prev];
      const curRot = updated[idx].rotateAngle || 0;
      updated[idx] = {
        ...updated[idx],
        rotateAngle: (curRot + 90) % 360
      };
      return updated;
    });
    showNotification(`Preview Page ${idx + 1} rotated 90°`);
  };

  // Interactive A4 Print Preview: Move page earlier in sequence
  const handleMoveUpPreviewPage = (idx, e) => {
    e?.stopPropagation();
    if (idx <= 0) return;
    setDocsPrintQueue(prev => {
      const updated = [...prev];
      const temp = updated[idx];
      updated[idx] = updated[idx - 1];
      updated[idx - 1] = temp;
      return updated;
    });
    setSelectedDocPreviewIdx(idx - 1);
    showNotification(`Moved page to position ${idx}`);
  };

  // Interactive A4 Print Preview: Move page later in sequence
  const handleMoveDownPreviewPage = (idx, e) => {
    e?.stopPropagation();
    if (idx >= docsPrintQueue.length - 1) return;
    setDocsPrintQueue(prev => {
      const updated = [...prev];
      const temp = updated[idx];
      updated[idx] = updated[idx + 1];
      updated[idx + 1] = temp;
      return updated;
    });
    setSelectedDocPreviewIdx(idx + 1);
    showNotification(`Moved page to position ${idx + 2}`);
  };

  // Interactive A4 Print Preview: Delete page from print preview
  const handleDeletePreviewPage = (idx, e) => {
    e?.stopPropagation();
    setDocsPrintQueue(prev => prev.filter((_, i) => i !== idx));
    setSelectedDocPreviewIdx(null);
    showNotification(`Removed page from print preview`);
  };

  // Download Current Active Page with adjustments applied
  const handleDownloadCurrentPage = async () => {
    const curPage = docPages[activePageIdx];
    if (!curPage?.img) {
      showNotification('No document page loaded to download!');
      return;
    }

    try {
      showNotification('Preparing high-res document page...');
      const adjustedImg = await applyAdjustmentsToImage(curPage.img, adjustments);
      const ext = docFormat.toLowerCase();
      const filename = `${docName.replace(/\.[^/.]+$/, '')}_page_${curPage.pageNum || activePageIdx + 1}.${ext}`;

      if (window.electronAPI?.saveFileDialog && window.electronAPI?.saveFile) {
        const { canceled, filePath } = await window.electronAPI.saveFileDialog(filename, ext);
        if (!canceled && filePath) {
          await window.electronAPI.saveFile(filePath, adjustedImg);
          if (window.electronAPI.openPath) {
            window.electronAPI.openPath(filePath);
          }
          showNotification(`Saved ${filename} successfully!`);
          return;
        }
      }

      // Browser download fallback
      const link = document.createElement('a');
      link.href = adjustedImg;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showNotification(`Downloaded ${filename}!`);
    } catch (e) {
      console.error('Download error:', e);
      showNotification('Failed to download document page.');
    }
  };

  // Compile selected ribbon documents strictly into a SINGLE multi-page PDF
  const handleExportSelectedDocsAsPdf = async () => {
    const selectedPages = docPages.filter(p => p.selected);
    const pagesToExport = selectedPages.length > 0
      ? selectedPages
      : (docPages[activePageIdx]?.img ? [docPages[activePageIdx]] : []);

    if (pagesToExport.length === 0) {
      showNotification('No document pages selected to export as PDF!');
      return;
    }

    setIsCompilingPdf(true);
    showNotification(`Compiling ${pagesToExport.length} page(s) into single PDF...`);

    try {
      // Process each page on an exact 300 DPI A4 Canvas applying per-document orientation, rotation, zoom, and adjustments
      const processedImages = [];
      for (let i = 0; i < pagesToExport.length; i++) {
        const pageItem = pagesToExport[i];
        const processedItem = await new Promise((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            const rot = (pageItem.rotateAngle || 0) % 360;
            const userScale = pageItem.scaleFactor || 1.0;
            const ori = pageItem.orientation || 'portrait';
            const isLandscape = ori === 'landscape';

            // 300 DPI Standard A4 dimensions
            // Landscape: 3508 x 2480 | Portrait: 2480 x 3508
            const a4W = isLandscape ? 3508 : 2480;
            const a4H = isLandscape ? 2480 : 3508;

            const canvas = document.createElement('canvas');
            canvas.width = a4W;
            canvas.height = a4H;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve({ dataUrl: pageItem.img, width: a4W, height: a4H });

            // 1. Pure crisp white A4 paper background
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, a4W, a4H);

            // 2. Adjustments (document-specific or active panel adjustments)
            const adjs = pageItem.adjustments || adjustments;
            let filterStr = `brightness(${adjs?.brightness ?? 100}%) contrast(${adjs?.contrast ?? 100}%) saturate(${adjs?.saturation ?? 100}%)`;
            if (adjs?.beautify) filterStr += ' contrast(1.12) brightness(1.08) saturate(1.15)';
            if (adjs?.autoCorrect) filterStr += ' contrast(1.18) brightness(1.05)';
            ctx.filter = filterStr;

            // 3. Proportional document fitting inside A4 printable boundaries
            const natW = img.naturalWidth || img.width || 2480;
            const natH = img.naturalHeight || img.height || 3508;
            const isQuarter = rot === 90 || rot === 270;
            const effectiveW = isQuarter ? natH : natW;
            const effectiveH = isQuarter ? natW : natH;

            // Standard print margin padding (~60px)
            const margin = 60;
            const maxW = a4W - (margin * 2);
            const maxH = a4H - (margin * 2);

            const fitScale = Math.min(maxW / effectiveW, maxH / effectiveH);
            const finalScale = fitScale * userScale;

            const drawW = natW * finalScale;
            const drawH = natH * finalScale;

            // 4. Draw document centered onto the A4 paper sheet with rotation and scale
            ctx.save();
            ctx.translate(a4W / 2, a4H / 2);
            if (rot !== 0) {
              ctx.rotate((rot * Math.PI) / 180);
            }
            ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
            ctx.restore();

            resolve({
              dataUrl: canvas.toDataURL('image/jpeg', 0.95),
              width: a4W,
              height: a4H
            });
          };
          img.onerror = () => resolve({ dataUrl: pageItem.img, width: 2480, height: 3508 });
          img.src = pageItem.img;
        });

        processedImages.push(processedItem);
      }

      // Call high-speed robust PDF compiler (backend or pure client-side fallback)
      const res = await compileDocumentPdf(processedImages);
      if (res && res.pdfDataUrl) {
        const filename = `${docName.replace(/\.[^/.]+$/, '')}_selected_docs.pdf`;

        if (window.electronAPI?.saveFileDialog && window.electronAPI?.saveFile) {
          const { canceled, filePath } = await window.electronAPI.saveFileDialog(filename, 'pdf');
          if (!canceled && filePath) {
            await window.electronAPI.saveFile(filePath, res.pdfDataUrl);
            if (window.electronAPI.openPath) {
              window.electronAPI.openPath(filePath);
            }
            showNotification(`Saved ${filename} successfully!`);
            return;
          }
        }

        // Web download fallback
        const link = document.createElement('a');
        link.href = res.pdfDataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showNotification(`Downloaded single PDF with ${res.totalPages} page(s)!`);
      } else {
        showNotification('Failed to generate PDF.');
      }
    } catch (err) {
      console.error('Export selected docs as PDF error:', err);
      showNotification(`Error generating single PDF: ${err.message || 'Unknown error'}`);
    } finally {
      setIsCompilingPdf(false);
    }
  };

  // File Upload Handlers with independent Front & Back separation and Live PDF/Image extraction
  const handleFileUpload = async (e, targetSide = null) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (activeMode === 'cards') {
      if (targetSide === 'front' || targetSide === 'back') {
        const file = files[0];
        processAndAssignSideImage(file, targetSide, file.name.replace(/\.[^/.]+$/, ''));
        e.target.value = null;
        return;
      } else {
        const newCards = files.map((file, idx) => {
          const url = URL.createObjectURL(file);
          return {
            id: `card_upload_${Date.now()}_${idx}`,
            name: file.name.replace(/\.[^/.]+$/, ''),
            type: 'custom',
            front: url,
            back: null,
            selected: true
          };
        });
        setCardsList(prev => [...prev, ...newCards]);
        if (cardsList.length === 0) setActiveCardIndex(0);
        showNotification(`Successfully added ${files.length} card(s) to track!`);
      }
    } else {
      // Docs Mode: Live PDF and Image processing into Document Track
      showNotification('Processing document file(s)...');
      const loadedPages = [];
      const detectOrientation = (dataUrl) => new Promise((resolve) => {
        if (!dataUrl) return resolve('portrait');
        const img = new Image();
        img.onload = () => {
          resolve((img.naturalWidth || img.width) > (img.naturalHeight || img.height) ? 'landscape' : 'portrait');
        };
        img.onerror = () => resolve('portrait');
        img.src = dataUrl;
      });

      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const file = files[fIdx];
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (isPdf) {
          try {
            const fileDataUrl = await readFileAsDataUrl(file);
            let pdfPages = [];
            try {
              pdfPages = await renderAllPdfPages(fileDataUrl);
            } catch (pErr) {
              // Fallback to backend PDF conversion
              const convRes = await convertPdfToImage(fileDataUrl, 0, 300);
              if (convRes?.image) {
                pdfPages = [convRes.image];
              }
            }

            if (pdfPages && pdfPages.length > 0) {
              for (let pIdx = 0; pIdx < pdfPages.length; pIdx++) {
                const dataUrl = pdfPages[pIdx];
                const detectedOri = await detectOrientation(dataUrl);
                loadedPages.push({
                  id: `doc_page_${Date.now()}_${fIdx}_${pIdx}`,
                  pageNum: loadedPages.length + 1,
                  img: dataUrl,
                  imgRaw: dataUrl,
                  selected: true,
                  docName: file.name,
                  rotateAngle: 0,
                  scaleFactor: 1.0,
                  orientation: detectedOri,
                  adjustments: {
                    brightness: 100,
                    contrast: 100,
                    saturation: 100,
                    beautify: false,
                    autoCorrect: false
                  }
                });
              }
            }
          } catch (pdfErr) {
            console.error('Failed reading PDF:', pdfErr);
          }
        } else {
          // Standard image file (JPEG, PNG, WebP)
          try {
            const dataUrl = await readFileAsDataUrl(file);
            const detectedOri = await detectOrientation(dataUrl);
            loadedPages.push({
              id: `doc_page_${Date.now()}_${fIdx}`,
              pageNum: loadedPages.length + 1,
              img: dataUrl,
              imgRaw: dataUrl,
              selected: true,
              docName: file.name,
              rotateAngle: 0,
              scaleFactor: 1.0,
              orientation: detectedOri,
              adjustments: {
                brightness: 100,
                contrast: 100,
                saturation: 100,
                beautify: false,
                autoCorrect: false
              }
            });
          } catch (imgErr) {
            console.error('Failed reading image file:', imgErr);
          }
        }
      }

      if (loadedPages.length > 0) {
        setDocName(files[0].name);
        setDocPages(prev => {
          const combined = [...prev, ...loadedPages];
          return combined.map((p, idx) => ({ ...p, pageNum: idx + 1 }));
        });
        setActivePageIdx(0); // Immediately bind activeDocument to Page 1 and render below
        if (onChangeAdjustments) {
          onChangeAdjustments({
            brightness: 100,
            contrast: 100,
            saturation: 100,
            beautify: false,
            autoCorrect: false
          });
        }
        showNotification(`Successfully loaded ${files[0].name} (${loadedPages.length} pages)!`);
      }
    }
    e.target.value = null;
  };

  // Drag & Drop Image Assignment to Front Side or Back Side
  const handleAssignDroppedImage = (imageUrl, targetSide, imageName = '') => {
    if (!imageUrl) return;
    processAndAssignSideImage(imageUrl, targetSide, imageName);
  };

  const handleThumbnailDragStart = (e, card, idx) => {
    const imgUrl = card.front || card.img || '';
    const payload = {
      cardIndex: idx,
      cardId: card.id,
      imageUrl: imgUrl,
      name: card.name
    };
    e.dataTransfer.setData('application/json', JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', imgUrl);
    e.dataTransfer.setData('text/uri-list', imgUrl);
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const handleContainerDragOver = (e, side) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (dragOverSide !== side) {
      setDragOverSide(side);
    }
  };

  const handleContainerDragLeave = (e, side) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    if (dragOverSide === side) {
      setDragOverSide(null);
    }
  };

  const handleContainerDrop = (e, side) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverSide(null);

    // 1. Check for files dropped directly from local file system
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith('image/')) {
        processAndAssignSideImage(file, side, file.name.replace(/\.[^/.]+$/, ''));
        return;
      }
    }

    // 2. Check for drag payload from top horizontal thumbnail row
    const jsonStr = e.dataTransfer.getData('application/json');
    if (jsonStr) {
      try {
        const data = JSON.parse(jsonStr);
        if (data.imageUrl) {
          processAndAssignSideImage(data.imageUrl, side, data.name);
          return;
        }
      } catch (err) {}
    }

    // 3. Text/URI-list fallback
    const uri = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (uri && uri.trim()) {
      processAndAssignSideImage(uri.trim(), side);
    }
  };

  const handleRemoveSelectedCards = () => {
    if (activeMode === 'cards') {
      const remaining = cardsList.filter(c => !c.selected);
      setCardsList(remaining);
      setActiveCardIndex(0);
      showNotification('Removed selected cards.');
    } else {
      const remaining = docPages.filter(p => !p.selected);
      setDocPages(remaining);
      setActivePageIdx(0);
      showNotification('Removed selected pages.');
    }
  };

  const getGridConfig = () => {
    if (gridMode === '2') {
      return { cols: 1, rows: 2, totalSlots: 2, cardWmm: 85.6, cardHmm: 54 };
    }
    if (gridMode === '4') {
      return { cols: 2, rows: 2, totalSlots: 4, cardWmm: 85.6, cardHmm: 54 };
    }
    if (gridMode === '6') {
      return { cols: 2, rows: 3, totalSlots: 6, cardWmm: 85.6, cardHmm: 54 };
    }
    if (gridMode === '8') {
      return { cols: 2, rows: 4, totalSlots: 8, cardWmm: 85.6, cardHmm: 54 };
    }
    if (gridMode === 'custom') {
      const count = Math.max(1, Math.min(24, parseInt(customCardsPerPage, 10) || 10));
      const wMm = Math.max(20, Math.min(200, parseFloat(customCardWidth) || 85.6));
      const hMm = Math.max(20, Math.min(280, parseFloat(customCardHeight) || 54));
      const c = count === 1 ? 1 : wMm > 100 ? 1 : 2;
      const r = Math.max(1, Math.ceil(count / c));
      return { cols: c, rows: r, totalSlots: count, cardWmm: wMm, cardHmm: hMm };
    }
    // Default A4 Grid: 5 Rows x 2 Columns = 10 uniform slots (5 double-sided cards)
    return { cols: 2, rows: 5, totalSlots: 10, cardWmm: 85.6, cardHmm: 54 };
  };

  const { cols, rows, totalSlots, cardWmm, cardHmm } = getGridConfig();

  // Helper: Find next available empty slot indices on the A4 sheet
  const addItemsToEmptySlots = (itemsToAdd) => {
    if (!itemsToAdd || itemsToAdd.length === 0) return false;
    const occupied = new Set(
      printQueue
        .map((p, idx) => (typeof p.slotIndex === 'number' ? p.slotIndex : idx))
        .filter((s) => s >= 0 && s < totalSlots)
    );
    const freeSlots = [];
    for (let i = 0; i < totalSlots; i++) {
      if (!occupied.has(i)) freeSlots.push(i);
    }

    if (freeSlots.length < itemsToAdd.length) {
      const msg = `A4 Sheet Limit Reached! (${occupied.size}/${totalSlots} slots full). Please delete a card or click Reset to clear the sheet first.`;
      showNotification(msg);
      if (typeof window !== 'undefined' && window.alert) {
        window.alert(msg);
      }
      return false;
    }

    const placedItems = itemsToAdd.map((item, i) => ({
      ...item,
      slotIndex: freeSlots[i],
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
      isLocked: false
    }));

    commitPrintQueue((prev) => [...prev, ...placedItems]);
    return true;
  };

  // Add Front + Back simultaneously into next 2 available empty slots on A4 sheet
  const handleAddFrontBackToPrint = async () => {
    if (!activeCard || (!activeCard.front && !activeCard.back)) {
      showNotification('Please upload Front or Back card image first.');
      return;
    }

    const itemsToAdd = [];
    if (activeCard.front) {
      let finalFront = activeCard.front;
      if (isPhotoSelected && photoBoxSide === 'front') {
        finalFront = await applySelectivePhotoAdjustments(activeCard.front, adjustments, photoBox);
      } else if (!isPhotoSelected) {
        finalFront = await applyAdjustmentsToImage(activeCard.front, adjustments);
      }
      itemsToAdd.push({
        id: `print_front_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        type: 'front',
        img: finalFront,
        name: `${activeCard.name || 'Card'} (Front)`
      });
    }
    if (activeCard.back) {
      let finalBack = activeCard.back;
      if (isPhotoSelected && photoBoxSide === 'back') {
        finalBack = await applySelectivePhotoAdjustments(activeCard.back, adjustments, photoBox);
      } else if (!isPhotoSelected) {
        finalBack = await applyAdjustmentsToImage(activeCard.back, adjustments);
      }
      itemsToAdd.push({
        id: `print_back_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        type: 'back',
        img: finalBack,
        name: `${activeCard.name || 'Card'} (Back)`
      });
    }

    if (addItemsToEmptySlots(itemsToAdd)) {
      showNotification(`Placed ${itemsToAdd.length} card side${itemsToAdd.length > 1 ? 's' : ''} onto A4 sheet!`);
    }
  };

  // Interactive A4 Sheet: Delete individual unlocked card from sheet
  const handleDeletePrintCard = (cardId) => {
    const target = printQueueRef.current.find((item) => item.id === cardId);
    if (target?.isLocked) {
      showNotification('Card is locked! Unlock it first to delete.');
      return;
    }
    commitPrintQueue((prev) => prev.filter((item) => item.id !== cardId));
    setSelectedPrintIds((prev) => prev.filter((id) => id !== cardId));
    showNotification('Card removed from slot.');
  };

  // Interactive A4 Sheet: Rotate individual unlocked card by +90°
  const handleRotatePrintCard90 = (cardId) => {
    const target = printQueueRef.current.find((item) => item.id === cardId);
    if (target?.isLocked) {
      showNotification('Card is locked! Unlock it first to rotate.');
      return;
    }
    commitPrintQueue((prev) =>
      prev.map((item) =>
        item.id === cardId ? { ...item, rotation: ((item.rotation || 0) + 90) % 360 } : item
      )
    );
  };

  // Interactive A4 Sheet: Toggle Lock / Unlock on individual card
  const handleToggleLockPrintCard = (cardId) => {
    commitPrintQueue((prev) =>
      prev.map((item) =>
        item.id === cardId ? { ...item, isLocked: !item.isLocked } : item
      )
    );
  };

  // Helper: Find which fixed grid slot the pointer is currently over
  const findSlotUnderPointer = (clientX, clientY) => {
    for (let i = 0; i < totalSlots; i++) {
      const el = slotRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return i;
      }
    }
    return null;
  };

  // Interactive A4 Sheet: Pointer Drag (with Auto-Snap to Grid Slots) & 360° Rotation Listeners
  useEffect(() => {
    const handlePointerMove = (e) => {
      const action = pointerActionRef.current;
      if (!action) return;

      const zoomFactor = cardZoom / 100 || 1;
      if (action.mode === 'drag') {
        const dx = (e.clientX - action.startX) / zoomFactor;
        const dy = (e.clientY - action.startY) / zoomFactor;
        const hovered = findSlotUnderPointer(e.clientX, e.clientY);
        setHoverSlotIndex(hovered);

        setPrintQueue((prev) =>
          prev.map((item) => {
            if (item.isLocked) return item;
            const orig = action.origOffsets[item.id];
            if (!orig) return item;
            return {
              ...item,
              offsetX: Math.round(orig.x + dx),
              offsetY: Math.round(orig.y + dy)
            };
          })
        );
      } else if (action.mode === 'rotate') {
        const angleRad = Math.atan2(e.clientY - action.centerY, e.clientX - action.centerX);
        let deg = Math.round((angleRad * 180) / Math.PI + 90);
        deg = ((deg % 360) + 360) % 360;
        setPrintQueue((prev) =>
          prev.map((item) =>
            item.id === action.cardId && !item.isLocked ? { ...item, rotation: deg } : item
          )
        );
      }
    };

    const handlePointerUp = (e) => {
      const action = pointerActionRef.current;
      pointerActionRef.current = null;
      setHoverSlotIndex(null);
      if (!action) return;

      if (action.mode === 'drag') {
        const targetSlot = findSlotUnderPointer(e.clientX, e.clientY);
        const primaryCardId = action.primaryCardId;
        const origSlot = action.origSlotIndex;

        commitPrintQueue((prev) => {
          const primaryCard = prev.find((p) => p.id === primaryCardId);
          if (!primaryCard || primaryCard.isLocked) {
            return prev.map((p) =>
              action.origOffsets[p.id] ? { ...p, offsetX: 0, offsetY: 0 } : p
            );
          }

          if (targetSlot !== null && targetSlot !== origSlot) {
            const occupant = prev.find(
              (p, idx) =>
                p.id !== primaryCardId &&
                (typeof p.slotIndex === 'number' ? p.slotIndex : idx) === targetSlot
            );
            if (occupant?.isLocked) {
              showNotification(`Slot ${targetSlot + 1} is locked! Unlock it first.`);
              return prev.map((p) =>
                action.origOffsets[p.id] ? { ...p, offsetX: 0, offsetY: 0 } : p
              );
            }
            return prev.map((p) => {
              if (p.id === primaryCardId) {
                return { ...p, slotIndex: targetSlot, offsetX: 0, offsetY: 0 };
              }
              if (occupant && p.id === occupant.id) {
                return { ...p, slotIndex: origSlot, offsetX: 0, offsetY: 0 };
              }
              return action.origOffsets[p.id] ? { ...p, offsetX: 0, offsetY: 0 } : p;
            });
          }

          // Snap cleanly back into slot center
          return prev.map((p) =>
            action.origOffsets[p.id] ? { ...p, offsetX: 0, offsetY: 0 } : p
          );
        });
      } else if (action.mode === 'rotate') {
        commitPrintQueue((prev) => [...prev]);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [cardZoom, totalSlots]);

  // Canvas builder for 300 DPI high-resolution output matching live A4 preview precisely
  const generateHighResSheetCanvas = async () => {
    return new Promise((resolve, reject) => {
      try {
        const { cols: cCount, rows: rCount, totalSlots: maxSlots, cardWmm: wMm, cardHmm: hMm } = getGridConfig();
        const activeItems = printQueue.filter((item, idx) => {
          const sIdx = typeof item.slotIndex === 'number' ? item.slotIndex : idx;
          return sIdx >= 0 && sIdx < maxSlots;
        });
        if (activeItems.length === 0) {
          throw new Error('Print preview sheet is empty. Please add cards first.');
        }

        const A4_W = 2480;
        const A4_H = 3508;
        const canvas = document.createElement('canvas');
        canvas.width = A4_W;
        canvas.height = A4_H;
        const ctx = canvas.getContext('2d');

        // Crisp white A4 sheet background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, A4_W, A4_H);

        // Map UI preview sheet (~320x448) to 300 DPI A4 canvas (2480x3508)
        const sheetPreviewW = a4SheetRef.current?.clientWidth || 320;
        const sheetPreviewH = a4SheetRef.current?.clientHeight || 448;
        const scaleX = A4_W / sheetPreviewW;
        const scaleY = A4_H / sheetPreviewH;

        const mX = Math.round(marginX * scaleX);
        const mY = Math.round(marginY * scaleY);
        const gap = Math.round(cardGap * scaleX);

        const availW = A4_W - mX * 2;
        const availH = A4_H - mY * 2;

        const cellW = (availW - (cCount - 1) * gap) / cCount;
        const cellH = (availH - (rCount - 1) * gap) / rCount;

        const targetRatio = wMm / hMm;
        let baseCardW, baseCardH;
        if (cellW / cellH > targetRatio) {
          baseCardH = cellH;
          baseCardW = cellH * targetRatio;
        } else {
          baseCardW = cellW;
          baseCardH = cellW / targetRatio;
        }

        const scaleMul = cardScale / 100.0;
        const finalCardW = baseCardW * scaleMul;
        const finalCardH = baseCardH * scaleMul;
        const scaledRadius = Math.max(0, cornerRadius * scaleX);

        const loadImage = (src) => new Promise((res) => {
          if (!src) return res(null);
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => res(img);
          img.onerror = () => res(null);
          img.src = src;
        });

        Promise.all(activeItems.map(item => loadImage(item.front || item.img))).then(loadedImgs => {
          activeItems.forEach((item, idx) => {
            const img = loadedImgs[idx];
            const slotIdx = typeof item.slotIndex === 'number' ? item.slotIndex : idx;
            const r = Math.floor(slotIdx / cCount);
            const c = slotIdx % cCount;

            const cellLeft = mX + c * (cellW + gap);
            const cellTop = mY + r * (cellH + gap);

            const cardX = cellLeft + (cellW - finalCardW) / 2 + (item.offsetX || 0) * scaleX;
            const cardY = cellTop + (cellH - finalCardH) / 2 + (item.offsetY || 0) * scaleY;
            const centerX = cardX + finalCardW / 2;
            const centerY = cardY + finalCardH / 2;
            const angleRad = ((item.rotation || 0) * Math.PI) / 180;

            ctx.save();
            ctx.translate(centerX, centerY);
            if (angleRad !== 0) ctx.rotate(angleRad);

            const drawX = -finalCardW / 2;
            const drawY = -finalCardH / 2;

            // Rounded corner clip path
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') {
              ctx.roundRect(drawX, drawY, finalCardW, finalCardH, scaledRadius);
            } else {
              ctx.rect(drawX, drawY, finalCardW, finalCardH);
            }
            ctx.clip();

            // Card white background
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(drawX, drawY, finalCardW, finalCardH);

            if (img && img.naturalWidth && img.naturalHeight) {
              // Exact full-image fit (zero top/bottom/side cropping, matching Front/Back preview frames)
              ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, drawX, drawY, finalCardW, finalCardH);
            }
            ctx.restore();

            // Subtle rounded border
            ctx.save();
            ctx.translate(centerX, centerY);
            if (angleRad !== 0) ctx.rotate(angleRad);
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') {
              ctx.roundRect(-finalCardW / 2, -finalCardH / 2, finalCardW, finalCardH, scaledRadius);
            } else {
              ctx.rect(-finalCardW / 2, -finalCardH / 2, finalCardW, finalCardH);
            }
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.restore();
          });

          resolve(canvas);
        }).catch(reject);
      } catch (err) {
        reject(err);
      }
    });
  };

  // Direct Print: prints strictly the finalized A4 sheet inside an isolated print frame
  const handleDirectPrintAction = async () => {
    if (activeMode === 'docs') {
      const docsToPrint = docsPrintQueue.length > 0 ? docsPrintQueue : (docPages[activePageIdx]?.img ? [docPages[activePageIdx]] : []);
      if (docsToPrint.length === 0) {
        showNotification('Print preview is empty! Click "➕ Add to Print Preview" first.');
        return;
      }

      try {
        showNotification('Preparing A4 Document Sheet for printing...');
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        const itemsPerSheet =
          pageLayoutCount === '1' ? 1 :
          pageLayoutCount === '2' ? 2 :
          pageLayoutCount === '4' ? 4 :
          pageLayoutCount === '6' ? 6 :
          (customRows * customCols) || 4;

        const gridCols =
          pageLayoutCount === '1' ? 1 :
          pageLayoutCount === '2' ? (currentDocOrientation === 'landscape' ? 2 : 1) :
          pageLayoutCount === '4' ? 2 :
          pageLayoutCount === '6' ? (currentDocOrientation === 'landscape' ? 3 : 2) : 2;

        const gridRows =
          pageLayoutCount === '1' ? 1 :
          pageLayoutCount === '2' ? (currentDocOrientation === 'landscape' ? 1 : 2) :
          pageLayoutCount === '4' ? 2 :
          pageLayoutCount === '6' ? (currentDocOrientation === 'landscape' ? 2 : 3) : 2;

        const printChunks = [];
        for (let i = 0; i < docsToPrint.length; i += itemsPerSheet) {
          printChunks.push(docsToPrint.slice(i, i + itemsPerSheet));
        }

        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Print - ${docName}</title>
              <style>
                @page { size: A4 ${currentDocOrientation}; margin: 8mm; }
                html, body { margin: 0; padding: 0; background: #fff; width: 100%; height: 100%; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .sheet-page {
                  width: 100%;
                  height: 100%;
                  max-height: 100%;
                  display: grid;
                  grid-template-columns: repeat(${gridCols}, 1fr);
                  grid-template-rows: repeat(${gridRows}, 1fr);
                  gap: 6mm;
                  box-sizing: border-box;
                  page-break-after: always;
                  break-after: page;
                  overflow: hidden;
                }
                .sheet-page:last-child {
                  page-break-after: auto;
                  break-after: auto;
                }
                .cell {
                  width: 100%;
                  height: 100%;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  overflow: hidden;
                }
                img {
                  max-width: 100%;
                  max-height: 100%;
                  object-fit: contain;
                  display: block;
                }
              </style>
            </head>
            <body>
              ${printChunks.map(chunk => `
                <div class="sheet-page">
                  ${chunk.map(d => `
                    <div class="cell" style="padding: ${d.marginY || 0}px ${d.marginX || 0}px; box-sizing: border-box;">
                      <img src="${d.img}" style="transform: rotate(${d.rotateAngle || 0}deg) scale(${d.scaleFactor || 1.0}); transform-origin: center; filter: brightness(${d.adjustments?.brightness || 100}%) contrast(${d.adjustments?.contrast || 100}%) saturate(${d.adjustments?.saturation || 100}%);" />
                    </div>
                  `).join('')}
                </div>
              `).join('')}
            </body>
          </html>
        `);
        doc.close();

        // Ensure all images are fully loaded before triggering print dialog
        const docImgs = Array.from(doc.images || []);
        if (docImgs.length > 0) {
          await Promise.all(
            docImgs.map(img => {
              if (img.complete) return Promise.resolve();
              return new Promise(res => {
                img.onload = res;
                img.onerror = res;
              });
            })
          );
        }

        setTimeout(() => {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
          }, 4000);
        }, 300);
        return;
      } catch (err) {
        console.error('Docs print error:', err);
        showNotification('Docs print failed.');
        return;
      }
    }

    const { totalSlots: maxSlots } = getGridConfig();
    const activeItems = printQueue.filter((item, idx) => (typeof item.slotIndex === 'number' ? item.slotIndex : idx) < maxSlots);
    if (activeItems.length === 0) {
      showNotification('Print preview sheet is empty. Please add cards first.');
      return;
    }

    try {
      showNotification('Preparing A4 sheet for direct printing...');
      const canvas = await generateHighResSheetCanvas();
      const sheetDataUrl = canvas.toDataURL('image/png');

      if (window.ipcRenderer?.send) {
        window.ipcRenderer.send('open-print-window', {
          type: 'idcard',
          activePrinter,
          snapshot: sheetDataUrl
        });
        return;
      }

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow.document;
      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Print - Digital Cyber Cafe Special Card</title>
            <style>
              @page {
                size: A4 portrait;
                margin: 0;
              }
              html, body {
                margin: 0;
                padding: 0;
                width: 100%;
                height: 100%;
                overflow: hidden;
                background: #ffffff;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .sheet-box {
                width: 100vw;
                height: 100vh;
                margin: 0;
                padding: 0;
                display: flex;
                align-items: center;
                justify-content: center;
              }
              img {
                width: 100%;
                height: 100%;
                object-fit: contain;
                display: block;
              }
            </style>
          </head>
          <body>
            <div class="sheet-box">
              <img src="${sheetDataUrl}" />
            </div>
          </body>
        </html>
      `);
      doc.close();

      iframe.contentWindow.focus();
      setTimeout(() => {
        iframe.contentWindow.print();
        setTimeout(() => {
          if (iframe.parentNode) {
            document.body.removeChild(iframe);
          }
        }, 1500);
      }, 400);
    } catch (err) {
      showNotification('Print failed: ' + (err.message || 'Unknown error'));
    }
  };

  // Real Export implementation for JPG, PNG, PDF, and Word (DOCX)
  const handleExportSheet = async (format = 'PNG') => {
    const { totalSlots: maxSlots } = getGridConfig();
    const activeItems = printQueue.filter((item, idx) => (typeof item.slotIndex === 'number' ? item.slotIndex : idx) < maxSlots);
    if (activeItems.length === 0) {
      showNotification('Print preview sheet is empty. Please add cards first.');
      return;
    }

    try {
      showNotification(`Generating high-resolution A4 sheet (${format})...`);
      const canvas = await generateHighResSheetCanvas();
      const rawDataUrl = format === 'JPG' ? canvas.toDataURL('image/jpeg', 0.95) : canvas.toDataURL('image/png');

      let finalDataUrl = rawDataUrl;
      let finalExt = format.toLowerCase();
      if (finalExt === 'jpeg') finalExt = 'jpg';

      if (format === 'PDF' || format === 'DOCX' || format === 'WORD') {
        const res = await exportSpecialCardSheet(rawDataUrl, format);
        if (res && res.dataUrl) {
          finalDataUrl = res.dataUrl;
          finalExt = (res.format || format).toLowerCase();
        } else {
          throw new Error('Export service did not return file data');
        }
      }

      // Save file through native save dialog in Electron, or fallback download
      const defaultFilename = `id-cards-sheet-${Date.now()}.${finalExt}`;
      if (window.electronAPI?.saveFileDialog && window.electronAPI?.saveFile) {
        const { canceled, filePath } = await window.electronAPI.saveFileDialog(defaultFilename, finalExt);
        if (canceled || !filePath) {
          showNotification('Export canceled.');
          return;
        }
        await window.electronAPI.saveFile(filePath, finalDataUrl);
        if (window.electronAPI.openPath) {
          window.electronAPI.openPath(filePath);
        }
        showNotification(`Exported sheet as ${format.toUpperCase()} successfully!`);
      } else {
        const link = document.createElement('a');
        link.href = finalDataUrl;
        link.download = defaultFilename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showNotification(`Exported sheet as ${format.toUpperCase()} successfully!`);
      }
    } catch (err) {
      console.error('Export error:', err);
      showNotification('Export failed: ' + (err.message || 'Check connection or dependencies'));
    }
  };

  const handleApplyPerspectiveCrop = (croppedDataUrl) => {
    if (perspectiveModalState.targetSide === 'doc') {
      if (docPages.length === 0 || activePageIdx < 0 || activePageIdx >= docPages.length) return;
      const updated = [...docPages];
      updated[activePageIdx] = {
        ...updated[activePageIdx],
        img: croppedDataUrl
      };
      setDocPages(updated);
      setPerspectiveModalState(prev => ({ ...prev, isOpen: false, imageSrc: null }));
      showNotification(`✨ Page ${docPages[activePageIdx].pageNum || (activePageIdx + 1)} cropped & straightened!`);
      return;
    }

    if (!activeCard) return;
    const side = perspectiveModalState.targetSide;
    const updated = [...cardsList];
    const current = { ...updated[activeCardIndex] };
    if (side === 'front') {
      current.front = croppedDataUrl;
    } else {
      current.back = croppedDataUrl;
    }
    updated[activeCardIndex] = current;
    setCardsList(updated);
    setPerspectiveModalState(prev => ({ ...prev, isOpen: false, imageSrc: null }));
    showNotification(`✨ ${side === 'front' ? 'Front Side' : 'Back Side'} cropped & straightened to card frame!`);
  };

  return (
    <div className="flex-1 grid grid-cols-9 gap-3 overflow-hidden h-full relative">
      
      {/* Toast Notification Banner */}
      {notification && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2 rounded-xl shadow-xl flex items-center gap-2 text-xs font-bold border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      {/* 360° Rotate & 4-Point Free Perspective Crop Modal */}
      <PerspectiveCropModal
        isOpen={perspectiveModalState.isOpen}
        onClose={() => setPerspectiveModalState(prev => ({ ...prev, isOpen: false, imageSrc: null }))}
        imageSrc={perspectiveModalState.imageSrc}
        preset={perspectiveModalState.preset}
        title={perspectiveModalState.title}
        onApplyCrop={handleApplyPerspectiveCrop}
      />

      {/* PDF Password Modal for Password-Protected Aadhaar / PAN / e-ID PDFs */}
      <PdfPasswordModal
        isOpen={pdfPasswordState.isOpen}
        fileName={pdfPasswordState.fileName}
        errorMessage={pdfPasswordState.errorMessage}
        isSubmitting={pdfPasswordState.isSubmitting}
        onSubmit={handlePdfPasswordSubmit}
        onCancel={() =>
          setPdfPasswordState({
            isOpen: false,
            fileName: '',
            dataUrl: null,
            targetSide: 'front',
            errorMessage: '',
            isSubmitting: false
          })
        }
      />

      {/* Hidden File Inputs */}
      <input type="file" ref={fileInputRef} multiple accept="image/*,.pdf" onChange={handleFileUpload} className="hidden" />
      <input type="file" ref={docFileInputRef} multiple accept="image/*,.pdf" onChange={handleFileUpload} className="hidden" />
      <input type="file" ref={replaceFrontRef} accept="image/*,.pdf" onChange={(e) => handleFileUpload(e, 'front')} className="hidden" />
      <input type="file" ref={replaceBackRef} accept="image/*,.pdf" onChange={(e) => handleFileUpload(e, 'back')} className="hidden" />

      {/* CENTER WORKSPACE (Cols 1 to 5) */}
      <div className="col-span-5 flex flex-col gap-2.5 overflow-y-auto pr-1">
        
        {/* TOP MODE SWITCHER */}
        <div className="bg-white rounded-xl border border-slate-200 p-1 flex items-center justify-center gap-1.5 shadow-2xs shrink-0">
          <button
            type="button"
            onClick={() => setActiveMode('cards')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeMode === 'cards'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Photo Album</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('docs');
              if (onChangeAdjustments) {
                const currentDocAdjs = docPages[activePageIdx]?.adjustments || {
                  brightness: 100,
                  contrast: 100,
                  saturation: 100,
                  beautify: false,
                  autoCorrect: false
                };
                onChangeAdjustments(currentDocAdjs);
              }
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeMode === 'docs'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PVC Card Mode</span>
          </button>
        </div>

        {/* ================= PHOTO ALBUM MODE UI ================= */}
        {activeMode === 'cards' && (
          <>
            {/* Main Card Editor (Clean Aadhaar-style Front & Back Containers) */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex-1 flex flex-col justify-between">
              <div>
                <div className="grid grid-cols-2 gap-4 mb-4">
                  {/* 1. FRONT SIDE FRAME */}
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between mb-2 px-0.5 min-h-[22px]">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-800">Front Side</span>
                        {activeSide === 'front' && (
                          <span className="px-2 py-0.5 bg-[#e6f4ff] text-[#1677ff] rounded-md text-[10px] font-bold">
                            Active
                          </span>
                        )}
                      </div>
                      {activeCard?.front && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isPhotoSelected && photoBoxSide === 'front') {
                              setIsPhotoSelected(false);
                            } else {
                              setActiveSide('front');
                              setPhotoBoxSide('front');
                              setIsPhotoSelected(true);
                            }
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all cursor-pointer ${
                            isPhotoSelected && photoBoxSide === 'front'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                              : 'bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-600 border-slate-200'
                          }`}
                          title="Toggle Photo Selection Box (when active, Brightness/Beautify affect ONLY the photo; when off, they affect the whole card)"
                        >
                          {isPhotoSelected && photoBoxSide === 'front' ? 'Photo Selected ✓' : 'Select Photo'}
                        </button>
                      )}
                    </div>

                    <div
                      id="special-card-front-container"
                      onClick={() => {
                        setActiveSide('front');
                        if (isPhotoSelected) setIsPhotoSelected(false);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (!activeCard?.front && !activeCard?.frontRaw) return;
                        setPerspectiveModalState({
                          isOpen: true,
                          imageSrc: activeCard?.frontRaw || activeCard?.front,
                          targetSide: 'front',
                          preset: 'card',
                          title: 'Full PDF / Document Crop • Front Side'
                        });
                      }}
                      onDragOver={(e) => handleContainerDragOver(e, 'front')}
                      onDragEnter={(e) => handleContainerDragOver(e, 'front')}
                      onDragLeave={(e) => handleContainerDragLeave(e, 'front')}
                      onDrop={(e) => handleContainerDrop(e, 'front')}
                      className={`relative aspect-[85.6/54] rounded-2xl border-2 transition-all overflow-hidden cursor-pointer group bg-slate-50 flex items-center justify-center select-none shadow-2xs p-0 m-0 ${
                        dragOverSide === 'front'
                          ? 'border-[#1677ff] bg-blue-50/50 ring-2 ring-blue-500/30 shadow-md'
                          : activeSide === 'front'
                          ? 'border-[#1677ff] ring-2 ring-blue-500/20 shadow-sm'
                          : 'border-dashed border-slate-300 hover:border-blue-300'
                      }`}
                    >
                      {/* Top-Left Circular Crop Button (Crops the currently cropped card) */}
                      {activeCard?.front && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPerspectiveModalState({
                              isOpen: true,
                              imageSrc: activeCard?.front || activeCard?.frontRaw,
                              targetSide: 'front',
                              preset: 'card',
                              title: 'Crop Card • Front Side (Double-click card for Full PDF)'
                            });
                          }}
                          className="absolute top-2.5 left-2.5 z-20 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-slate-700 hover:text-blue-600 shadow-md border border-slate-200/80 flex items-center justify-center cursor-pointer transition-all"
                          title="Crop this Card (Double-click card to open full PDF)"
                        >
                          <Crop className="w-4 h-4" />
                        </button>
                      )}

                      {/* Top-Right Circular Upload / Replace Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          replaceFrontRef.current?.click();
                        }}
                        className={`absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-slate-700 hover:text-blue-600 shadow-md border border-slate-200/80 flex items-center justify-center cursor-pointer transition-all ${
                          !activeCard?.front ? 'opacity-100' : 'opacity-90 hover:opacity-100'
                        }`}
                        title="Upload or Replace File (Image / PDF)"
                      >
                        <Upload className="w-4 h-4" />
                      </button>

                      {/* Deskew Loader */}
                      {isDeskewing === 'front' && (
                        <div className="absolute inset-0 bg-white/95 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 z-30 rounded-2xl">
                          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                          <span className="text-[10px] font-bold text-blue-700 animate-pulse text-center px-2">
                            Auto-Detecting Corners & Straightening...
                          </span>
                        </div>
                      )}

                      {/* Image or Empty State */}
                      {activeCard?.front ? (
                        <>
                          <img
                            src={activeCard.front}
                            alt="Front"
                            className="w-full h-full object-fill block pointer-events-none rounded-none select-none"
                            style={{
                              filter: !isPhotoSelected ? buildCardFilterString(adjustments) : 'none'
                            }}
                          />
                          {/* Photo-Selective Filter Overlay + Draggable Frame */}
                          {isPhotoSelected && photoBoxSide === 'front' && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                photoBoxActionRef.current = {
                                  side: 'front',
                                  mode: 'move',
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  origBox: { ...photoBox }
                                };
                              }}
                              style={{
                                left: `${photoBox.x}%`,
                                top: `${photoBox.y}%`,
                                width: `${photoBox.width}%`,
                                height: `${photoBox.height}%`
                              }}
                              className="absolute border-2 border-dashed border-blue-500 shadow-[0_0_0_1px_rgba(255,255,255,0.8)] cursor-move z-20"
                              title="Drag to position over Photo • Adjustments apply ONLY inside this box"
                            >
                              <div className="w-full h-full overflow-hidden relative pointer-events-none">
                                <img
                                  src={activeCard.front}
                                  alt=""
                                  style={{
                                    position: 'absolute',
                                    width: `${(100 / Math.max(1, photoBox.width)) * 100}%`,
                                    height: `${(100 / Math.max(1, photoBox.height)) * 100}%`,
                                    maxWidth: 'none',
                                    left: `${(-photoBox.x / Math.max(1, photoBox.width)) * 100}%`,
                                    top: `${(-photoBox.y / Math.max(1, photoBox.height)) * 100}%`,
                                    filter: buildCardFilterString(adjustments)
                                  }}
                                  className="object-fill"
                                />
                              </div>
                              {['nw', 'ne', 'sw', 'se'].map((h) => (
                                <div
                                  key={h}
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    photoBoxActionRef.current = {
                                      side: 'front',
                                      mode: h,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      origBox: { ...photoBox }
                                    };
                                  }}
                                  className={`absolute w-2.5 h-2.5 rounded-full bg-white border-2 border-blue-600 shadow-xs z-30 ${
                                    h === 'nw' ? '-top-1 -left-1 cursor-nwse-resize' :
                                    h === 'ne' ? '-top-1 -right-1 cursor-nesw-resize' :
                                    h === 'sw' ? '-bottom-1 -left-1 cursor-nesw-resize' :
                                    '-bottom-1 -right-1 cursor-nwse-resize'
                                  }`}
                                />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            replaceFrontRef.current?.click();
                          }}
                          className="flex flex-col items-center justify-center text-slate-400 p-4 text-center cursor-pointer hover:text-blue-500 transition-colors select-none"
                        >
                          <Upload className="w-8 h-8 mb-2 text-slate-400" />
                          <span className="text-xs font-bold text-slate-600">Front Side (Empty)</span>
                          <span className="text-[10px] text-slate-400">Click to Upload PDF / Image</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. BACK SIDE FRAME */}
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between mb-2 px-0.5 min-h-[22px]">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-800">Back Side</span>
                        {activeSide === 'back' && (
                          <span className="px-2 py-0.5 bg-[#e6f4ff] text-[#1677ff] rounded-md text-[10px] font-bold">
                            Active
                          </span>
                        )}
                      </div>
                      {activeCard?.back && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isPhotoSelected && photoBoxSide === 'back') {
                              setIsPhotoSelected(false);
                            } else {
                              setActiveSide('back');
                              setPhotoBoxSide('back');
                              setIsPhotoSelected(true);
                            }
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all cursor-pointer ${
                            isPhotoSelected && photoBoxSide === 'back'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                              : 'bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-600 border-slate-200'
                          }`}
                          title="Toggle Photo Selection Box"
                        >
                          {isPhotoSelected && photoBoxSide === 'back' ? 'Photo Selected ✓' : 'Select Photo'}
                        </button>
                      )}
                    </div>

                    <div
                      id="special-card-back-container"
                      onClick={() => {
                        setActiveSide('back');
                        if (isPhotoSelected) setIsPhotoSelected(false);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (!activeCard?.back && !activeCard?.backRaw) return;
                        setPerspectiveModalState({
                          isOpen: true,
                          imageSrc: activeCard?.backRaw || activeCard?.back,
                          targetSide: 'back',
                          preset: 'card',
                          title: 'Full PDF / Document Crop • Back Side'
                        });
                      }}
                      onDragOver={(e) => handleContainerDragOver(e, 'back')}
                      onDragEnter={(e) => handleContainerDragOver(e, 'back')}
                      onDragLeave={(e) => handleContainerDragLeave(e, 'back')}
                      onDrop={(e) => handleContainerDrop(e, 'back')}
                      className={`relative aspect-[85.6/54] rounded-2xl border-2 transition-all overflow-hidden cursor-pointer group bg-slate-50 flex items-center justify-center select-none shadow-2xs p-0 m-0 ${
                        dragOverSide === 'back'
                          ? 'border-[#1677ff] bg-blue-50/50 ring-2 ring-blue-500/30 shadow-md'
                          : activeSide === 'back'
                          ? 'border-[#1677ff] ring-2 ring-blue-500/20 shadow-sm'
                          : 'border-dashed border-slate-300 hover:border-blue-300'
                      }`}
                    >
                      {/* Top-Left Circular Crop Button (Crops the currently cropped card) */}
                      {activeCard?.back && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPerspectiveModalState({
                              isOpen: true,
                              imageSrc: activeCard?.back || activeCard?.backRaw,
                              targetSide: 'back',
                              preset: 'card',
                              title: 'Crop Card • Back Side (Double-click card for Full PDF)'
                            });
                          }}
                          className="absolute top-2.5 left-2.5 z-20 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-slate-700 hover:text-blue-600 shadow-md border border-slate-200/80 flex items-center justify-center cursor-pointer transition-all"
                          title="Crop this Card (Double-click card to open full PDF)"
                        >
                          <Crop className="w-4 h-4" />
                        </button>
                      )}

                      {/* Top-Right Circular Upload / Replace Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          replaceBackRef.current?.click();
                        }}
                        className={`absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-slate-700 hover:text-blue-600 shadow-md border border-slate-200/80 flex items-center justify-center cursor-pointer transition-all ${
                          !activeCard?.back ? 'opacity-100' : 'opacity-90 hover:opacity-100'
                        }`}
                        title="Upload or Replace File (Image / PDF)"
                      >
                        <Upload className="w-4 h-4" />
                      </button>

                      {/* Deskew Loader */}
                      {isDeskewing === 'back' && (
                        <div className="absolute inset-0 bg-white/95 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 z-30 rounded-2xl">
                          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                          <span className="text-[10px] font-bold text-blue-700 animate-pulse text-center px-2">
                            Auto-Detecting Corners & Straightening...
                          </span>
                        </div>
                      )}

                      {/* Image or Empty State */}
                      {activeCard?.back ? (
                        <>
                          <img
                            src={activeCard.back}
                            alt="Back"
                            className="w-full h-full object-fill block pointer-events-none rounded-none select-none"
                            style={{
                              filter: !isPhotoSelected ? buildCardFilterString(adjustments) : 'none'
                            }}
                          />
                          {isPhotoSelected && photoBoxSide === 'back' && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                photoBoxActionRef.current = {
                                  side: 'back',
                                  mode: 'move',
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  origBox: { ...photoBox }
                                };
                              }}
                              style={{
                                left: `${photoBox.x}%`,
                                top: `${photoBox.y}%`,
                                width: `${photoBox.width}%`,
                                height: `${photoBox.height}%`
                              }}
                              className="absolute border-2 border-dashed border-blue-500 shadow-[0_0_0_1px_rgba(255,255,255,0.8)] cursor-move z-20"
                              title="Drag to position over Photo • Adjustments apply ONLY inside this box"
                            >
                              <div className="w-full h-full overflow-hidden relative pointer-events-none">
                                <img
                                  src={activeCard.back}
                                  alt=""
                                  style={{
                                    position: 'absolute',
                                    width: `${(100 / Math.max(1, photoBox.width)) * 100}%`,
                                    height: `${(100 / Math.max(1, photoBox.height)) * 100}%`,
                                    maxWidth: 'none',
                                    left: `${(-photoBox.x / Math.max(1, photoBox.width)) * 100}%`,
                                    top: `${(-photoBox.y / Math.max(1, photoBox.height)) * 100}%`,
                                    filter: buildCardFilterString(adjustments)
                                  }}
                                  className="object-fill"
                                />
                              </div>
                              {['nw', 'ne', 'sw', 'se'].map((h) => (
                                <div
                                  key={h}
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    photoBoxActionRef.current = {
                                      side: 'back',
                                      mode: h,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      origBox: { ...photoBox }
                                    };
                                  }}
                                  className={`absolute w-2.5 h-2.5 rounded-full bg-white border-2 border-blue-600 shadow-xs z-30 ${
                                    h === 'nw' ? '-top-1 -left-1 cursor-nwse-resize' :
                                    h === 'ne' ? '-top-1 -right-1 cursor-nesw-resize' :
                                    h === 'sw' ? '-bottom-1 -left-1 cursor-nesw-resize' :
                                    '-bottom-1 -right-1 cursor-nwse-resize'
                                  }`}
                                />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            replaceBackRef.current?.click();
                          }}
                          className="flex flex-col items-center justify-center text-slate-400 p-4 text-center cursor-pointer hover:text-blue-500 transition-colors select-none"
                        >
                          <Upload className="w-8 h-8 mb-2 text-slate-400" />
                          <span className="text-xs font-bold text-slate-600">Back Side (Empty)</span>
                          <span className="text-[10px] text-slate-400">Click to Upload PDF / Image</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Dimensions Controls */}
                <div className="grid grid-cols-5 gap-2 pt-2 border-t border-slate-200 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] mb-1">Width</label>
                    <input type="text" readOnly value="85" className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 font-bold text-slate-800" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] mb-1">Height</label>
                    <input type="text" readOnly value="54" className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 font-bold text-slate-800" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] mb-1">Unit</label>
                    <input type="text" readOnly value="mm" className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 font-bold text-slate-800" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] mb-1">DPI</label>
                    <input type="text" readOnly value="300" className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 font-bold text-slate-800" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] mb-1">Format</label>
                    <input type="text" readOnly value="PNG" className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 font-bold text-slate-800" />
                  </div>
                </div>
              </div>

              {/* Action Buttons: Add Front + Back to A4 Sheet & Clear Frames */}
              <div className="flex items-center gap-2 mt-4">
                <button
                  type="button"
                  onClick={handleAddFrontBackToPrint}
                  className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-[0.99]"
                  title="Split & place Front Side and Back Side into next empty A4 slots"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Front + Back to A4 Sheet ({printQueue.length}/{totalSlots})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCardsList([]);
                    setActiveCardIndex(0);
                    showNotification('Card frames cleared for next upload.');
                  }}
                  className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer"
                  title="Clear Front & Back frames to upload next card"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* ================= DOCS MODE UI ================= */}
        {activeMode === 'docs' && (
          <>
            {/* Horizontal Document Thumbnail Reel */}
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-2xs shrink-0 flex flex-col justify-between h-[170px]">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-800">{docName}</span>
                  <span className="text-[11px] text-slate-500 font-semibold">({docPages.length} Pages)</span>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => docFileInputRef.current?.click()} className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                    <FileUp className="w-3 h-3 text-blue-600" /> + Add Files
                  </button>
                  <button type="button" onClick={handleRemoveSelectedCards} className="p-1 hover:bg-rose-50 text-rose-600 rounded cursor-pointer" title="Remove">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setDocPages(docPages.map(p => ({ ...p, selected: true })))} className="px-1.5 py-0.5 hover:bg-slate-100 text-slate-600 rounded text-[11px] font-bold cursor-pointer">Select All</button>
                  <button type="button" onClick={() => setDocPages(docPages.map(p => ({ ...p, selected: false })))} className="px-1.5 py-0.5 hover:bg-slate-100 text-slate-600 rounded text-[11px] font-bold cursor-pointer">Clear</button>
                  <button type="button" onClick={() => handleSelectDocPage(Math.max(0, activePageIdx - 1))} className="p-0.5 hover:bg-slate-100 rounded text-slate-600 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => handleSelectDocPage(Math.min(docPages.length - 1, activePageIdx + 1))} className="p-0.5 hover:bg-slate-100 rounded text-slate-600 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
                </div>
              </div>
              <input type="file" ref={docFileInputRef} multiple accept="image/*,.pdf" onChange={handleFileUpload} className="hidden" />

              {/* Page Thumbnails Reel */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 h-[114px]">
                {docPages.length === 0 ? (
                  <div
                    onClick={() => docFileInputRef.current?.click()}
                    className="w-full h-full border-2 border-dashed border-blue-300 bg-blue-50/40 rounded-xl flex flex-col items-center justify-center text-blue-700 cursor-pointer hover:bg-blue-50 transition-colors"
                  >
                    <Plus className="w-5 h-5 mb-0.5" />
                    <span className="text-[11px] font-bold">Document Track is Empty. Upload PDFs or images!</span>
                  </div>
                ) : (
                  docPages.map((page, idx) => (
                    <div
                      key={page.id}
                      draggable={true}
                      onDragStart={(e) => {
                        const imgUrl = page.img || '';
                        e.dataTransfer.setData('application/json', JSON.stringify({
                          cardIndex: idx,
                          cardId: page.id,
                          imageUrl: imgUrl,
                          name: `Page ${page.pageNum}`
                        }));
                        e.dataTransfer.setData('text/plain', imgUrl);
                        e.dataTransfer.setData('text/uri-list', imgUrl);
                        e.dataTransfer.effectAllowed = 'copyMove';
                      }}
                      onClick={() => handleSelectDocPage(idx)}
                      className={`flex-shrink-0 w-16 p-[1px] rounded-lg border cursor-grab active:cursor-grabbing transition-all select-none ${
                        activePageIdx === idx
                          ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-500'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                      title={`Page ${page.pageNum} (${page.orientation === 'landscape' ? 'Landscape' : 'Portrait'}, ${page.rotateAngle || 0}°) • Click to select`}
                    >
                      <div className="flex items-center justify-between mb-0.5 px-1">
                        <input
                          type="checkbox"
                          checked={page.selected}
                          onChange={(e) => {
                            e.stopPropagation();
                            const updated = [...docPages];
                            updated[idx].selected = e.target.checked;
                            setDocPages(updated);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-3 h-3 text-blue-600 rounded cursor-pointer"
                        />
                        <div className="flex items-center gap-0.5">
                          <span className={`text-[7px] font-bold px-0.5 rounded uppercase ${
                            page.orientation === 'landscape' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {page.orientation === 'landscape' ? 'L' : 'P'}
                          </span>
                          <span className="text-[8.5px] font-bold text-slate-500">P.{page.pageNum}</span>
                        </div>
                      </div>
                      <div className="h-[62px] aspect-[1/1.3] bg-slate-100 rounded overflow-hidden border border-slate-200 mb-0.5 flex items-center justify-center p-[1px] mx-auto pointer-events-none">
                        <img
                          src={page.img}
                          alt={`Page ${page.pageNum}`}
                          className="w-full h-full object-contain pointer-events-none transition-transform duration-150"
                          style={{
                            transform: `rotate(${page.rotateAngle || 0}deg)`
                          }}
                        />
                      </div>
                      <p className="text-[9px] font-bold text-slate-800 truncate text-center pointer-events-none">Page {page.pageNum}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Document Editor Canvas & Export Settings */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex-1 flex flex-col justify-between">
              <div>
                {/* Canvas Toolbar */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-3 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* Zoom Minus (Decreases document size on A4 sheet) */}
                    <button
                      type="button"
                      onClick={handleZoomOutActiveDoc}
                      className="p-1.5 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                      title="Zoom Out (Make Document Smaller on A4 Sheet)"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    {/* Scale % */}
                    <span className="font-mono font-bold text-slate-700 min-w-10 text-center">
                      {Math.round((docPages[activePageIdx]?.scaleFactor || 1.0) * 100)}%
                    </span>
                    {/* Zoom Plus (Increases document size on A4 sheet) */}
                    <button
                      type="button"
                      onClick={handleZoomInActiveDoc}
                      className="p-1.5 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                      title="Zoom In (Make Document Larger on A4 Sheet)"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>

                    {/* Fit Page to Sheet */}
                    <button
                      type="button"
                      onClick={handleResetFitActiveDoc}
                      className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-all ${
                        docPages[activePageIdx]?.scaleFactor === 1.0
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                      title="Fit document actual size inside A4 sheet"
                    >
                      Fit Page
                    </button>

                    {/* A4 Sheet Orientation: Portrait ↔ Landscape Toggle */}
                    <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                      <button
                        type="button"
                        onClick={() => handleToggleDocOrientation('portrait')}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          currentDocOrientation === 'portrait'
                            ? 'bg-white text-blue-600 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Set A4 Sheet to Portrait Orientation"
                      >
                        <FileText className="w-3 h-3" />
                        <span>Portrait</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleDocOrientation('landscape')}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          currentDocOrientation === 'landscape'
                            ? 'bg-white text-blue-600 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Set A4 Sheet to Landscape Orientation"
                      >
                        <FileText className="w-3 h-3 rotate-90" />
                        <span>Landscape</span>
                      </button>
                    </div>

                    {/* OpenCV Automatic Perspective Correction & Document Edge Detection */}
                    <button
                      type="button"
                      onClick={handleAutoCropDocument}
                      disabled={isAutoCropping || !docPages[activePageIdx]?.img}
                      className="px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-all bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
                      title="OpenCV Automatic Document Edge Detection, Perspective Straightening & Paper Contrast Enhancement"
                    >
                      {isAutoCropping ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                          <span>Cropping...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                          <span>✨ Auto Crop</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {/* Manual Crop */}
                    <button
                      type="button"
                      onClick={() => {
                        const curPage = docPages[activePageIdx];
                        if (!curPage?.img) {
                          showNotification('No document page loaded to crop!');
                          return;
                        }
                        setPerspectiveModalState({
                          isOpen: true,
                          imageSrc: curPage.imgRaw || curPage.img,
                          targetSide: 'doc',
                          preset: 'auto',
                          title: `Manual Crop • Document Page ${curPage.pageNum || (activePageIdx + 1)}`
                        });
                      }}
                      className="p-1.5 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                      title="Perspective Crop & Straighten (4 Free Corner Handles)"
                    >
                      <Crop className="w-4 h-4" />
                    </button>

                    {/* Rotate 90° Clockwise */}
                    <button
                      type="button"
                      onClick={handleRotateActiveDoc}
                      className="p-1.5 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                      title="Rotate 90° Clockwise"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1 text-slate-600 font-bold">
                    <button type="button" onClick={() => handleSelectDocPage(Math.max(0, activePageIdx - 1))} className="p-1 hover:bg-slate-100 rounded cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
                    <span>Page {activePageIdx + 1} / {docPages.length || 1}</span>
                    <button type="button" onClick={() => handleSelectDocPage(Math.min(docPages.length - 1, activePageIdx + 1))} className="p-1 hover:bg-slate-100 rounded cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
                  </div>
                </div>

                {/* Main Workbench Viewport with Virtual A4 Paper Sheet */}
                <div
                  onDoubleClick={() => {
                    const curPage = docPages[activePageIdx];
                    if (!curPage?.img) return;
                    setPerspectiveModalState({
                      isOpen: true,
                      imageSrc: curPage.imgRaw || curPage.img,
                      targetSide: 'doc',
                      preset: 'auto',
                      title: `Manual Crop • Document Page ${curPage.pageNum || (activePageIdx + 1)}`
                    });
                  }}
                  className="h-[490px] bg-slate-200/70 border border-slate-300 rounded-xl overflow-hidden flex items-center justify-center relative shadow-inner mb-4 p-4 select-none group"
                  title={docPages[activePageIdx]?.img ? "Virtual A4 Sheet • Double-click for 4-point Crop • Hover for Quick Sheet Controls" : ""}
                >
                  {/* Floating Top-Right Hover Overlay Menu (Appears on hover) */}
                  {docPages[activePageIdx]?.img && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-3 right-3 bg-slate-900/90 text-white backdrop-blur-sm border border-slate-700/80 rounded-lg shadow-xl px-2 py-1 flex items-center gap-1.5 z-30 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-auto"
                    >
                      {/* 🔄 Rotate 90deg */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRotateActiveDoc();
                        }}
                        className="p-1 hover:bg-slate-800 active:bg-slate-700 text-slate-200 hover:text-white rounded transition-colors cursor-pointer"
                        title="Rotate 90° Clockwise"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>

                      <span className="w-px h-3.5 bg-slate-700" />

                      {/* 📄 Portrait / Landscape Toggle */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleDocOrientation();
                        }}
                        className="px-1.5 py-0.5 hover:bg-slate-800 active:bg-slate-700 text-slate-200 hover:text-white rounded transition-colors cursor-pointer flex items-center gap-1 text-[10px] font-bold"
                        title={`Toggle Sheet to ${currentDocOrientation === 'portrait' ? 'Landscape' : 'Portrait'}`}
                      >
                        <FileText className={`w-3.5 h-3.5 ${currentDocOrientation === 'landscape' ? 'rotate-90 text-blue-400' : ''}`} />
                        <span className="capitalize">{currentDocOrientation === 'portrait' ? 'Land' : 'Port'}</span>
                      </button>

                      <span className="w-px h-3.5 bg-slate-700" />

                      {/* ➖ Zoom Out / Make Document Smaller on Sheet */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleZoomOutActiveDoc();
                        }}
                        className="p-1 hover:bg-slate-800 active:bg-slate-700 text-slate-200 hover:text-white rounded transition-colors cursor-pointer"
                        title="Make Document Smaller on A4 Sheet"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>

                      {/* Zoom % Indicator */}
                      <span className="text-[10px] font-mono font-bold text-slate-300 px-1 select-none">
                        {Math.round((docPages[activePageIdx]?.scaleFactor || 1.0) * 100)}%
                      </span>

                      {/* ➕ Zoom In / Make Document Larger on Sheet */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleZoomInActiveDoc();
                        }}
                        className="p-1 hover:bg-slate-800 active:bg-slate-700 text-slate-200 hover:text-white rounded transition-colors cursor-pointer"
                        title="Make Document Larger on A4 Sheet"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>

                      <span className="w-px h-3.5 bg-slate-700" />

                      {/* 🎯 Fit Document to Sheet */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleResetFitActiveDoc();
                        }}
                        className="px-1.5 py-0.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-[10px] font-bold transition-colors cursor-pointer"
                        title="Fit Document to A4 Sheet"
                      >
                        Fit
                      </button>
                    </div>
                  )}

                  {docPages[activePageIdx]?.img ? (
                    /* The Virtual A4 Paper Sheet */
                    <div
                      id="a4-active-workbench-sheet"
                      className={`bg-white shadow-2xl border border-slate-300/90 rounded-[2px] relative flex items-center justify-center transition-all duration-200 select-none overflow-hidden ${
                        currentDocOrientation === 'landscape'
                          ? 'w-full max-w-[590px] aspect-[297/210]'
                          : 'h-full max-h-[458px] aspect-[210/297]'
                      }`}
                      style={{
                        boxShadow: '0 12px 32px -4px rgba(15, 23, 42, 0.22), 0 4px 12px -2px rgba(15, 23, 42, 0.12)',
                        padding: '10px'
                      }}
                    >
                      {/* Paper Corner Watermark / Tag */}
                      <div className="absolute top-1.5 left-2 text-[8px] font-mono font-bold text-slate-400 select-none pointer-events-none uppercase tracking-wider z-10 flex items-center gap-1">
                        <span>A4 SHEET</span>
                        <span>•</span>
                        <span className="text-blue-600">{currentDocOrientation.toUpperCase()}</span>
                      </div>

                      {/* Document Image Rendered On This A4 Sheet */}
                      <div className="w-full h-full flex items-center justify-center relative overflow-hidden">
                        <img
                          src={docPages[activePageIdx].img}
                          alt="Active Document Page"
                          className="pointer-events-none select-none transition-transform duration-100 ease-out"
                          style={{
                            maxWidth: '100%',
                            maxHeight: '100%',
                            width: 'auto',
                            height: 'auto',
                            objectFit: 'contain',
                            transform: `rotate(${docPages[activePageIdx]?.rotateAngle || 0}deg) scale(${docPages[activePageIdx]?.scaleFactor || 1.0})`,
                            transformOrigin: 'center',
                            filter: `brightness(${adjustments?.brightness ?? 100}%) contrast(${adjustments?.contrast ?? 100}%) saturate(${adjustments?.saturation ?? 100}%) ${adjustments?.beautify ? 'contrast(1.12) brightness(1.08) saturate(1.15)' : ''} ${adjustments?.autoCorrect ? 'contrast(1.18) brightness(1.05)' : ''}`
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="text-slate-400 text-xs font-semibold flex flex-col items-center gap-1.5">
                      <FileUp className="w-6 h-6 text-slate-300" />
                      <span>No Document Loaded</span>
                    </div>
                  )}
                </div>

                {/* Export Settings (Pages to Image) */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">Export Settings (Pages to Image)</h4>
                  <div className="grid grid-cols-4 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pages</label>
                      <select className="w-full bg-white border border-slate-300 rounded px-2 py-1 font-bold text-slate-800">
                        <option>Current Page</option>
                        <option>Selected Pages</option>
                        <option>All Pages</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Format</label>
                      <select value={docFormat} onChange={(e) => setDocFormat(e.target.value)} className="w-full bg-white border border-slate-300 rounded px-2 py-1 font-bold text-slate-800">
                        <option value="JPG">JPG</option>
                        <option value="PNG">PNG</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">DPI</label>
                      <select value={docDpi} onChange={(e) => setDocDpi(e.target.value)} className="w-full bg-white border border-slate-300 rounded px-2 py-1 font-bold text-slate-800">
                        <option value="150">150</option>
                        <option value="200">200</option>
                        <option value="300">300</option>
                        <option value="600">600</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Target Size</label>
                      <div className="flex items-center gap-1">
                        <input type="text" value={docTargetSize} onChange={(e) => setDocTargetSize(e.target.value)} className="w-12 bg-white border border-slate-300 rounded px-1.5 py-1 text-center font-bold text-slate-800" />
                        <span className="text-[10px] font-bold text-slate-500">KB</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5 text-xs text-slate-600">
                      <span className="font-semibold">Save to:</span>
                      <code className="bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px] text-slate-800 font-mono">C:\Users\Documents</code>
                      <button type="button" className="p-1 hover:bg-slate-200 rounded text-slate-600 cursor-pointer"><FolderOpen className="w-3.5 h-3.5" /></button>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadCurrentPage}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Page
                    </button>
                  </div>
                </div>
              </div>

              {/* Export Pages Actions & Add to Print Preview */}
              <div className="grid grid-cols-2 gap-2 mt-4">
                <button
                  type="button"
                  onClick={handleDocAddToPrintPreview}
                  disabled={!docPages[activePageIdx]?.img}
                  className="py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99] transition-all"
                  title="Add active document directly onto A4 Document Preview sheet"
                >
                  <Plus className="w-4 h-4" />
                  <span>➕ Add to Print Preview</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportSelectedDocsAsPdf}
                  disabled={docPages.length === 0 || isCompilingPdf}
                  className="py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99] transition-all"
                  title="Compile selected documents or all pages strictly into a single multi-page PDF"
                >
                  {isCompilingPdf ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Compiling PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Selected Docs As PDF</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}

      </div>

      {/* RIGHT PRINT PANEL (Cols 6 to 9) */}
      <div className="col-span-4 flex flex-col gap-3 overflow-y-auto">
        
        {/* Print Preview Header & Canvas (Zoom zooms A4 sheet, Reset blank sheet) */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs shrink-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div className="flex items-center gap-2">
              <Printer className="w-4 h-4 text-slate-700" />
              <span className="text-xs font-bold text-slate-800">
                Print Preview ({activeMode === 'docs' ? docsPrintQueue.length : `${printQueue.length}/${totalSlots}`} queued)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {activeMode === 'cards' && (
                <>
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-0.5" title="Adjust Card Rounded Corners">
                    <span className="text-[10px] font-bold text-slate-600">Radius:</span>
                    <input
                      type="range"
                      min="0"
                      max="24"
                      value={cornerRadius}
                      onChange={(e) => setCornerRadius(Number(e.target.value))}
                      className="w-12 accent-blue-600 h-1 bg-slate-200 rounded cursor-pointer"
                    />
                    <span className="font-mono text-[10px] font-bold text-blue-600 w-6">{cornerRadius}px</span>
                  </div>
                  <div className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={handleUndoPrint}
                      disabled={historyMeta.index <= 0}
                      className="p-1 rounded hover:bg-white text-slate-700 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      title="Undo (Ctrl+Z)"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleRedoPrint}
                      disabled={historyMeta.index >= historyMeta.length - 1}
                      className="p-1 rounded hover:bg-white text-slate-700 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      title="Redo (Ctrl+Y)"
                    >
                      <Redo2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setCardZoom(100);
                  if (activeMode === 'docs') {
                    setDocsPrintQueue([]);
                    showNotification('PVC Card print preview sheet reset (100% zoom & blank sheet).');
                  } else {
                    const lockedOnly = printQueue.filter((item) => item.isLocked);
                    commitPrintQueue(lockedOnly);
                    setSelectedPrintIds([]);
                    showNotification(
                      lockedOnly.length > 0
                        ? `Cleared unlocked cards (${lockedOnly.length} locked card preserved).`
                        : 'Print preview sheet reset (100% zoom & blanked).'
                    );
                  }
                }}
                className="px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded font-bold text-[11px] border border-rose-200 cursor-pointer flex items-center gap-1"
                title="Reset / Blank A4 Sheet & Reset Zoom to 100%"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
              <span className="text-slate-500 font-semibold ml-0.5">Zoom:</span>
              <button type="button" onClick={() => setCardZoom(z => Math.max(50, z - 10))} className="w-5 h-5 bg-slate-100 rounded font-bold cursor-pointer">-</button>
              <span className="font-mono font-bold text-slate-700">{cardZoom}%</span>
              <button type="button" onClick={() => setCardZoom(z => Math.min(200, z + 10))} className="w-5 h-5 bg-slate-100 rounded font-bold cursor-pointer">+</button>
            </div>
          </div>

          {activeMode === 'docs' ? (() => {
            const itemsPerSheet =
              pageLayoutCount === '1' ? 1 :
              pageLayoutCount === '2' ? 2 :
              pageLayoutCount === '4' ? 4 :
              pageLayoutCount === '6' ? 6 :
              (customRows * customCols) || 4;

            const sheetChunks = [];
            if (docsPrintQueue.length === 0) {
              sheetChunks.push([]);
            } else {
              for (let i = 0; i < docsPrintQueue.length; i += itemsPerSheet) {
                sheetChunks.push(docsPrintQueue.slice(i, i + itemsPerSheet));
              }
            }

            const sheetWidth = Math.round((currentDocOrientation === 'landscape' ? 510 : 390) * (cardZoom / 100));

            return (
              /* DEDICATED DOCS MODE VERTICAL SCROLLBAR CONTAINER FOR MULTI-PAGE A4 SHEETS */
              <div
                className="h-[540px] w-full bg-slate-200/80 border border-slate-300 rounded-xl p-4 flex flex-col items-center gap-6 relative overflow-y-auto overflow-x-hidden shadow-inner docs-vertical-scrollbar select-none"
                onClick={() => setSelectedDocPreviewIdx(null)}
              >
                {docsPrintQueue.length === 0 ? (
                  <div
                    className="bg-white shadow-md border border-slate-200 rounded relative overflow-hidden flex flex-col items-center justify-center p-6 text-center shrink-0"
                    style={{
                      width: `${sheetWidth}px`,
                      aspectRatio: currentDocOrientation === 'landscape' ? '297 / 210' : '210 / 297',
                      transition: 'width 0.15s ease'
                    }}
                  >
                    <div className="w-full h-full border border-dashed border-slate-200 rounded flex flex-col items-center justify-center text-slate-300 text-xs font-semibold select-none p-4 text-center">
                      <FileText className="w-10 h-10 text-slate-200 mb-2" />
                      <p className="text-slate-600 font-bold text-xs mb-1">Plain A4 Document Sheet</p>
                      <p className="text-[11px] text-slate-400">Click &ldquo;➕ Add to Print Preview&rdquo; to place active document on this sheet</p>
                    </div>
                  </div>
                ) : (
                  sheetChunks.map((chunk, sheetIdx) => (
                    <div key={`sheet-${sheetIdx}`} className="flex flex-col items-center shrink-0 w-full">
                      {/* Sheet Header Badge */}
                      <div
                        className="text-[11px] font-bold text-slate-600 flex items-center justify-between mb-1.5"
                        style={{ width: `${sheetWidth}px` }}
                      >
                        <span className="flex items-center gap-1.5 bg-white/90 px-2 py-0.5 rounded shadow-2xs border border-slate-200">
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          Sheet {sheetIdx + 1} of {sheetChunks.length}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono bg-white/90 px-1.5 py-0.5 rounded border border-slate-200">
                          A4 • {currentDocOrientation.toUpperCase()} ({chunk.length} {chunk.length === 1 ? 'doc' : 'docs'})
                        </span>
                      </div>

                      {/* White A4 Sheet */}
                      <div
                        id={sheetIdx === 0 ? "a4-docs-sheet" : undefined}
                        className="bg-white shadow-md hover:shadow-lg transition-all border border-slate-300 rounded relative overflow-hidden cursor-default"
                        style={{
                          width: `${sheetWidth}px`,
                          aspectRatio: currentDocOrientation === 'landscape' ? '297 / 210' : '210 / 297',
                          padding: '12px'
                        }}
                        onClick={(e) => {
                          if (e.target === e.currentTarget) {
                            setSelectedDocPreviewIdx(null);
                          }
                        }}
                      >
                        <div
                          className="w-full h-full"
                          style={{
                            display: 'grid',
                            gridTemplateColumns:
                              pageLayoutCount === '1' ? '1fr' :
                              pageLayoutCount === '2' ? (currentDocOrientation === 'landscape' ? '1fr 1fr' : '1fr') :
                              pageLayoutCount === '4' ? '1fr 1fr' :
                              pageLayoutCount === '6' ? (currentDocOrientation === 'landscape' ? '1fr 1fr 1fr' : '1fr 1fr') : '1fr',
                            gridTemplateRows:
                              pageLayoutCount === '1' ? '1fr' :
                              pageLayoutCount === '2' ? (currentDocOrientation === 'landscape' ? '1fr' : '1fr 1fr') :
                              pageLayoutCount === '4' ? '1fr 1fr' :
                              pageLayoutCount === '6' ? (currentDocOrientation === 'landscape' ? '1fr 1fr' : '1fr 1fr 1fr') : '1fr',
                            gap: pageLayoutCount === '1' ? '0px' : pageLayoutCount === '2' ? '8px' : '6px'
                          }}
                        >
                          {chunk.map((item, itemIdxInChunk) => {
                            const globalIdx = sheetIdx * itemsPerSheet + itemIdxInChunk;
                            return (
                              <div
                                key={item.id || globalIdx}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDocPreviewIdx(selectedDocPreviewIdx === globalIdx ? null : globalIdx);
                                }}
                                className={`w-full h-full flex items-center justify-center overflow-visible rounded relative p-1 transition-all cursor-pointer select-none ${
                                  selectedDocPreviewIdx === globalIdx
                                    ? 'ring-2 ring-blue-600 bg-blue-50/20 shadow-md'
                                    : 'border border-slate-200 hover:border-blue-300 bg-slate-50/60'
                                }`}
                                title="Click to select • Access Rotate, Move Up, Move Down & Delete tools"
                              >
                                {/* Auto Page Numbering Badge */}
                                <div className="absolute top-1.5 left-1.5 bg-slate-900/80 backdrop-blur-xs text-white text-[9.5px] font-bold px-1.5 py-0.5 rounded shadow-sm z-10 pointer-events-none">
                                  {globalIdx + 1}/{docsPrintQueue.length}
                                </div>

                                {/* Floating Action Menu (Positioned cleanly at bottom of document without header/border overlap) */}
                                {selectedDocPreviewIdx === globalIdx && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 text-slate-700 backdrop-blur-md border border-slate-200/90 shadow-xl rounded-full px-2.5 py-1 flex items-center gap-1.5 z-30 select-none animate-in fade-in slide-in-from-bottom-2 duration-150 whitespace-nowrap max-w-[96%]"
                                  >
                                    {/* 1. Rotate 90° Clockwise */}
                                    <button
                                      type="button"
                                      onClick={(e) => handleRotatePreviewPage(globalIdx, e)}
                                      className="p-1 hover:bg-blue-50 text-blue-600 hover:text-blue-700 rounded-full cursor-pointer transition-colors"
                                      title="Rotate 90° Clockwise"
                                    >
                                      <RotateCw className="w-3.5 h-3.5" />
                                    </button>

                                    {/* 2. Move Up (Shift earlier in sequence) */}
                                    <button
                                      type="button"
                                      disabled={globalIdx === 0}
                                      onClick={(e) => handleMoveUpPreviewPage(globalIdx, e)}
                                      className="p-1 hover:bg-slate-100 text-slate-700 disabled:text-slate-300 rounded-full cursor-pointer disabled:cursor-not-allowed transition-colors"
                                      title="Move earlier in print sequence"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>

                                    {/* 3. Move Down (Shift later in sequence) */}
                                    <button
                                      type="button"
                                      disabled={globalIdx === docsPrintQueue.length - 1}
                                      onClick={(e) => handleMoveDownPreviewPage(globalIdx, e)}
                                      className="p-1 hover:bg-slate-100 text-slate-700 disabled:text-slate-300 rounded-full cursor-pointer disabled:cursor-not-allowed transition-colors"
                                      title="Move later in print sequence"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>

                                    <span className="w-px h-3.5 bg-slate-200" />

                                    {/* 4. Combined Scale ([-] XY [+]) */}
                                    <div
                                      className="flex items-center bg-indigo-50/80 border border-indigo-200 rounded-md px-1 py-0.5 text-[10px] gap-0.5"
                                      title={`Overall Scale: ${Math.round((item.scaleFactor || 1.0) * 100)}%`}
                                    >
                                      <button
                                        type="button"
                                        onClick={(e) => handleScalePreviewPage(globalIdx, -0.05, e)}
                                        className="w-3.5 h-3.5 hover:bg-indigo-100 text-indigo-700 font-bold rounded flex items-center justify-center cursor-pointer transition-colors leading-none"
                                        title="Scale Down"
                                      >
                                        -
                                      </button>
                                      <span className="px-0.5 font-bold text-indigo-800 font-mono select-none text-[9.5px]">XY</span>
                                      <button
                                        type="button"
                                        onClick={(e) => handleScalePreviewPage(globalIdx, 0.05, e)}
                                        className="w-3.5 h-3.5 hover:bg-indigo-100 text-indigo-700 font-bold rounded flex items-center justify-center cursor-pointer transition-colors leading-none"
                                        title="Scale Up"
                                      >
                                        +
                                      </button>
                                    </div>

                                    <span className="w-px h-3.5 bg-slate-200" />

                                    {/* 5. Horizontal Margins ([-] X [+]) */}
                                    <div
                                      className="flex items-center bg-emerald-50/80 border border-emerald-200 rounded-md px-1 py-0.5 text-[10px] gap-0.5"
                                      title={`Left/Right Margin (X): ${item.marginX || 0}px`}
                                    >
                                      <button
                                        type="button"
                                        onClick={(e) => handleMarginXPreviewPage(globalIdx, -2, e)}
                                        className="w-3.5 h-3.5 hover:bg-emerald-100 text-emerald-700 font-bold rounded flex items-center justify-center cursor-pointer transition-colors leading-none"
                                        title="Decrease X Margin"
                                      >
                                        -
                                      </button>
                                      <span className="px-0.5 font-bold text-emerald-800 font-mono select-none text-[9.5px]">X</span>
                                      <button
                                        type="button"
                                        onClick={(e) => handleMarginXPreviewPage(globalIdx, 2, e)}
                                        className="w-3.5 h-3.5 hover:bg-emerald-100 text-emerald-700 font-bold rounded flex items-center justify-center cursor-pointer transition-colors leading-none"
                                        title="Increase X Margin"
                                      >
                                        +
                                      </button>
                                    </div>

                                    <span className="w-px h-3.5 bg-slate-200" />

                                    {/* 6. Vertical Margins ([-] Y [+]) */}
                                    <div
                                      className="flex items-center bg-amber-50/80 border border-amber-200 rounded-md px-1 py-0.5 text-[10px] gap-0.5"
                                      title={`Top/Bottom Margin (Y): ${item.marginY || 0}px`}
                                    >
                                      <button
                                        type="button"
                                        onClick={(e) => handleMarginYPreviewPage(globalIdx, -2, e)}
                                        className="w-3.5 h-3.5 hover:bg-amber-100 text-amber-700 font-bold rounded flex items-center justify-center cursor-pointer transition-colors leading-none"
                                        title="Decrease Y Margin"
                                      >
                                        -
                                      </button>
                                      <span className="px-0.5 font-bold text-amber-800 font-mono select-none text-[9.5px]">Y</span>
                                      <button
                                        type="button"
                                        onClick={(e) => handleMarginYPreviewPage(globalIdx, 2, e)}
                                        className="w-3.5 h-3.5 hover:bg-amber-100 text-amber-700 font-bold rounded flex items-center justify-center cursor-pointer transition-colors leading-none"
                                        title="Increase Y Margin"
                                      >
                                        +
                                      </button>
                                    </div>

                                    <span className="w-px h-3.5 bg-slate-200" />

                                    {/* 7. Delete from Print Preview */}
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeletePreviewPage(globalIdx, e)}
                                      className="p-1 hover:bg-rose-50 text-rose-600 hover:text-rose-700 rounded-full transition-colors cursor-pointer"
                                      title="Remove page from print preview"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}

                                {/* Document Image (preserves original aspect ratio completely with individual rotation, zoom & X/Y margins) */}
                                <div
                                  className="w-full h-full flex items-center justify-center overflow-hidden transition-all duration-150"
                                  style={{
                                    paddingLeft: `${item.marginX || 0}px`,
                                    paddingRight: `${item.marginX || 0}px`,
                                    paddingTop: `${item.marginY || 0}px`,
                                    paddingBottom: `${item.marginY || 0}px`
                                  }}
                                >
                                  <img
                                    src={item.img}
                                    alt={item.name || `Page ${globalIdx + 1}`}
                                    className="max-w-full max-h-full object-contain pointer-events-none rounded-[2px]"
                                    style={{
                                      transform: `rotate(${item.rotateAngle || 0}deg) scale(${item.scaleFactor || 1.0})`,
                                      transformOrigin: 'center',
                                      transition: 'transform 0.15s ease'
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })() : (
            /* PHOTO ALBUM INTERACTIVE SHEET PREVIEW */
            <div
              className="aspect-[1/1.4] bg-slate-100 border border-slate-300 rounded-lg p-3 flex flex-col items-center justify-center relative overflow-hidden shadow-inner select-none"
              onClick={() => setSelectedPrintIds([])}
            >
              <div className="absolute top-2 right-2 text-[9px] font-bold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200 z-10 pointer-events-none">
                {`A4 - PHOTO ALBUM (${gridMode === 'custom' ? `${totalSlots} Custom ${cardWmm}×${cardHmm}mm` : gridMode === 'default' ? '5×2 Default (10)' : `${totalSlots} Grid`})`}
              </div>
              {selectedPrintIds.length > 0 && (
                <div className="absolute top-2 left-2 text-[9px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 z-10 pointer-events-none">
                  {selectedPrintIds.length} selected • Drag to move • Ctrl+Click multi
                </div>
              )}
              <div
                ref={a4SheetRef}
                id="a4-special-sheet"
                className="bg-white shadow-md border border-slate-200 rounded relative"
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                  width: '100%',
                  height: '100%',
                  paddingLeft: `${marginX}px`,
                  paddingRight: `${marginX}px`,
                  paddingTop: `${marginY}px`,
                  paddingBottom: `${marginY}px`,
                  gap: `${cardGap}px`,
                  transform: `scale(${cardZoom / 100})`,
                  transformOrigin: 'center',
                  transition: 'transform 0.15s ease'
                }}
              >
                {Array.from({ length: totalSlots }).map((_, slotIdx) => {
                  const item = printQueue.find((p, idx) => (typeof p.slotIndex === 'number' ? p.slotIndex : idx) === slotIdx);
                  const isHoveredTarget = hoverSlotIndex === slotIdx;
                  const isSelected = item ? selectedPrintIds.includes(item.id) : false;
                  const offsetX = item?.offsetX || 0;
                  const offsetY = item?.offsetY || 0;
                  const rotation = item?.rotation || 0;
                  const isLocked = !!item?.isLocked;

                  return (
                    <div
                      key={`slot-${slotIdx}`}
                      ref={(el) => { slotRefs.current[slotIdx] = el; }}
                      className={`w-full h-full flex items-center justify-center relative rounded transition-colors ${
                        isHoveredTarget ? 'bg-blue-50/90 ring-2 ring-blue-500/70' : ''
                      }`}
                      style={{ zIndex: isSelected ? 30 : 10 }}
                    >
                      {/* Fixed Underlying Grid Slot Frame (Always stays visible as fixed grid) */}
                      <div
                        className={`w-full max-h-full border border-dashed flex items-center justify-center text-[9px] font-semibold p-[1px] pointer-events-none ${
                          isHoveredTarget
                            ? 'border-blue-500 bg-blue-50/50 text-blue-600'
                            : 'border-slate-300 bg-slate-50/70 text-slate-400'
                        }`}
                        style={{
                          aspectRatio: `${cardWmm} / ${cardHmm}`,
                          borderRadius: `${cornerRadius}px`,
                          transform: `scale(${cardScale / 100})`,
                          transformOrigin: 'center'
                        }}
                      >
                        {!item && `Slot ${slotIdx + 1}`}
                      </div>

                      {/* Placed Card (snaps cleanly into fixed grid slots, zero top/side cropping) */}
                      {item && (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            if (e.ctrlKey || e.metaKey) {
                              setSelectedPrintIds((prev) =>
                                prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]
                              );
                            } else {
                              setSelectedPrintIds([item.id]);
                            }
                          }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            const activeIds = (e.ctrlKey || e.metaKey)
                              ? (selectedPrintIds.includes(item.id) ? selectedPrintIds : [...selectedPrintIds, item.id])
                              : (selectedPrintIds.includes(item.id) ? selectedPrintIds : [item.id]);
                            setSelectedPrintIds(activeIds);

                            if (isLocked) return;

                            const origOffsets = {};
                            printQueue.forEach((p) => {
                              if (activeIds.includes(p.id) && !p.isLocked) {
                                origOffsets[p.id] = { x: p.offsetX || 0, y: p.offsetY || 0 };
                              }
                            });
                            pointerActionRef.current = {
                              mode: 'drag',
                              primaryCardId: item.id,
                              origSlotIndex: slotIdx,
                              startX: e.clientX,
                              startY: e.clientY,
                              origOffsets
                            };
                          }}
                          className={`absolute w-full max-h-full bg-white shadow-xs transition-shadow ${
                            isLocked
                              ? 'cursor-default ring-2 ring-amber-500/80'
                              : isSelected
                              ? 'cursor-grab active:cursor-grabbing ring-2 ring-blue-600 shadow-lg'
                              : 'cursor-grab active:cursor-grabbing border border-slate-300 hover:ring-1 hover:ring-blue-400'
                          }`}
                          style={{
                            aspectRatio: `${cardWmm} / ${cardHmm}`,
                            borderRadius: `${cornerRadius}px`,
                            transform: `translate(${offsetX}px, ${offsetY}px) rotate(${rotation}deg) scale(${cardScale / 100})`,
                            transformOrigin: 'center'
                          }}
                          title={isLocked ? 'Locked Card (Click to select & unlock)' : 'Drag to move to any slot • Click for Rotate / Lock / Delete'}
                        >
                          <img
                            src={item.front || item.img}
                            alt={item.name}
                            className="w-full h-full object-fill pointer-events-none block"
                            style={{ borderRadius: `${cornerRadius}px` }}
                          />

                          {/* Persistent Lock Indicator if Locked & not selected */}
                          {isLocked && !isSelected && (
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPrintIds([item.id]);
                              }}
                              className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-500 text-white shadow flex items-center justify-center z-30"
                              title="Locked"
                            >
                              <Lock className="w-2.5 h-2.5" />
                            </div>
                          )}

                          {/* Selected Controls: 360° Drag Handle + Compact Action Pill (Rotate, Lock/Unlock, Delete) */}
                          {isSelected && (
                            <>
                              {/* 360° Rotation Stem + Handle (only when unlocked) */}
                              {!isLocked && (
                                <div
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    const cardRect = e.currentTarget.parentElement.getBoundingClientRect();
                                    pointerActionRef.current = {
                                      mode: 'rotate',
                                      cardId: item.id,
                                      centerX: cardRect.left + cardRect.width / 2,
                                      centerY: cardRect.top + cardRect.height / 2
                                    };
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                  title={`Drag to rotate 360° (Current: ${rotation}°)`}
                                  className="absolute -top-6 left-1/2 -translate-x-1/2 flex flex-col items-center cursor-grab active:cursor-grabbing z-40"
                                >
                                  <div className="w-4 h-4 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow border border-white flex items-center justify-center">
                                    <RotateCw className="w-2.5 h-2.5" />
                                  </div>
                                  <div className="w-[1.5px] h-1.5 bg-blue-600"></div>
                                </div>
                              )}

                              {/* Compact Top-Right Action Pill: Rotate (+90°), Lock/Unlock, Delete (×) */}
                              <div
                                onPointerDown={(e) => e.stopPropagation()}
                                className="absolute -top-2.5 -right-2 flex items-center gap-0.5 bg-white/95 border border-slate-200 rounded-full px-1 py-0.5 shadow-md z-40"
                              >
                                {!isLocked && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRotatePrintCard90(item.id);
                                    }}
                                    title="Rotate 90°"
                                    className="w-4 h-4 rounded-full bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <RotateCw className="w-2.5 h-2.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleLockPrintCard(item.id);
                                  }}
                                  title={isLocked ? 'Unlock Card' : 'Lock Card (Prevent delete & move)'}
                                  className={`w-4 h-4 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                                    isLocked
                                      ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                      : 'bg-amber-50 hover:bg-amber-500 text-amber-600 hover:text-white'
                                  }`}
                                >
                                  {isLocked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                </button>
                                {!isLocked && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeletePrintCard(item.id);
                                    }}
                                    title="Remove card from slot"
                                    className="w-4 h-4 rounded-full bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>

                              {/* Angle Badge (shown when rotated) */}
                              {rotation !== 0 && (
                                <span
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!isLocked) {
                                      commitPrintQueue((prev) =>
                                        prev.map((p) => (p.id === item.id ? { ...p, rotation: 0 } : p))
                                      );
                                    }
                                  }}
                                  title={isLocked ? `${rotation}°` : 'Click to reset rotation to 0°'}
                                  className="absolute -bottom-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-800 text-white text-[8px] font-mono font-bold shadow cursor-pointer z-40 whitespace-nowrap"
                                >
                                  {rotation}°
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ================= PHOTO ALBUM RIGHT/BOTTOM CONTROLS ================= */}
        {activeMode === 'cards' && (
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-3">
            {/* Grid Layout Selector (2, 4, 6, 8, Custom — Default 5x2 = 10) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-800">Grid Layout</label>
                {gridMode !== 'default' && (
                  <button
                    type="button"
                    onClick={() => setGridMode('default')}
                    className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Default (5×2)
                  </button>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { id: '2', label: '2', icon: Layers },
                  { id: '4', label: '4', icon: LayoutGrid },
                  { id: '6', label: '6', icon: LayoutGrid },
                  { id: '8', label: '8', icon: LayoutGrid },
                  { id: 'custom', label: 'Custom', icon: Settings }
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setGridMode(item.id)}
                    className={`p-2 rounded-lg border text-center flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                      gridMode === item.id
                        ? 'border-blue-600 bg-blue-50 text-blue-700 font-bold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                    <span className="text-[10px] font-bold">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Card Width, Height & Cards Per Page */}
            {gridMode === 'custom' && (
              <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Width (mm)</label>
                  <input
                    type="number"
                    min="20"
                    max="200"
                    step="0.5"
                    value={customCardWidth}
                    onChange={(e) => setCustomCardWidth(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Height (mm)</label>
                  <input
                    type="number"
                    min="20"
                    max="280"
                    step="0.5"
                    value={customCardHeight}
                    onChange={(e) => setCustomCardHeight(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Cards / Page</label>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={customCardsPerPage}
                    onChange={(e) => setCustomCardsPerPage(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            {/* Scale Slider */}
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-slate-800 mb-1.5">
                <span>Scale (All Cards)</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setCardScale(s => Math.max(50, s - 5))} className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-700 cursor-pointer">-</button>
                  <span className="font-mono">{cardScale}%</span>
                  <button type="button" onClick={() => setCardScale(s => Math.min(150, s + 5))} className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-700 cursor-pointer">+</button>
                  <button type="button" onClick={() => setCardScale(100)} className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-[11px] cursor-pointer">Reset</button>
                </div>
              </div>
              <input
                type="range"
                min="50"
                max="150"
                value={cardScale}
                onChange={(e) => setCardScale(parseInt(e.target.value, 10))}
                className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded cursor-pointer"
              />
            </div>

            {/* Export Buttons: JPG, PNG, PDF, Word */}
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => handleExportSheet('JPG')}
                className="py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="Export sheet as high-res JPG"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JPG</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportSheet('PNG')}
                className="py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="Export sheet as high-res PNG"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportSheet('PDF')}
                className="py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="Export sheet as printable A4 PDF"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportSheet('DOCX')}
                className="py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-1 transition-all"
                title="Export sheet as Microsoft Word Document"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Word</span>
              </button>
            </div>

            {/* Dynamic Margin Controls */}
            <div className="border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-800">Dynamic Margin Controls</span>
                <div className="flex gap-1">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">All (Sheet)</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">Card #1</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">X-Axis Margin: {marginX}px</label>
                  <input type="range" min="0" max="50" value={marginX} onChange={(e) => setMarginX(Number(e.target.value))} className="w-full accent-blue-600 h-1 bg-slate-200 rounded cursor-pointer" />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">Y-Axis Margin: {marginY}px</label>
                  <input type="range" min="0" max="50" value={marginY} onChange={(e) => setMarginY(Number(e.target.value))} className="w-full accent-blue-600 h-1 bg-slate-200 rounded cursor-pointer" />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">B-Gap: {cardGap}px</label>
                  <input type="range" min="0" max="20" value={cardGap} onChange={(e) => setCardGap(Number(e.target.value))} className="w-full accent-blue-600 h-1 bg-slate-200 rounded cursor-pointer" />
                </div>
              </div>
            </div>

            {/* Direct Print Button */}
            <button
              type="button"
              onClick={handleDirectPrintAction}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <Printer className="w-4 h-4" />
              <span>Direct Print (A4)</span>
            </button>
          </div>
        )}

        {/* ================= DOCS MODE RIGHT CONTROLS ================= */}
        {activeMode === 'docs' && (
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-3 text-xs">
            {/* Printer Settings */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Printer Settings</span>
                <button type="button" onClick={() => showNotification('Opened printer properties dialog')} className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer">
                  <Settings className="w-3 h-3" /> Properties
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Printer:</label>
                <select className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 font-bold text-slate-800">
                  <option>{activePrinter}</option>
                  <option>Microsoft Print to PDF</option>
                  <option>HP LaserJet 1020</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span className="font-semibold text-slate-700">Printer Type:</span>
                  <span className="font-bold text-slate-900">Inkjet</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input type="radio" name="printMode" checked={printMode === 'single'} onChange={() => setPrintMode('single')} className="text-blue-600" />
                    <span>Single Side</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input type="radio" name="printMode" checked={printMode === 'duplex'} onChange={() => setPrintMode('duplex')} className="text-blue-600" />
                    <span>Duplex (Both Sides)</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Paper Size:</label>
                  <select className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 font-bold text-slate-800">
                    <option>A4 (210 x 297 mm)</option>
                    <option>Letter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Orientation:</label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggleDocOrientation('portrait')}
                      className={`p-1.5 border rounded font-bold text-center cursor-pointer transition-all ${
                        currentDocOrientation === 'portrait'
                          ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-2xs'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      Portrait
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleDocOrientation('landscape')}
                      className={`p-1.5 border rounded font-bold text-center cursor-pointer transition-all ${
                        currentDocOrientation === 'landscape'
                          ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-2xs'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      Landscape
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Copies:</label>
                <div className="flex items-center w-28 border border-slate-300 rounded bg-slate-50 overflow-hidden">
                  <input type="number" min="1" value={printerCopies} onChange={(e) => setPrinterCopies(Math.max(1, parseInt(e.target.value, 10) || 1))} className="w-16 px-2 py-1 font-bold text-center bg-transparent focus:outline-none" />
                  <div className="flex flex-col border-l border-slate-300 w-12">
                    <button type="button" onClick={() => setPrinterCopies(c => c + 1)} className="hover:bg-slate-200 text-[10px] py-0.5 border-b border-slate-300 cursor-pointer">▲</button>
                    <button type="button" onClick={() => setPrinterCopies(c => Math.max(1, c - 1))} className="hover:bg-slate-200 text-[10px] py-0.5 cursor-pointer">▼</button>
                  </div>
                </div>
              </div>
            </div>

            {/* Page Layout (Multiple Pages on A4) */}
            <div className="border-t border-slate-200 pt-3">
              <span className="font-bold text-slate-800 block mb-2">Page Layout (Multiple Pages on A4)</span>
              <div className="grid grid-cols-5 gap-1.5">
                {['1 Page', '2 Pages', '4 Pages', '6 Pages', 'Custom'].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPageLayoutCount(item.split(' ')[0])}
                    className={`py-1.5 px-1 rounded border text-center font-bold text-[11px] cursor-pointer ${
                      pageLayoutCount === item.split(' ')[0]
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Direct Print Button */}
            <button
              type="button"
              onClick={handleDirectPrintAction}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <Printer className="w-4 h-4" />
              <span>Direct Print (A4)</span>
            </button>
          </div>
        )}

      </div>

    </div>
  );
}
