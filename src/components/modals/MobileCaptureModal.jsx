import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, QrCode, Wifi, Camera, CheckCircle2, RefreshCw, Copy, Check } from 'lucide-react';

export default function MobileCaptureModal({
  isOpen,
  onClose,
  receivedCount = 0
}) {
  const [sessionInfo, setSessionInfo] = useState(null);
  const [selectedIp, setSelectedIp] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const initServer = async () => {
    setLoading(true);
    setError('');
    try {
      if (!window.electronAPI?.startMobileCapture) {
        setError('Mobile Wi-Fi Camera server is available inside the Desktop App.');
        return;
      }
      const info = await window.electronAPI.startMobileCapture();
      setSessionInfo(info);
      if (info?.ips?.length > 0) {
        setSelectedIp(info.ips[0].address);
      }
    } catch (err) {
      setError(err.message || 'Failed to start local Wi-Fi camera server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      initServer();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeUrl = sessionInfo
    ? `http://${selectedIp || '127.0.0.1'}:${sessionInfo.port}/cam?token=${sessionInfo.token}`
    : '';

  const handleCopyUrl = () => {
    if (!activeUrl) return;
    navigator.clipboard.writeText(activeUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleStopAndClose = async () => {
    if (window.electronAPI?.stopMobileCapture) {
      try {
        await window.electronAPI.stopMobileCapture();
      } catch (e) {}
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden text-slate-800 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-slate-50 via-white to-blue-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 leading-tight">
                Mobile Camera (Same Wi-Fi)
              </h3>
              <p className="text-[11px] text-slate-500">
                Scan QR on your shop phone to click &amp; insert HD photos
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            title="Close (Keep Wi-Fi listener active)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col items-center text-center gap-4 bg-[#f8fafc]">
          {loading ? (
            <div className="py-10 flex flex-col items-center gap-2 text-slate-500 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
              <span>Starting local Wi-Fi camera receiver...</span>
            </div>
          ) : error ? (
            <div className="w-full p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          ) : (
            <>
              {/* Live Status & Counter */}
              <div className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-2xs text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
                  <Wifi className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                  <span>Wi-Fi Receiver Active</span>
                </span>
                <span className="flex items-center gap-1 font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                  <Camera className="w-3 h-3" />
                  <span>Received: {receivedCount}</span>
                </span>
              </div>

              {/* QR Code Container */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                <QRCodeSVG
                  value={activeUrl}
                  size={196}
                  level="M"
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                />
              </div>

              {/* Network Adapter Selector (if multiple LAN IPs exist) */}
              {sessionInfo?.ips?.length > 1 && (
                <div className="w-full text-left">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Wi-Fi / Network Adapter
                  </label>
                  <select
                    value={selectedIp}
                    onChange={(e) => setSelectedIp(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
                  >
                    {sessionInfo.ips.map((item) => (
                      <option key={item.address} value={item.address}>
                        {item.name} ({item.address})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Direct URL Copy Box */}
              <div className="w-full flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-[11px] text-slate-600">
                <span className="truncate flex-1 font-mono text-left">{activeUrl}</span>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              {/* Instructions */}
              <div className="w-full text-left bg-blue-50/70 border border-blue-200/80 rounded-xl p-3 text-[11px] text-slate-700 space-y-1">
                <p className="font-bold text-blue-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>100% Original Quality • Zero Compression</span>
                </p>
                <p className="text-slate-600 leading-relaxed">
                  1. Connect phone &amp; PC to the <strong>same Wi-Fi</strong>.<br />
                  2. Scan QR with Phone Camera / Google Lens.<br />
                  3. Click photo → Choose <strong>OK (Direct)</strong>, <strong>Crop</strong>, or <strong>Retake</strong>. Every photo inserts straight into Customer Queue!
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleStopAndClose}
            className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-xs font-semibold text-slate-600 transition-colors cursor-pointer"
          >
            Stop Wi-Fi Session
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            Keep Active &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
}
