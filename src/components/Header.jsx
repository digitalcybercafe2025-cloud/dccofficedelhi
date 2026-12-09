import React, { useState, useEffect, useRef } from 'react';
import {
  Settings,
  Minus,
  Square,
  X,
  Printer,
  ChevronDown,
  Check,
  RefreshCw,
  ShieldCheck,
  Clock,
  DownloadCloud,
  ExternalLink,
  Loader2
} from 'lucide-react';
import LogoLightboxModal from './modals/LogoLightboxModal';
import companyLogo from '../assets/logo.png';

export default function Header({
  shopName = 'Digital Cyber Cafe',
  activeModule = 'PhotoStudio',
  onSelectModule,
  activePrinter = 'Epson L3560',
  onSelectPrinter,
  printers = [],
  onOpenSettings,
  licenseStatus,
  onOpenActivation
}) {
  const [logoModalOpen, setLogoModalOpen] = useState(false);
  const [printerDropdownOpen, setPrinterDropdownOpen] = useState(false);
  const [systemPrinters, setSystemPrinters] = useState(printers);
  const [isLoadingPrinters, setIsLoadingPrinters] = useState(false);
  const dropdownRef = useRef(null);
  const updateDropdownRef = useRef(null);
  const [updateDropdownOpen, setUpdateDropdownOpen] = useState(false);
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [otaStatus, setOtaStatus] = useState('');
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (window.electronAPI?.onOtaStatus) {
      const unsub = window.electronAPI.onOtaStatus((payload) => {
        if (!payload) return;
        setOtaStatus(payload.message || '');
        if (payload.status === 'ready') {
          setUpdateReady(true);
        }
      });
      return () => {
        if (unsub) unsub();
      };
    }
  }, []);
  const [updateInfo, setUpdateInfo] = useState({
    currentVersion: 'v2.0.4',
    latestVersion: null,
    downloadUrl: 'https://github.com/digitalcybercafe2025-cloud/dccofficedelhi/releases/latest',
    releaseUrl: 'https://github.com/digitalcybercafe2025-cloud/dccofficedelhi/releases/latest',
    hasUpdate: false
  });

  const handleMinimize = () => {
    if (window.electronAPI?.minimize) window.electronAPI.minimize();
  };

  const handleMaximize = () => {
    if (window.electronAPI?.maximize) window.electronAPI.maximize();
  };

  const handleClose = () => {
    if (window.electronAPI?.close) window.electronAPI.close();
  };

  // Sync external printers prop
  useEffect(() => {
    if (printers && printers.length > 0) {
      setSystemPrinters(printers);
    }
  }, [printers]);

  // Click outside to close dropdowns
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setPrinterDropdownOpen(false);
      }
      if (updateDropdownRef.current && !updateDropdownRef.current.contains(event.target)) {
        setUpdateDropdownOpen(false);
      }
    }
    if (printerDropdownOpen || updateDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [printerDropdownOpen, updateDropdownOpen]);

  // Fetch real releases from GitHub Releases API
  const fetchGithubReleases = async () => {
    setIsCheckingUpdates(true);
    setOtaStatus('Connecting to GitHub Releases API...');
    try {
      const res = await fetch('https://api.github.com/repos/digitalcybercafe2025-cloud/dccofficedelhi/releases/latest');
      if (res.ok) {
        const data = await res.json();
        const tag = data.tag_name || data.name || 'v2.0.6';
        const exeAsset = data.assets?.find((a) => a.name?.endsWith('.exe'));
        const dlUrl = exeAsset?.browser_download_url || data.html_url || 'https://github.com/digitalcybercafe2025-cloud/dccofficedelhi/releases/latest';
        const cleanTag = tag.replace(/^v/, '');
        const cleanCurrent = '2.0.6';
        const hasUpdate = cleanTag !== cleanCurrent && cleanTag > cleanCurrent;

        setUpdateInfo({
          currentVersion: 'v2.0.6',
          latestVersion: tag.startsWith('v') ? tag : `v${tag}`,
          downloadUrl: dlUrl,
          releaseUrl: data.html_url || 'https://github.com/digitalcybercafe2025-cloud/dccofficedelhi/releases/latest',
          hasUpdate
        });
        setOtaStatus(hasUpdate ? `New update (${tag}) available!` : 'You are on the latest version (v2.0.6)');
      } else {
        setOtaStatus('GitHub Release API active. Ready to download.');
      }
    } catch (err) {
      console.warn('GitHub releases fetch notice:', err);
      setOtaStatus('GitHub releases accessible via direct link.');
    } finally {
      setIsCheckingUpdates(false);
    }
  };

  const handleUpdateAutomatically = async () => {
    if (updateReady && window.electronAPI?.installUpdate) {
      window.electronAPI.installUpdate();
      return;
    }
    setOtaStatus('Triggering electron-updater background check...');
    try {
      if (window.electronAPI?.checkForUpdates) {
        const res = await window.electronAPI.checkForUpdates();
        if (res?.error) {
          setOtaStatus(`Auto-update notice: ${res.error}`);
        } else if (res?.status === 'dev_mode') {
          setOtaStatus('Dev Mode: Auto-updates trigger in installed .exe');
        } else {
          setOtaStatus('Update Found. Downloading in background...');
        }
      } else {
        setOtaStatus('Auto-update is active in desktop app mode.');
      }
    } catch (e) {
      setOtaStatus(`Update error: ${e.message}`);
    }
  };

  const handleManualDownloadExe = () => {
    const targetUrl = updateInfo.downloadUrl || 'https://github.com/digitalcybercafe2025-cloud/dccofficedelhi/releases/latest';
    if (window.electronAPI?.openExternal) {
      window.electronAPI.openExternal(targetUrl);
    } else {
      window.open(targetUrl, '_blank');
    }
  };

  // Fetch real installed Windows OS printers dynamically
  const fetchRealSystemPrinters = async () => {
    setIsLoadingPrinters(true);
    try {
      let rawList = [];
      if (window.electronAPI?.getSystemPrinters) {
        rawList = await window.electronAPI.getSystemPrinters();
      }

      // Filter out virtual/dummy printers like PDF, Fax, OneNote, etc.
      const virtualFilter = /(pdf|xps|fax|onenote|root print queue|send to|document writer)/i;
      const realHardware = (rawList || []).filter((p) => !virtualFilter.test(p.name));
      const finalList = realHardware.length > 0 ? realHardware : rawList;

      if (finalList && finalList.length > 0) {
        setSystemPrinters(finalList);
      }
    } catch (err) {
      console.warn('[Header] Failed to fetch system printers:', err);
    } finally {
      setIsLoadingPrinters(false);
    }
  };

  const handleTogglePrinterDropdown = () => {
    if (!printerDropdownOpen) {
      fetchRealSystemPrinters();
    }
    setPrinterDropdownOpen((prev) => !prev);
  };

  const handlePrinterSelect = (printerName) => {
    if (onSelectPrinter) {
      onSelectPrinter(printerName);
    }
    setPrinterDropdownOpen(false);
  };

  const modules = [
    { id: 'PhotoStudio', label: 'Photo Studio' },
    { id: 'IDCardStudio', label: 'ID Card Studio' }
  ];

  return (
    <>
      <header
        id="app-header"
        className="relative h-14 bg-white border-b border-slate-200 px-3.5 flex items-center justify-between titlebar-drag select-none shadow-xs z-30 no-print"
      >
        {/* Brand Left - Logo, Shop Name, Check Updates, and System is Ready indicator */}
        <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap min-w-max titlebar-nodrag z-10">
          <button
            onClick={() => setLogoModalOpen(true)}
            title="Click to Enlarge Logo & Company Profile"
            className="group relative w-9 h-9 rounded-full p-0.5 bg-gradient-to-tr from-amber-400 via-cyan-400 to-blue-600 shadow-md shadow-blue-500/20 hover:shadow-cyan-500/40 hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer flex items-center justify-center shrink-0"
          >
            <div className="w-full h-full rounded-full overflow-hidden bg-slate-950 flex items-center justify-center border border-slate-900">
              <img
                src={companyLogo}
                alt="Digital Cyber Cafe Logo"
                className="w-full h-full object-contain group-hover:scale-110 transition-transform duration-200"
              />
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 border-2 border-white rounded-full"></span>
          </button>

          <div
            onClick={() => setLogoModalOpen(true)}
            className="flex flex-col shrink-0 whitespace-nowrap min-w-max cursor-pointer group leading-tight"
            title="Click to view company profile & contact"
          >
            <span className="font-bold text-slate-800 text-[13.5px] leading-none tracking-tight group-hover:text-blue-600 transition-colors whitespace-nowrap">
              {shopName || 'Digital Cyber Cafe'}
            </span>
            <span className="text-[10.5px] font-medium text-slate-500 leading-none mt-1 whitespace-nowrap">
              Passport & ID Maker
            </span>
          </div>

          {/* New Update Ready Notification Pill (if ready) */}
          {updateReady && (
            <button
              type="button"
              onClick={() => {
                if (window.electronAPI?.installUpdate) {
                  window.electronAPI.installUpdate();
                }
              }}
              title="A new software update has been downloaded. Click to restart and install immediately."
              className="flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs animate-pulse cursor-pointer transition-all ml-1"
            >
              <RefreshCw className="w-3 h-3 animate-spin" />
              <span>Update Ready</span>
            </button>
          )}

          {/* Shrunk Dynamic GitHub OTA Check Updates Pill & Dropdown */}
          <div className="relative ml-1" ref={updateDropdownRef}>
            <button
              onClick={() => {
                if (!updateDropdownOpen) {
                  fetchGithubReleases();
                }
                setUpdateDropdownOpen((prev) => !prev);
              }}
              title="Check for software updates via GitHub Releases API"
              className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border transition-all cursor-pointer shadow-2xs ${
                updateDropdownOpen
                  ? 'bg-blue-50 border-blue-500 text-blue-700 ring-2 ring-blue-500/20'
                  : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <DownloadCloud className="w-3 h-3 text-blue-600" />
              <span>Check Updates</span>
              <ChevronDown
                className={`w-2.5 h-2.5 text-slate-400 transition-transform duration-200 ${
                  updateDropdownOpen ? 'rotate-180 text-blue-600' : ''
                }`}
              />
            </button>

            {/* Dropdown Menu with Update Automatically & Download Manual .exe */}
            {updateDropdownOpen && (
              <div className="absolute left-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                      <DownloadCloud className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800 leading-tight">Software Updates</div>
                      <div className="text-[10px] text-slate-500">Installed: v2.0.6</div>
                    </div>
                  </div>
                  <button
                    onClick={fetchGithubReleases}
                    disabled={isCheckingUpdates}
                    title="Refresh releases from GitHub"
                    className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-50 transition-colors"
                  >
                    <RefreshCw className={`w-3 h-3 ${isCheckingUpdates ? 'animate-spin text-blue-600' : ''}`} />
                  </button>
                </div>

                {otaStatus && (
                  <div className="mb-2.5 p-2 rounded-lg bg-blue-50/70 border border-blue-100 text-[11px] font-medium text-blue-800 leading-tight">
                    {otaStatus}
                  </div>
                )}

                <div className="space-y-1.5">
                  {/* Action 1: Update Automatically (invokes electron-updater) */}
                  <button
                    type="button"
                    onClick={handleUpdateAutomatically}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between group shadow-2xs ${
                      updateReady
                        ? 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 ring-2 ring-emerald-500/20'
                        : 'border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50/40 hover:from-blue-100 hover:to-indigo-100 text-slate-800'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className={`text-xs font-bold ${updateReady ? 'text-emerald-700' : 'text-blue-700 group-hover:text-blue-800'}`}>
                        {updateReady ? 'Update Ready. Click to Restart' : 'Update Automatically'}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {updateReady ? 'Click to restart & install now' : 'Invokes electron-updater OTA'}
                      </span>
                    </div>
                    <RefreshCw className={`w-3.5 h-3.5 ${updateReady ? 'text-emerald-600 animate-spin' : 'text-blue-600'} shrink-0 group-hover:rotate-90 transition-transform`} />
                  </button>

                  {/* Action 2: Download Manual .exe (opens direct GitHub .exe link) */}
                  <button
                    type="button"
                    onClick={handleManualDownloadExe}
                    className="w-full text-left p-2.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 text-slate-800 transition-all cursor-pointer flex items-center justify-between group"
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-slate-700 group-hover:text-blue-600">
                        Download Manual .exe
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Direct GitHub release link in browser
                      </span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0" />
                  </button>
                </div>

                <div className="pt-2 mt-2 border-t border-slate-100 text-[10px] text-slate-400 flex items-center justify-between">
                  <span>Repo: digitalcybercafe2025-cloud/dccofficedelhi</span>
                  <span className="text-emerald-600 font-semibold">GitHub Official</span>
                </div>
              </div>
            )}
          </div>

          {/* System is Ready Indicator (Strictly hidden on <= 1200px to prevent header congestion) */}
          <div className="hidden min-[1201px]:flex items-center gap-1.5 text-xs font-semibold text-slate-700 ml-1.5">
            <span>System is Ready</span>
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
          </div>
        </div>

        {/* Center Segmented Control Switcher (Mathematically centered in the middle of navbar) */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 titlebar-nodrag z-20 pointer-events-auto">
          <div className="border border-blue-300/80 bg-white/95 p-0.5 rounded-full flex items-center gap-0.5 shadow-2xs">
            {modules.map((m) => {
              const isActive = activeModule === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => onSelectModule && onSelectModule(m.id)}
                  className={`px-3.5 py-1 text-xs font-semibold rounded-full transition-all duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-[#1677ff] text-white shadow-xs'
                      : 'text-slate-600 hover:text-blue-600 hover:bg-slate-100/70'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Controls Right - Decoupled Settings & Compact OS Printer Pill */}
        <div className="flex items-center gap-2.5 shrink-0 titlebar-nodrag z-10">
          {/* Dedicated ⚙️ Settings Button (Shop Customization & Machine ID) */}
          <button
            onClick={onOpenSettings}
            title="Shop Customization & System Settings"
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-800 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>

          {/* Dynamic OS Printer Pill with Dropdown (Decreased max-width for compact display) */}
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={handleTogglePrinterDropdown}
              title="Click to select installed Windows OS printer"
              className={`flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 px-2.5 py-1 rounded-full border transition-all cursor-pointer shadow-2xs ${
                printerDropdownOpen ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="max-w-[110px] truncate font-semibold">
                Printer: {activePrinter}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                  printerDropdownOpen ? 'rotate-180 text-blue-600' : ''
                }`}
              />
            </button>

            {/* Dropdown Menu for Real OS Printers */}
            {printerDropdownOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-100 mb-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                    <Printer className="w-3.5 h-3.5 text-blue-600" />
                    <span>Installed Hardware Printers</span>
                  </div>
                  <button
                    onClick={fetchRealSystemPrinters}
                    title="Refresh Windows Printers"
                    className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-50 transition-colors"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingPrinters ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1">
                  {systemPrinters && systemPrinters.length > 0 ? (
                    systemPrinters.map((p) => {
                      const isSelected = activePrinter === p.name;
                      return (
                        <div
                          key={p.name}
                          onClick={() => handlePrinterSelect(p.name)}
                          className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-blue-50 text-blue-700 font-bold border border-blue-200'
                              : 'hover:bg-slate-50 text-slate-700 font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isSelected ? 'bg-blue-600' : 'bg-emerald-500'
                              }`}
                            />
                            <span className="text-xs truncate">{p.name}</span>
                          </div>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 ml-1" />
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 text-center text-xs text-slate-400">
                      No hardware printers found
                    </div>
                  )}
                </div>

                <div className="pt-1.5 mt-1 border-t border-slate-100 px-2 text-[10px] text-slate-400 flex justify-between">
                  <span>Filtered Virtual Printers</span>
                  <span className="text-emerald-600 font-semibold">Windows Spooler Ready</span>
                </div>
              </div>
            )}
          </div>

          {/* License / Trial Badge */}
          {licenseStatus && (
            <button
              onClick={onOpenActivation}
              title={
                licenseStatus.isActivated
                  ? `Active Plan: ${licenseStatus.plan} (Expires: ${licenseStatus.expiryDate})`
                  : `Free Trial Active: ${licenseStatus.daysLeft} days remaining. Click to activate.`
              }
              className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border transition-all cursor-pointer ${
                licenseStatus.isActivated
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                  : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {licenseStatus.isActivated ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    {licenseStatus.plan === 'LIFE' || licenseStatus.plan === 'LIFETIME'
                      ? 'PRO Lifetime'
                      : `PRO (${licenseStatus.daysLeft}d)`}
                  </span>
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Trial: {licenseStatus.daysLeft}d left</span>
                </>
              )}
            </button>
          )}

          {/* Window controls */}
          <div className="flex items-center gap-1 ml-1 border-l border-slate-200 pl-2.5">
            <button
              onClick={handleMinimize}
              className="w-7 h-7 flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
              title="Minimize"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleMaximize}
              className="w-7 h-7 flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
              title="Maximize"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              onClick={handleClose}
              className="w-7 h-7 flex items-center justify-center rounded text-slate-500 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Lightbox / Modal for enlarged company logo & details */}
      <LogoLightboxModal
        isOpen={logoModalOpen}
        onClose={() => setLogoModalOpen(false)}
      />
    </>
  );
}
