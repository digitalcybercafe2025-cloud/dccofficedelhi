import React, { useState, useEffect } from 'react';
import { Printer, Trash2, CheckCircle2, X, Lock, Unlock } from 'lucide-react';
import { usePrintLock } from '../context/PrintLockContext';

export default function PrintPreview({
  queueItems,
  selectedSize,
  onDeleteRow,
  onRestoreRow,
  marginX = 16,
  marginY = 24
}) {
  const [selectedRow, setSelectedRow] = useState(null);
  const [selectedLockedId, setSelectedLockedId] = useState(null);

  const { lockedPrintRows, lockRow, unlockRow, clearLockedRows } = usePrintLock();

  // Flatten queue items into individual photos for rendering on the A4 sheet
  const flatPhotos = [];
  queueItems.forEach((item) => {
    for (let i = 0; i < item.count; i++) {
      flatPhotos.push({
        id: item.id,
        code: item.code,
        image: item.image,
        globalIndex: flatPhotos.length
      });
    }
  });

  // Organize flat photos into rows matching the adaptive size column count
  const COLS = selectedSize?.cols || 6;
  const numRows = Math.max(6, Math.ceil(flatPhotos.length / COLS));
  const rows = [];
  for (let r = 0; r < numRows; r++) {
    const startIdx = r * COLS;
    const endIdx = startIdx + COLS;
    const rowPhotos = flatPhotos.slice(startIdx, endIdx);
    if (rowPhotos.length > 0) {
      rows.push({
        rowIndex: r,
        startIdx,
        endIdx,
        photos: rowPhotos
      });
    }
  }

  // Keyboard shortcut: Delete or Backspace key to remove selected row
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (selectedRow !== null && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
          e.preventDefault();
          onDeleteRow(selectedRow);
          setSelectedRow(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedRow, onDeleteRow]);

  // Outside click listener to instantly deselect rows and hide Lock & Delete overlays
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        !e.target.closest('.selectable-row-container') &&
        !e.target.closest('#preview-header')
      ) {
        setSelectedRow(null);
        setSelectedLockedId(null);
      }
    };
    window.addEventListener('pointerdown', handleOutsideClick);
    return () => window.removeEventListener('pointerdown', handleOutsideClick);
  }, []);

  const handleDeleteSelectedRow = (e, rowIndex) => {
    e.stopPropagation();
    onDeleteRow(rowIndex);
    if (selectedRow === rowIndex) {
      setSelectedRow(null);
    }
  };

  const handleLockSelectedRow = (e, row) => {
    e.stopPropagation();
    lockRow({
      id: `photo_row_${row.rowIndex}_${Date.now()}`,
      module: 'PhotoStudio',
      type: 'photo_row',
      photos: row.photos.map((p) => ({ id: p.id, code: p.code, image: p.image })),
      cols: COLS,
      widthMm: selectedSize?.widthMm || 35,
      heightMm: selectedSize?.heightMm || 45,
      aspectRatio: `${selectedSize?.widthMm || 35} / ${selectedSize?.heightMm || 45}`
    });
    // Remove from active queue to guarantee zero duplication on sheet
    onDeleteRow(row.rowIndex);
    setSelectedRow(null);
  };

  const handleUnlockRow = (e, item) => {
    e.stopPropagation();
    unlockRow(item.id);
    if (item.type === 'photo_row' && item.photos?.length > 0 && onRestoreRow) {
      onRestoreRow(item.photos);
    }
    setSelectedLockedId(null);
  };

  return (
    <div
      id="right-panel"
      className="flex flex-col h-full bg-white rounded-xl border border-slate-200 shadow-sm p-4 select-none overflow-hidden"
    >
      {/* Top Bar */}
      <div id="preview-header" className="flex items-center justify-between mb-3 no-print">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-blue-50 flex items-center justify-center text-blue-600">
            <Printer className="w-3.5 h-3.5" />
          </div>
          <h2 className="text-sm font-bold text-slate-800 tracking-tight">
            Print Preview
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {selectedRow !== null && (
            <button
              onClick={(e) => handleDeleteSelectedRow(e, selectedRow)}
              className="flex items-center gap-1 px-2.5 py-1 bg-red-500 hover:bg-red-600 text-white rounded-lg text-xs font-bold shadow-xs transition-colors animate-pulse"
              title="Delete Selected Row (or press Delete key)"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete Row {selectedRow + 1}</span>
            </button>
          )}

          {/* Live View Badge */}
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-100 text-[11px] font-semibold text-indigo-600">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
            <span>Live View</span>
          </div>
        </div>
      </div>

      {/* Scrollable A4 Sheet Container */}
      <div
        id="print-preview-scroll-container"
        className="flex-1 overflow-y-auto bg-slate-100/70 rounded-xl p-3 border border-slate-200/80 flex flex-col items-center"
      >
        <div
          id="a4-print-sheet"
          className="relative bg-white shadow-xl rounded-sm border border-slate-300 w-full max-w-[420px] aspect-[210/297] min-h-[594px] flex flex-col transition-all cursor-default"
          style={{
            padding: `${marginY}px ${marginX}px`
          }}
          onClick={() => {
            setSelectedRow(null);
            setSelectedLockedId(null);
          }}
        >
          {/* Cross-Module Persistent Locked Rows (Rendered inline with exact margins, zero black shadow) */}
          {lockedPrintRows && lockedPrintRows.length > 0 && (
            <div className="flex flex-col gap-2 w-full mb-2">
              {lockedPrintRows.map((item, lIdx) => {
                const isLockedSelected = selectedLockedId === item.id;
                const isIdCard = item.type === 'idcard_row' || item.type === 'idcard_pair' || item.type === 'idcard';
                const isPhotoRow = item.type === 'photo_row';

                return (
                  <div
                    key={item.id || lIdx}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedLockedId(isLockedSelected ? null : item.id);
                      setSelectedRow(null);
                    }}
                    className={`selectable-row-container relative group bg-white shadow-2xs border-2 border-amber-400 rounded-lg p-1 transition-all cursor-pointer ${
                      isLockedSelected ? 'ring-2 ring-amber-500 ring-offset-1 bg-amber-50/20' : 'hover:border-amber-500'
                    }`}
                    title="Locked Row - Click to highlight or unlock"
                  >
                    {/* Row Lock Badge with Inline Unlock Button (Zero black shadow) */}
                    <div
                      data-html2canvas-ignore="true"
                      className="absolute -top-3 left-2 z-20 bg-amber-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1.5 no-print select-none"
                    >
                      <Lock className="w-2.5 h-2.5" />
                      <span>Locked {isPhotoRow ? `Row (${item.photos?.length || 6} Photos)` : 'ID Card'}</span>
                      <button
                        type="button"
                        onClick={(e) => handleUnlockRow(e, item)}
                        className="ml-1 px-1.5 py-0.2 bg-amber-800 hover:bg-red-600 rounded text-white text-[8px] font-bold flex items-center gap-0.5 cursor-pointer transition-colors"
                        title="Unlock this Row back into editable grid"
                      >
                        <Unlock className="w-2.5 h-2.5" />
                        <span>Unlock</span>
                      </button>
                    </div>

                    {/* Render Locked Photo Row as full row */}
                    {isPhotoRow ? (
                      <div
                        className="grid gap-1.5 w-full pt-0.5"
                        style={{
                          gridTemplateColumns: `repeat(${item.cols || item.photos?.length || 6}, minmax(0, 1fr))`
                        }}
                      >
                        {item.photos?.map((photo, pIdx) => (
                          <div
                            key={pIdx}
                            className="bg-slate-100 rounded-xs overflow-hidden shadow-2xs"
                            style={{
                              border: '1px solid #808080',
                              aspectRatio: item.aspectRatio || '35 / 45'
                            }}
                          >
                            <img
                              src={photo.image}
                              alt={photo.code || 'photo'}
                              className="w-full h-full object-cover pointer-events-none"
                            />
                          </div>
                        ))}
                      </div>
                    ) : isIdCard ? (
                      <div className="flex items-center w-full aspect-[171.2/54] pt-0.5">
                        <div className="flex-1 h-full overflow-hidden">
                          <img src={item.front || item.image} alt="Front" className="w-full h-full object-fill pointer-events-none" />
                        </div>
                        {item.back && (
                          <>
                            <div className="w-[1.5px] h-full bg-slate-900 opacity-70" />
                            <div className="flex-1 h-full overflow-hidden">
                              <img src={item.back} alt="Back" className="w-full h-full object-fill pointer-events-none" />
                            </div>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="p-2 text-xs font-semibold text-slate-700">Locked Block</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Active Photos Grid Rows (Strictly Row-Level Selection) */}
          {rows.length > 0 ? (
            <div className="flex flex-col gap-2 w-full">
              {rows.map((row) => {
                const isSelected = selectedRow === row.rowIndex;
                return (
                  <div
                    key={row.rowIndex}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedRow(isSelected ? null : row.rowIndex);
                      setSelectedLockedId(null);
                    }}
                    className={`selectable-row-container relative p-1 rounded-lg border-2 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-400/40 shadow-xs'
                        : 'border-transparent hover:border-blue-300/60 hover:bg-slate-50/60'
                    }`}
                  >
                    {/* Row selection tag and action banner with Lock 🔒 and Delete ❌ */}
                    {isSelected && (
                      <div
                        data-html2canvas-ignore="true"
                        className="absolute -top-3.5 left-2 bg-blue-600 text-white text-[9.5px] font-bold px-2 py-0.5 rounded-md shadow-md flex items-center gap-2 z-20 no-print"
                      >
                        <span>Row {row.rowIndex + 1} ({row.photos.length} Photos)</span>
                        <div className="flex items-center gap-1 border-l border-blue-400/80 pl-1.5">
                          {/* 🔒 Lock Entire Row Button */}
                          <button
                            type="button"
                            onClick={(e) => handleLockSelectedRow(e, row)}
                            className="p-0.5 hover:text-amber-300 transition-colors flex items-center gap-0.5"
                            title="Lock Entire Row to A4 Sheet (persists in ID Card Studio)"
                          >
                            <Lock className="w-2.5 h-2.5" />
                            <span className="text-[8.5px]">Lock</span>
                          </button>
                          {/* ❌ Delete Entire Row Button */}
                          <button
                            type="button"
                            onClick={(e) => handleDeleteSelectedRow(e, row.rowIndex)}
                            className="p-0.5 hover:text-red-300 transition-colors flex items-center gap-0.5 ml-1"
                            title="Delete this entire row"
                          >
                            <X className="w-2.5 h-2.5" />
                            <span className="text-[8.5px]">Delete</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Adaptive Columns Grid for this Row (Clicking any photo selects entire row) */}
                    <div
                      className="grid gap-1.5 w-full"
                      style={{
                        gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`
                      }}
                    >
                      {row.photos.map((photo, pIdx) => (
                        <div
                          key={`${row.rowIndex}-${pIdx}`}
                          className={`group relative bg-slate-100 rounded-xs overflow-hidden shadow-2xs transition-all ${
                            isSelected
                              ? 'ring-1 ring-blue-500'
                              : 'hover:ring-1 hover:ring-blue-300'
                          }`}
                          style={{
                            border: '1px solid #808080',
                            aspectRatio: `${selectedSize?.widthMm || 35} / ${selectedSize?.heightMm || 45}`
                          }}
                          title={`Row ${row.rowIndex + 1} Photo (${photo.code}) - Click to select row`}
                        >
                          <img
                            src={photo.image}
                            alt={photo.code}
                            className="w-full h-full object-cover pointer-events-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : lockedPrintRows && lockedPrintRows.length > 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-3 text-center no-print border border-dashed border-slate-200 rounded-lg">
              <p className="text-[11px] font-semibold text-slate-500">Workspace ready below locked rows</p>
              <p className="text-[10px] text-slate-400 mt-0.5">Click + Add to Print Preview to stack more photos here.</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-6 text-center no-print">
              <Printer className="w-10 h-10 mb-2 stroke-1 text-slate-300" />
              <p className="text-xs font-semibold text-slate-600">
                A4 Print Sheet is Empty
              </p>
              <p className="text-[11px] text-slate-400 mt-1 max-w-[220px]">
                Click <span className="text-blue-600 font-semibold">+ Add to Print Preview</span> to stack customer photos here.
              </p>
            </div>
          )}

          {/* A4 Watermark label at bottom right */}
          <span className="watermark-badge absolute bottom-2 right-2 text-[10px] font-bold text-slate-400 bg-slate-100/90 px-1.5 py-0.5 rounded border border-slate-200 no-print">
            A4
          </span>
        </div>
      </div>
    </div>
  );
}
