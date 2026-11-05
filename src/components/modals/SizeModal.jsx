import React, { useState } from 'react';
import { X, Check, SlidersHorizontal, Move } from 'lucide-react';
import { PASSPORT_PHOTO_SIZES, calculateColsForWidth } from '../../utils/photoSizes';
import { useDraggableDialog } from '../../utils/useDraggableDialog';

export default function SizeModal({ isOpen, onClose, selectedSize, onSelectSize }) {
  if (!isOpen) return null;

  const { position, dialogRef, handleMouseDown } = useDraggableDialog('modal_pos_size_selector');

  const [customW, setCustomW] = useState(() => selectedSize?.widthMm || 35);
  const [customH, setCustomH] = useState(() => selectedSize?.heightMm || 45);
  const isCustomActive = selectedSize?.id === 'custom';

  const handleSelectPreset = (p) => {
    if (p.id === 'custom') {
      const w = parseFloat(customW) || 35;
      const h = parseFloat(customH) || 45;
      const cols = calculateColsForWidth(w);
      onSelectSize({
        ...p,
        widthMm: w,
        heightMm: h,
        ratio: w / h,
        cols,
        presetCopies: [cols, cols * 2, cols * 3, cols * 4]
      });
    } else {
      onSelectSize(p);
      onClose();
    }
  };

  const handleApplyCustom = () => {
    const w = Math.max(10, Math.min(150, parseFloat(customW) || 35));
    const h = Math.max(10, Math.min(200, parseFloat(customH) || 45));
    const cols = calculateColsForWidth(w);
    onSelectSize({
      id: 'custom',
      name: `Custom (${(w / 10).toFixed(1)} x ${(h / 10).toFixed(1)} cm)`,
      widthMm: w,
      heightMm: h,
      ratio: w / h,
      cols,
      presetCopies: [cols, cols * 2, cols * 3, cols * 4],
      desc: `${(w / 10).toFixed(1)} x ${(h / 10).toFixed(1)} cm (ratio ${(w / h).toFixed(2)})`
    });
    onClose();
  };

  return (
    <div className={`fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-2xs p-4 ${position ? 'pointer-events-none' : 'flex items-center justify-center'}`}>
      <div
        ref={dialogRef}
        style={position ? { position: 'fixed', left: `${position.x}px`, top: `${position.y}px`, margin: 0 } : {}}
        className="pointer-events-auto bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in duration-150"
      >
        {/* Modal Header - Draggable with position memory */}
        <div
          onMouseDown={handleMouseDown}
          className="flex items-center justify-between px-5 py-4 border-b border-slate-100 cursor-grab active:cursor-grabbing select-none bg-slate-50/60"
          title="Drag header to move dialog"
        >
          <div className="flex items-center gap-2">
            <Move className="w-3.5 h-3.5 text-slate-400" />
            <div>
              <h3 className="text-base font-bold text-slate-800">Passport Photo Size</h3>
              <p className="text-xs text-slate-500">Choose official standard dimension & ratio</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Presets List */}
        <div className="p-5 space-y-2.5 max-h-[60vh] overflow-y-auto">
          {PASSPORT_PHOTO_SIZES.map((p) => {
            const isSelected = selectedSize?.id === p.id;
            return (
              <div
                key={p.id}
                onClick={() => handleSelectPreset(p)}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/50 ring-1 ring-blue-500 shadow-xs'
                    : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-slate-800">{p.name}</h4>
                      <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                        Ratio: {p.ratio ? p.ratio.toFixed(2) : (p.widthMm / p.heightMm).toFixed(2)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{p.desc}</p>
                  </div>
                  {isSelected && (
                    <div className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center text-white flex-shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>

                {/* Inline Custom Inputs */}
                {p.id === 'custom' && isSelected && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-3 pt-3 border-t border-blue-200/60 flex items-center gap-2"
                  >
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                        Width (mm)
                      </label>
                      <input
                        type="number"
                        min="10"
                        max="150"
                        value={customW}
                        onChange={(e) => setCustomW(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                        placeholder="35"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                        Height (mm)
                      </label>
                      <input
                        type="number"
                        min="10"
                        max="200"
                        value={customH}
                        onChange={(e) => setCustomH(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                        placeholder="45"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyCustom}
                      className="self-end px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold shadow-xs cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
