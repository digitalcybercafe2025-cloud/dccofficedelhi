/**
 * Local Wi-Fi Mobile Camera Capture Server
 * Digital Cyber Cafe - High-Quality Direct Mobile-to-PC Photo Transfer
 * Binds only on LAN HTTP for instant, zero-compression native camera capture.
 */

const http = require('http');
const os = require('os');
const crypto = require('crypto');

let server = null;
let activeToken = '';
let activePort = 0;
let photoCallback = null;

function getLanIPv4Addresses() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const lowerName = name.toLowerCase();
      // Skip common virtual/VPN/WSL adapters so real Wi-Fi/LAN IP is prioritized
      const isVirtual = /(vethernet|wsl|virtualbox|vmware|docker|hyper-v|loopback|tailscale|zerotier)/i.test(lowerName);
      const isWifi = /(wi-fi|wifi|wlan|wireless)/i.test(lowerName);
      candidates.push({
        name,
        address: addr.address,
        priority: isWifi ? 1 : isVirtual ? 3 : 2
      });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

function buildMobileHtml(token) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>DCC Mobile Camera - Photo Studio</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { background: #f1f5f9; color: #0f172a; min-height: 100vh; display: flex; flex-direction: column; }
    header { background: #ffffff; border-bottom: 1px solid #e2e8f0; padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
    .brand { display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 15px; color: #1e293b; }
    .badge { font-size: 11px; font-weight: 700; background: #dbeafe; color: #1d4ed8; padding: 4px 10px; border-radius: 999px; }
    main { flex: 1; padding: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; max-width: 520px; width: 100%; margin: 0 auto; }
    .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 20px; padding: 20px; width: 100%; box-shadow: 0 4px 16px rgba(15,23,42,0.06); text-align: center; }
    .title { font-size: 17px; font-weight: 800; color: #0f172a; margin-bottom: 6px; }
    .sub { font-size: 13px; color: #64748b; line-height: 1.45; margin-bottom: 18px; }
    .btn { width: 100%; border: none; border-radius: 14px; padding: 14px 16px; font-size: 15px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; transition: transform 0.1s, opacity 0.15s; }
    .btn:active { transform: scale(0.98); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary { background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #ffffff; box-shadow: 0 4px 12px rgba(37,99,235,0.28); }
    .btn-secondary { background: #f8fafc; color: #334155; border: 1px solid #cbd5e1; margin-top: 10px; }
    .btn-success { background: linear-gradient(135deg, #16a34a, #15803d); color: #ffffff; box-shadow: 0 4px 12px rgba(22,163,74,0.28); }
    .btn-warn { background: #fff7ed; color: #c2410c; border: 1px solid #fed7aa; }
    .btn-crop { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
    .preview-wrap { position: relative; width: 100%; max-height: 55vh; background: #0f172a; border-radius: 14px; overflow: hidden; display: flex; align-items: center; justify-content: center; margin-bottom: 14px; touch-action: none; }
    #previewImg { max-width: 100%; max-height: 55vh; display: block; user-select: none; -webkit-user-drag: none; }
    #cropOverlay { position: absolute; border: 2px dashed #38bdf8; background: rgba(56, 189, 248, 0.14); box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.48); display: none; touch-action: none; }
    .crop-handle { position: absolute; width: 18px; height: 18px; background: #ffffff; border: 3px solid #0284c7; border-radius: 50%; }
    .crop-handle.nw { top: -9px; left: -9px; }
    .crop-handle.ne { top: -9px; right: -9px; }
    .crop-handle.sw { bottom: -9px; left: -9px; }
    .crop-handle.se { bottom: -9px; right: -9px; }
    .status { font-size: 13px; font-weight: 700; padding: 10px 14px; border-radius: 12px; width: 100%; text-align: center; display: none; }
    .status.ok { display: block; background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .status.err { display: block; background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
    .meta { font-size: 11px; color: #64748b; margin-top: 8px; font-weight: 600; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <header>
    <div class="brand">📷 Digital Cyber Cafe</div>
    <div class="badge" id="sentBadge">Sent: 0</div>
  </header>

  <main>
    <div id="statusBox" class="status"></div>

    <!-- Step 1: Capture Screen -->
    <div id="captureCard" class="card">
      <div class="title">Mobile Camera Capture</div>
      <div class="sub">Click photo in full original quality and send directly to Photo Studio on your PC.</div>
      <input type="file" id="cameraInput" accept="image/*" capture="environment" class="hidden" />
      <input type="file" id="galleryInput" accept="image/*" class="hidden" />
      <button type="button" class="btn btn-primary" onclick="document.getElementById('cameraInput').click()">
        📸 Open Camera
      </button>
      <button type="button" class="btn btn-secondary" onclick="document.getElementById('galleryInput').click()">
        🖼️ Choose from Gallery
      </button>
      <div class="meta">Same Wi-Fi Direct • Zero Quality Loss</div>
    </div>

    <!-- Step 2: Preview / Retake / Optional Crop / Direct Send -->
    <div id="previewCard" class="card hidden">
      <div class="preview-wrap" id="previewWrap">
        <img id="previewImg" alt="Captured Preview" />
        <div id="cropOverlay">
          <div class="crop-handle nw" data-h="nw"></div>
          <div class="crop-handle ne" data-h="ne"></div>
          <div class="crop-handle sw" data-h="sw"></div>
          <div class="crop-handle se" data-h="se"></div>
        </div>
      </div>

      <div id="fileInfo" class="meta" style="margin-bottom: 12px;"></div>

      <button type="button" id="sendBtn" class="btn btn-success" onclick="sendPhotoToPC()">
        ✅ OK &amp; Send Direct (Original HD)
      </button>

      <div class="row">
        <button type="button" id="cropToggleBtn" class="btn btn-crop" onclick="toggleCropMode()">
          ✂️ Crop
        </button>
        <button type="button" class="btn btn-warn" onclick="retakePhoto()">
          🔄 Retake
        </button>
      </div>
    </div>
  </main>

  <script>
    const TOKEN = ${JSON.stringify(token)};
    const cameraInput = document.getElementById('cameraInput');
    const galleryInput = document.getElementById('galleryInput');
    const captureCard = document.getElementById('captureCard');
    const previewCard = document.getElementById('previewCard');
    const previewImg = document.getElementById('previewImg');
    const previewWrap = document.getElementById('previewWrap');
    const cropOverlay = document.getElementById('cropOverlay');
    const cropToggleBtn = document.getElementById('cropToggleBtn');
    const sendBtn = document.getElementById('sendBtn');
    const statusBox = document.getElementById('statusBox');
    const fileInfo = document.getElementById('fileInfo');
    const sentBadge = document.getElementById('sentBadge');

    let currentFile = null;
    let currentUrl = null;
    let cropEnabled = false;
    let sentCount = 0;
    let cropRect = { x: 15, y: 10, w: 70, h: 80 }; // percentages

    function showStatus(msg, isErr) {
      statusBox.textContent = msg;
      statusBox.className = 'status ' + (isErr ? 'err' : 'ok');
    }

    function clearStatus() {
      statusBox.className = 'status';
      statusBox.textContent = '';
    }

    function onFileSelected(e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      clearStatus();
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentFile = file;
      currentUrl = URL.createObjectURL(file);
      previewImg.src = currentUrl;
      cropEnabled = false;
      cropOverlay.style.display = 'none';
      cropToggleBtn.textContent = '✂️ Crop';
      sendBtn.textContent = '✅ OK & Send Direct (Original HD)';
      const mb = (file.size / (1024 * 1024)).toFixed(2);
      fileInfo.textContent = 'Original Size: ' + mb + ' MB • Ready to send';
      captureCard.classList.add('hidden');
      previewCard.classList.remove('hidden');
    }

    cameraInput.addEventListener('change', onFileSelected);
    galleryInput.addEventListener('change', onFileSelected);

    function retakePhoto() {
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentFile = null;
      currentUrl = null;
      cropEnabled = false;
      previewCard.classList.add('hidden');
      captureCard.classList.remove('hidden');
      cameraInput.click();
    }

    function updateCropBoxUI() {
      const rect = previewImg.getBoundingClientRect();
      const wrapRect = previewWrap.getBoundingClientRect();
      const offsetLeft = rect.left - wrapRect.left;
      const offsetTop = rect.top - wrapRect.top;
      cropOverlay.style.left = (offsetLeft + (cropRect.x / 100) * rect.width) + 'px';
      cropOverlay.style.top = (offsetTop + (cropRect.y / 100) * rect.height) + 'px';
      cropOverlay.style.width = ((cropRect.w / 100) * rect.width) + 'px';
      cropOverlay.style.height = ((cropRect.h / 100) * rect.height) + 'px';
    }

    function toggleCropMode() {
      cropEnabled = !cropEnabled;
      if (cropEnabled) {
        cropRect = { x: 15, y: 10, w: 70, h: 80 };
        cropOverlay.style.display = 'block';
        updateCropBoxUI();
        cropToggleBtn.textContent = '✖ Cancel Crop';
        sendBtn.textContent = '✅ Crop & Send HD';
      } else {
        cropOverlay.style.display = 'none';
        cropToggleBtn.textContent = '✂️ Crop';
        sendBtn.textContent = '✅ OK & Send Direct (Original HD)';
      }
    }

    // Touch/pointer drag & resize for optional mobile crop
    let dragState = null;
    cropOverlay.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const handle = e.target.getAttribute('data-h');
      dragState = {
        mode: handle || 'move',
        startX: e.clientX,
        startY: e.clientY,
        orig: { ...cropRect }
      };
      cropOverlay.setPointerCapture(e.pointerId);
    });

    cropOverlay.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      const rect = previewImg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dx = ((e.clientX - dragState.startX) / rect.width) * 100;
      const dy = ((e.clientY - dragState.startY) / rect.height) * 100;
      let { x, y, w, h } = dragState.orig;

      if (dragState.mode === 'move') {
        x = Math.max(0, Math.min(100 - w, x + dx));
        y = Math.max(0, Math.min(100 - h, y + dy));
      } else {
        if (dragState.mode.includes('e')) w = Math.max(15, Math.min(100 - x, w + dx));
        if (dragState.mode.includes('s')) h = Math.max(15, Math.min(100 - y, h + dy));
        if (dragState.mode.includes('w')) {
          const nx = Math.max(0, Math.min(x + w - 15, x + dx));
          w = w + (x - nx);
          x = nx;
        }
        if (dragState.mode.includes('n')) {
          const ny = Math.max(0, Math.min(y + h - 15, y + dy));
          h = h + (y - ny);
          y = ny;
        }
      }
      cropRect = { x, y, w, h };
      updateCropBoxUI();
    });

    cropOverlay.addEventListener('pointerup', () => { dragState = null; });
    cropOverlay.addEventListener('pointercancel', () => { dragState = null; });

    async function getCroppedBlob() {
      const natW = previewImg.naturalWidth;
      const natH = previewImg.naturalHeight;
      const sx = Math.round((cropRect.x / 100) * natW);
      const sy = Math.round((cropRect.y / 100) * natH);
      const sw = Math.max(10, Math.round((cropRect.w / 100) * natW));
      const sh = Math.max(10, Math.round((cropRect.h / 100) * natH));
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(previewImg, sx, sy, sw, sh, 0, 0, sw, sh);
      return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.98));
    }

    async function sendPhotoToPC() {
      if (!currentFile) return;
      sendBtn.disabled = true;
      sendBtn.textContent = '⏳ Sending High Quality...';
      try {
        const payloadBlob = cropEnabled ? await getCroppedBlob() : currentFile;
        const contentType = cropEnabled ? 'image/jpeg' : (currentFile.type || 'image/jpeg');
        const res = await fetch('/upload?token=' + encodeURIComponent(TOKEN), {
          method: 'POST',
          headers: { 'Content-Type': contentType },
          body: payloadBlob
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Upload failed');
        }
        sentCount += 1;
        sentBadge.textContent = 'Sent: ' + sentCount;
        showStatus('✅ Photo #' + sentCount + ' inserted into Photo Studio! Take next photo.', false);
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentFile = null;
        currentUrl = null;
        cropEnabled = false;
        previewCard.classList.add('hidden');
        captureCard.classList.remove('hidden');
      } catch (err) {
        showStatus('❌ ' + (err.message || 'Could not reach PC. Check Wi-Fi.'), true);
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = cropEnabled ? '✅ Crop & Send HD' : '✅ OK & Send Direct (Original HD)';
      }
    }
  </script>
</body>
</html>`;
}

function startMobileCaptureServer(onPhotoReceived) {
  photoCallback = onPhotoReceived;

  return new Promise((resolve, reject) => {
    if (server && activePort) {
      const ips = getLanIPv4Addresses();
      const primaryIp = ips[0]?.address || '127.0.0.1';
      return resolve({
        url: `http://${primaryIp}:${activePort}/cam?token=${activeToken}`,
        port: activePort,
        token: activeToken,
        ips
      });
    }

    activeToken = crypto.randomBytes(8).toString('hex');

    server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url, 'http://localhost');
        const token = reqUrl.searchParams.get('token');

        if (req.method === 'GET' && reqUrl.pathname === '/cam') {
          if (token !== activeToken) {
            res.writeHead(403, { 'Content-Type': 'text/plain' });
            res.end('Session expired. Please re-scan the QR code from Digital Cyber Cafe.');
            return;
          }
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          res.end(buildMobileHtml(activeToken));
          return;
        }

        if (req.method === 'POST' && reqUrl.pathname === '/upload') {
          if (token !== activeToken) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Invalid session token' }));
            return;
          }

          const chunks = [];
          let totalBytes = 0;
          const MAX_BYTES = 50 * 1024 * 1024; // 50MB limit for uncompressed camera shots

          req.on('data', (chunk) => {
            totalBytes += chunk.length;
            if (totalBytes > MAX_BYTES) {
              res.writeHead(413, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: false, error: 'Image too large (>50MB)' }));
              req.destroy();
              return;
            }
            chunks.push(chunk);
          });

          req.on('end', () => {
            try {
              const buffer = Buffer.concat(chunks);
              if (!buffer.length) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Empty image payload' }));
                return;
              }
              const rawMime = (req.headers['content-type'] || 'image/jpeg').split(';')[0].trim();
              const mimeType = rawMime.startsWith('image/') ? rawMime : 'image/jpeg';
              const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;

              if (typeof photoCallback === 'function') {
                photoCallback({
                  dataUrl,
                  mimeType,
                  sizeBytes: buffer.length
                });
              }

              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: true, sizeBytes: buffer.length }));
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Server error');
      }
    });

    server.on('error', (err) => {
      server = null;
      activePort = 0;
      reject(err);
    });

    server.listen(0, '0.0.0.0', () => {
      const addr = server.address();
      activePort = addr.port;
      const ips = getLanIPv4Addresses();
      const primaryIp = ips[0]?.address || '127.0.0.1';
      resolve({
        url: `http://${primaryIp}:${activePort}/cam?token=${activeToken}`,
        port: activePort,
        token: activeToken,
        ips
      });
    });
  });
}

function stopMobileCaptureServer() {
  if (server) {
    try {
      server.close();
    } catch (e) {}
    server = null;
    activePort = 0;
    activeToken = '';
    photoCallback = null;
  }
}

module.exports = {
  startMobileCaptureServer,
  stopMobileCaptureServer
};
