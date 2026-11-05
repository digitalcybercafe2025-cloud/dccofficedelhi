import React, { useState, useEffect } from 'react';
import {
  Printer,
  Minus,
  Plus,
  Lock,
  ChevronDown,
  X
} from 'lucide-react';

export default function PrintHubWindow() {
  const [printData, setPrintData] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState('');
  const [copies, setCopies] = useState(1);
  const [paperSize, setPaperSize] = useState('A4 (Standard)');
  const [paperType, setPaperType] = useState('Premium Glossy');
  const [quality, setQuality] = useState('High Quality');
  const [colorMode, setColorMode] = useState('color'); // 'color' or 'grayscale'
  const [lockedMargins, setLockedMargins] = useState(true);
  const [directScale, setDirectScale] = useState(100);
  const [twoSided, setTwoSided] = useState('Off');
  const [zoom, setZoom] = useState(() => {
    try {
      const saved = localStorage.getItem('printHubZoom');
      return saved ? Number(saved) : 100;
    } catch (e) {
      return 100;
    }
  });

  const handleZoomChange = (newZoom) => {
    const clamped = Math.max(50, Math.min(200, newZoom));
    setZoom(clamped);
    try {
      localStorage.setItem('printHubZoom', String(clamped));
    } catch (e) {}
  };

  const applyPrintDataDefaults = (data) => {
    if (!data) return;
    setPrintData(data);
    if (data.type === 'doc' || data.type === 'pdf') {
      setPaperType('Plain Paper');
      setQuality('Standard');
    } else if (data.type === 'photo' || data.type === 'idcard') {
      setPaperType('Premium Glossy');
      setQuality('High Quality');
    }
  };

  // Load print data & system printers on mount
  useEffect(() => {
    // 1. Initial IPC data fetch
    if (window.ipcRenderer?.invoke) {
      window.ipcRenderer.invoke('get-print-data').then((data) => {
        applyPrintDataDefaults(data);
      }).catch((err) => console.warn('get-print-data error:', err));

      window.ipcRenderer.invoke('get-system-printers').then((list) => {
        if (list && list.length > 0) {
          setPrinters(list);
          const defaultP = list.find((p) => p.isDefault) || list[0];
          setSelectedPrinter(defaultP.name || defaultP.displayName || 'EPSOND9CD10 (L3560 Series)');
        } else {
          // Fallback matching reference layout
          setSelectedPrinter('EPSOND9CD10 (L3560 Series)');
        }
      }).catch(() => {
        setSelectedPrinter('EPSOND9CD10 (L3560 Series)');
      });
    } else {
      setSelectedPrinter('EPSOND9CD10 (L3560 Series)');
    }

    // 2. Event listener for dynamic data updates
    const handleInitData = (data) => {
      applyPrintDataDefaults(data);
    };

    if (window.ipcRenderer?.on) {
      window.ipcRenderer.on('init-print-data', handleInitData);
    }

    return () => {
      if (window.ipcRenderer?.removeListener) {
        window.ipcRenderer.removeListener('init-print-data', handleInitData);
      }
    };
  }, []);

  // Update window title bar based on printer
  useEffect(() => {
    document.title = `Print Hub - ${selectedPrinter || 'EPSON L3560'}`;
  }, [selectedPrinter]);

  // Handle direct print - opens native vendor preferences dialog & executes print
  const handleDirectPrint = () => {
    if (window.ipcRenderer?.send) {
      window.ipcRenderer.send('execute-direct-print', {
        printerName: selectedPrinter,
        copies,
        paperSize,
        paperType,
        quality,
        colorMode,
        directScale,
        promptPreferences: true,
        useNativeDialog: true,
        snapshot: snapshot || printData?.snapshot
      });
    }
  };

  // Handle opening native OS/vendor printer preferences ONLY (Strictly NO print execution)
  const handleOpenPreferences = async () => {
    try {
      if (window.ipcRenderer?.invoke) {
        await window.ipcRenderer.invoke('open-printer-preferences', {
          printerName: selectedPrinter
        });
      } else {
        await fetch('http://127.0.0.1:5005/api/printer-preferences', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ printer_name: selectedPrinter })
        });
      }
    } catch (err) {
      console.warn('Printer preferences notice:', err);
    }
  };

  // Close sub-window
  const handleCancel = () => {
    if (window.ipcRenderer?.send) {
      window.ipcRenderer.send('close-print-window');
    } else {
      window.close();
    }
  };

  // Extract ID card pairs or fallback samples
  const idCardQueue = printData?.idCardQueue || [];
  const photoQueue = printData?.printQueue || [];
  const snapshot = printData?.snapshot || null;
  const isIDCardMode = printData?.type === 'idcard' || idCardQueue.length > 0 || !printData;

  return (
    <div className="flex h-screen w-screen bg-[#f1f5f9] text-slate-800 font-sans select-none overflow-hidden">
      <style>{`
        @media print {
          @page {
            margin: 0;
            size: auto;
          }
          body {
            margin: 0;
            padding: 0 !important;
            background: #ffffff !important;
          }
          .no-print {
            display: none !important;
          }
          #print-hub-a4-sheet {
            position: absolute !important;
            top: 0 !important;
            left: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            transform: none !important;
          }
          #print-hub-a4-sheet img {
            width: 100% !important;
            height: 100% !important;
            object-fit: contain !important;
          }
        }
      `}</style>
      {/* LEFT PANEL: COMPACT PRINT CONTROLS & HARDWARE SETTINGS (Zero Scrollbar) */}
      <div 
        className="w-[390px] shrink-0 bg-[#f8fafc] border-r border-slate-200 flex flex-col justify-between p-3.5 no-print select-none h-full overflow-hidden"
      >
        <div className="space-y-2.5">
          {/* Printer Selection Row */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700">Printer</label>
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                <span>Ready</span>
              </div>
            </div>
            <div className="relative">
              <select
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 appearance-none pr-8 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
              >
                {printers.length > 0 ? (
                  printers.map((p, idx) => (
                    <option key={idx} value={p.name}>
                      {p.displayName || p.name}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="EPSOND9CD10 (L3560 Series)">EPSOND9CD10 (L3560 Series)</option>
                    <option value="EPSON L3250 Series">EPSON L3250 Series</option>
                    <option value="Canon G3010 series">Canon G3010 series</option>
                    <option value="Microsoft Print to PDF">Microsoft Print to PDF</option>
                  </>
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Row 1: Copies (Left) & Paper Size (Right) */}
          <div className="grid grid-cols-2 gap-2.5">
            {/* Copies */}
            <div>
              <label className="block text-[11.5px] font-bold text-slate-700 mb-1">Copies</label>
              <div className="flex items-center h-[30px] border border-slate-300 rounded-lg bg-white overflow-hidden shadow-2xs">
                <input
                  type="number"
                  min="1"
                  max="99"
                  value={copies}
                  onChange={(e) => setCopies(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full px-2 py-0.5 text-xs font-bold text-slate-800 text-center focus:outline-none"
                />
                <div className="flex flex-col border-l border-slate-200">
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.min(99, c + 1))}
                    className="px-1.5 py-0 hover:bg-slate-100 text-[9px] text-slate-600 border-b border-slate-200 cursor-pointer leading-none h-[15px] flex items-center justify-center"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.max(1, c - 1))}
                    className="px-1.5 py-0 hover:bg-slate-100 text-[9px] text-slate-600 cursor-pointer leading-none h-[15px] flex items-center justify-center"
                  >
                    ▼
                  </button>
                </div>
              </div>
            </div>

            {/* Paper Size */}
            <div>
              <label className="block text-[11.5px] font-bold text-slate-700 mb-1">Paper Size</label>
              <div className="relative">
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="w-full h-[30px] bg-white border border-slate-300 rounded-lg px-2 text-xs font-semibold text-slate-800 appearance-none pr-7 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                >
                  <option value="A4 (Standard)">A4 (Standard)</option>
                  <option value="Letter">Letter</option>
                  <option value="4x6 (Photo)">4x6 (Photo)</option>
                  <option value="Legal">Legal</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Row 2: Paper Type (Left) & Quality (Right) */}
          <div className="grid grid-cols-2 gap-2.5">
            {/* Paper Type */}
            <div>
              <label className="block text-[11.5px] font-bold text-slate-700 mb-1">Paper Type</label>
              <div className="relative">
                <select
                  value={paperType}
                  onChange={(e) => setPaperType(e.target.value)}
                  className="w-full h-[30px] bg-white border border-slate-300 rounded-lg px-2 text-xs font-semibold text-slate-800 appearance-none pr-7 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                >
                  <option value="Premium Glossy">Premium Glossy</option>
                  <option value="Plain Paper">Plain Paper</option>
                  <option value="Photo Paper Glossy">Photo Paper Glossy</option>
                  <option value="Matte">Matte</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Quality */}
            <div>
              <label className="block text-[11.5px] font-bold text-slate-700 mb-1">Quality</label>
              <div className="relative">
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                  className="w-full h-[30px] bg-white border border-slate-300 rounded-lg px-2 text-xs font-semibold text-slate-800 appearance-none pr-7 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                >
                  <option value="High Quality">High Quality</option>
                  <option value="Standard">Standard</option>
                  <option value="Draft">Draft</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Row 3: Color Mode (Left) & 2-Sided Printing (Right) */}
          <div className="grid grid-cols-2 gap-2.5 items-center">
            {/* Color Mode */}
            <div>
              <label className="block text-[11.5px] font-bold text-slate-700 mb-1">Color Mode</label>
              <div className="flex items-center gap-3 h-[30px] px-2 bg-white border border-slate-300 rounded-lg shadow-2xs text-xs font-medium text-slate-700">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="colorMode"
                    value="color"
                    checked={colorMode === 'color'}
                    onChange={() => setColorMode('color')}
                    className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Color</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="colorMode"
                    value="grayscale"
                    checked={colorMode === 'grayscale'}
                    onChange={() => setColorMode('grayscale')}
                    className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500"
                  />
                  <span>B&W</span>
                </label>
              </div>
            </div>

            {/* 2-Sided Printing */}
            <div>
              <label className="block text-[11.5px] font-bold text-slate-700 mb-1">2-Sided</label>
              <div className="relative">
                <select
                  value={twoSided}
                  onChange={(e) => setTwoSided(e.target.value)}
                  className="w-full h-[30px] bg-white border border-slate-300 rounded-lg px-2 text-xs font-semibold text-slate-800 appearance-none pr-7 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                >
                  <option value="Off">Off</option>
                  <option value="Long-Edge">Long Edge</option>
                  <option value="Short-Edge">Short Edge</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Row 4: Margins (10px Borders) */}
          <div>
            <div className="flex items-center justify-between bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 shadow-2xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={lockedMargins}
                  onChange={(e) => setLockedMargins(e.target.checked)}
                  className="w-3.5 h-3.5 text-blue-600 rounded focus:ring-blue-500"
                />
                <span className="text-xs font-bold text-slate-700">Default 10px Margins</span>
              </label>
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <Lock className="w-3 h-3 text-slate-400" />
                <span>Locked for safety</span>
              </div>
            </div>
          </div>

          {/* Row 5: Direct Scale */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11.5px] font-bold text-slate-700">Direct Scale</label>
              <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.2 rounded">
                {directScale}%
              </span>
            </div>
            <input
              type="range"
              min="50"
              max="150"
              value={directScale}
              onChange={(e) => setDirectScale(parseInt(e.target.value, 10))}
              className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
            />
          </div>
        </div>

        {/* BOTTOM ACTION BUTTONS */}
        <div className="pt-2.5 border-t border-slate-200 space-y-2 mt-2">
          {/* Primary Blue Direct Print Button */}
          <button
            type="button"
            onClick={handleDirectPrint}
            className="w-full py-2.5 bg-[#0066cc] hover:bg-[#0052a3] text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-[0.99]"
            title="Open printer preferences and send print job"
          >
            <Printer className="w-4 h-4" />
            <span>Direct Print (Preferences & Spool)</span>
          </button>

          {/* Secondary Action Row: Cancel & Preferences... */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="w-full py-1.5 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer text-center"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleOpenPreferences}
              className="w-full py-1.5 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer text-center"
              title="Open native printer driver preferences dialog to configure Glossy Paper & driver settings"
            >
              Preferences...
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: A4 PAGE LIVE PREVIEW (A4 PORTRAIT) */}
      <div className="flex-1 flex flex-col h-full bg-[#cbd5e1]/40 overflow-hidden relative">
        {/* Top Header Bar */}
        <div className="h-11 px-5 flex items-center justify-between border-b border-slate-200/80 bg-white/70 backdrop-blur-xs shrink-0 no-print">
          <h2 className="text-sm font-bold text-slate-800">
            A4 Page Live Preview (A4 Portrait)
          </h2>
          <span className="bg-slate-600 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow-2xs">
            1 of 1 pages
          </span>
        </div>

        {/* Live A4 Sheet Canvas Viewport */}
        <div className="flex-1 overflow-auto p-4 flex justify-center items-start">
          {/* A4 Sheet Container with WYSIWYG 10px Margins */}
          <div
            id="print-hub-a4-sheet"
            className="print-only-sheet bg-white shadow-xl relative transition-transform origin-top border border-slate-300/80"
            style={{
              width: '595px', // Standard 72 DPI A4 Portrait width in px (210mm)
              minHeight: '842px', // Standard 72 DPI A4 Portrait height in px (297mm)
              padding: lockedMargins ? '10px' : '0px',
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'top center'
            }}
          >
            {/* 10px Margin Guidelines Overlay (Ignored in print) */}
            <div className="no-print absolute inset-[10px] pointer-events-none border border-red-300/60 z-10">
              <div className="absolute -top-3 left-1 text-[8px] font-mono text-red-400">10px margin</div>
            </div>

            {/* Print Content Area */}
            <div
              className="w-full h-full relative"
              style={{
                transform: directScale !== 100 ? `scale(${directScale / 100})` : 'none',
                transformOrigin: 'top left'
              }}
            >
              {snapshot ? (
                <div className="w-full h-full flex items-center justify-center">
                  <img
                    src={snapshot}
                    alt="WYSIWYG Print Layout"
                    className="w-full h-auto object-contain block m-0 p-0 shadow-xs"
                    style={{ maxWidth: '100%', maxHeight: '100%', display: 'block' }}
                  />
                </div>
              ) : isIDCardMode ? (
                <div className="space-y-4">
                  {idCardQueue.length > 0 ? (
                    idCardQueue.map((item, idx) => (
                      <div key={item.id || idx} className="space-y-1">
                        {/* Pair Row: Front Side + Back Side */}
                        <div className="flex items-center gap-1 justify-center">
                          {/* Front Side */}
                          <div className="flex-1 max-w-[275px] aspect-[85.6/54] bg-white border border-slate-200 rounded-sm overflow-hidden relative shadow-2xs">
                            {item.front ? (
                              <img
                                src={item.front}
                                alt="Front Side"
                                className="w-full h-full object-fill block"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-300 text-xs">
                                Front Side
                              </div>
                            )}
                          </div>

                          {/* Scissor cut guide line */}
                          <div className="w-[1px] h-32 border-r border-dashed border-slate-400 mx-0.5 relative flex items-center justify-center">
                            <span className="text-[9px] text-slate-400 transform -rotate-90">✂</span>
                          </div>

                          {/* Back Side */}
                          <div className="flex-1 max-w-[275px] aspect-[85.6/54] bg-white border border-slate-200 rounded-sm overflow-hidden relative shadow-2xs">
                            {item.back ? (
                              <img
                                src={item.back}
                                alt="Back Side"
                                className="w-full h-full object-fill block"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-300 text-xs">
                                Back Side
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Labels underneath: Front Side / Back Side */}
                        <div className="flex items-center justify-around text-xs font-bold text-slate-800 pt-0.5">
                          <span className="w-1/2 text-center">Front Side</span>
                          <span className="w-1/2 text-center">Back Side</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    // Default mockup view matching reference screenshot when queue is fresh
                    <div className="space-y-1">
                      <div className="flex items-center gap-1 justify-center">
                        <div className="flex-1 max-w-[275px] aspect-[85.6/54] bg-slate-50 border border-slate-300 rounded-sm overflow-hidden relative flex items-center justify-center">
                          <span className="text-xs font-bold text-slate-400">Front Side Card Preview</span>
                        </div>
                        <div className="w-[1px] h-32 border-r border-dashed border-slate-400 mx-0.5 relative flex items-center justify-center">
                          <span className="text-[9px] text-slate-400 transform -rotate-90">✂</span>
                        </div>
                        <div className="flex-1 max-w-[275px] aspect-[85.6/54] bg-slate-50 border border-slate-300 rounded-sm overflow-hidden relative flex items-center justify-center">
                          <span className="text-xs font-bold text-slate-400">Back Side Card Preview</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-around text-xs font-bold text-slate-800 pt-0.5">
                        <span className="w-1/2 text-center">Front Side</span>
                        <span className="w-1/2 text-center">Back Side</span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Photo Studio Mode fallback */
                photoQueue.length > 0 && (
                  <div className="grid grid-cols-6 gap-2">
                    {photoQueue.map((item, idx) => (
                      <div key={idx} className="aspect-[3.5/4.5] bg-white overflow-hidden" style={{ border: '1px solid #808080' }}>
                        <img src={item.image} alt="Photo" className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        </div>

        {/* BOTTOM FLOATING ZOOM CONTROLS */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-lg shadow-md px-2 py-1 flex items-center gap-3 no-print">
          <button
            type="button"
            onClick={() => handleZoomChange(zoom - 10)}
            className="w-5 h-5 flex items-center justify-center text-slate-600 hover:text-blue-600 hover:bg-slate-100 rounded cursor-pointer"
            title="Zoom Out"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-bold text-slate-700 min-w-10 text-center font-mono">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomChange(zoom + 10)}
            className="w-5 h-5 flex items-center justify-center text-slate-600 hover:text-blue-600 hover:bg-slate-100 rounded cursor-pointer"
            title="Zoom In"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
