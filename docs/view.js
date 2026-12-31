// Both entry pages share the same model picker, prediction and QR dialogs.
// Only static markup goes here. Model names, labels and scores use textContent.
export const isSamplesPage = document.body.dataset.page === "samples";

const inputOptions = `
  <div class="input-options">
    <button class="inline-link" id="pick"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Image"/></svg>Open photo</button>
    <span aria-hidden="true">·</span>
    <a class="inline-link" id="input-link" href="${isSamplesPage ? './' : 'demo.html'}">
      <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${isSamplesPage ? 'Camera' : 'LayoutGrid'}"/></svg>${isSamplesPage ? 'Camera' : 'Sample photos'}
    </a>
  </div>`;

const camera = `
  <div class="camera-controls">
    <p class="scan-hint"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ScanQrCode"/></svg>Scan a TensorQR code to switch models</p>
    <button class="btn primary" id="live" aria-pressed="false"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Camera"/></svg><span>Start camera</span></button>
    ${inputOptions}
  </div>`;

const samples = `
  <section class="examples" aria-labelledby="sample-title">
    <div class="sample-tools">
      <h2 id="sample-title" class="eyebrow">Sample photos</h2>
      ${inputOptions}
    </div>
    <div id="photos"></div>
  </section>`;

document.body.insertAdjacentHTML("beforeend", `
<header class="masthead">
  <div class="wrap topbar app-topbar">
    <a href="./" class="brand"><img width="34" height="34" src="assets/logo.svg" alt="">TensorQR</a>
    <nav aria-label="Tools">
      <a id="playground-link" class="btn section-link" href="playground.html">Playground<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ArrowUpRight"/></svg></a>
      <a id="embedded-link" class="btn section-link" href="embedded.html">Embedded<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ArrowUpRight"/></svg></a>
      <button id="more-open" aria-label="More" aria-expanded="false" aria-controls="more" class="icon-btn">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
      </button>
      <div id="more" hidden>
        <button id="create-open" aria-haspopup="dialog"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#QrCode"/></svg>Create QR</button>
        <button id="read-open" aria-haspopup="dialog"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Clipboard"/></svg>Paste code</button>
      </div>
    </nav>
  </div>
</header>
<main class="wrap">
  <h1 class="sr-only">${isSamplesPage ? 'Sample photos' : 'Camera'} · Image classifier</h1>
  <p id="error" class="error" role="alert" hidden></p>
  <div class="workspace">
    <div class="model-bar">
      <button id="model-open" aria-haspopup="dialog" aria-controls="models">
        <span class="model-art" aria-hidden="true"></span>
        <span class="model-name"><span class="eyebrow">Model</span><strong class="current-name"></strong></span>
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ChevronDown"/></svg>
      </button>
    </div>
    <div class="picture">
      <div id="source"></div>
      <div id="empty" role="status" hidden>
        <div class="camera-symbol"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Camera"/></svg></div>
        <strong id="camera-status"></strong>
        <p id="camera-help"></p>
      </div>
      <span id="image-type" role="status" hidden></span>
    </div>
    <section class="prediction" aria-labelledby="prediction-title">
      <div class="prediction-head">
        <h2 id="prediction-title" class="eyebrow">Prediction</h2>
        <label id="maybe-option" class="switch" hidden>
          Maybe
          <input id="maybe" type="checkbox" role="switch" autocomplete="off" aria-describedby="maybe-description">
        </label>
        <span id="maybe-description" class="sr-only"></span>
      </div>
      <div class="prediction-body">
        <div class="result">
          <strong id="label" aria-live="polite">—</strong>
          <button id="score-open" aria-haspopup="dialog" disabled>Score <span id="score">—</span><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Info"/></svg></button>
        </div>
        <figure class="model-input">
          <canvas id="pixels" width="32" height="32" aria-label="32 by 32 pixel model input"></canvas>
          <figcaption>32 × 32</figcaption>
        </figure>
      </div>
      <p class="hint" id="model-hint" hidden></p>
    </section>
    <div class="controls">
      ${isSamplesPage ? samples : camera}
      <input type="file" accept="image/*" hidden id="photo-file">
    </div>
  </div>
</main>
<footer class="wrap">
  <span><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Lock"/></svg>Photos stay on your device</span>
  <a href="research.html">Research</a>
  <a href="embedded.html">Embedded</a>
  <button id="help-open" aria-haspopup="dialog">How it works</button>
</footer>

<dialog id="models" aria-labelledby="models-title">
  <div class="dialog-head"><h2 id="models-title">Choose a model</h2><button class="icon-btn close" aria-label="Close"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg></button></div>
  <div class="dialog-body stack">
    <div id="options"></div>
    <div class="model-actions">
      <button id="gallery-open" class="inline-link"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Globe"/></svg>Gallery</button>
      <button class="inline-link" id="remember" hidden><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Bookmark"/></svg>Save model</button>
      <button class="inline-link" id="manage" hidden>Saved models</button>
    </div>
  </div>
</dialog>
<dialog id="creator" aria-labelledby="creator-title"></dialog>
<dialog id="reader" aria-labelledby="reader-title">
  <div class="dialog-head"><h2 id="reader-title">Paste code</h2><button class="icon-btn close" aria-label="Close"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg></button></div>
  <form id="paste" class="dialog-body stack">
    <label for="code-input">TensorQR link or model code</label>
    <textarea id="code-input" rows="3" spellcheck="false" autocapitalize="off" required></textarea>
    <p id="scan-error" class="error" role="alert" hidden></p>
    <button id="paste-load" class="btn primary" type="submit">Load model</button>
  </form>
</dialog>
<dialog id="sharing" aria-labelledby="share-title">
  <div class="dialog-head"><h2 id="share-title">Your QR code</h2><button class="icon-btn close" aria-label="Close"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg></button></div>
  <div class="dialog-body stack center">
    <div><h3 class="current-name"></h3><p class="hint" id="share-labels"></p></div>
    <div id="qr-preview"><canvas id="large-qr" aria-label="Model QR code"></canvas><p id="share-error" class="error" role="alert" hidden></p></div>
    <div class="choice" id="qr-choice" role="group" aria-label="QR format">
      <button data-mode="data" aria-pressed="true">Model data</button>
      <button data-mode="web" aria-pressed="false">Web link</button>
    </div>
    <p class="hint" id="qr-note"></p>
    <label id="share-maybe-option" class="switch" hidden>
      Include Maybe
      <input id="share-maybe" type="checkbox" role="switch" autocomplete="off" aria-controls="share-threshold-field">
    </label>
    <label id="share-threshold-field" hidden>
      Maybe threshold
      <input type="number" id="share-maybe-threshold" aria-describedby="share-error" step="any" autocomplete="off" required>
    </label>
    <div class="actions">
      <button id="download" class="btn primary"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Download"/></svg>Save QR</button>
      <button class="btn secondary copy"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Copy"/></svg><span>Copy link</span></button>
    </div>
    <button class="inline-link" id="share-native" hidden><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Share2"/></svg>Share via…</button>
    <details id="publish">
      <summary><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#Globe"/></svg>Publish to gallery</summary>
      <p>Review the draft and submit it with your GitHub account. The issue will show your username and model publicly. Closing it removes the listing, but shared copies still work.</p>
      <a id="submit-link" href="#" class="btn primary" target="_blank" rel="noopener noreferrer">Open GitHub draft<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ExternalLink"/></svg></a>
    </details>
    <p class="hint">Anyone with the code can read the model’s labels, settings and weights. Photos stay private.</p>
  </div>
</dialog>
<dialog id="gallery" aria-labelledby="gallery-title">
  <div class="dialog-head"><h2 id="gallery-title">Gallery</h2><button class="icon-btn close" aria-label="Close"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg></button></div>
  <div class="dialog-body stack">
    <p class="hint">These models come from the community. Their predictions may be inaccurate.</p>
    <div id="gallery-list" class="stack" role="status"></div>
    <a class="inline-link" id="issues-link" target="_blank" rel="noopener noreferrer">View on GitHub<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#ExternalLink"/></svg></a>
  </div>
</dialog>
<dialog id="score-info" aria-labelledby="info-title">
  <div class="dialog-head"><h2 id="info-title">Prediction details</h2><button class="icon-btn close" aria-label="Close"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg></button></div>
  <div class="dialog-body stack">
    <h3 id="score-result"></h3>
    <dl id="class-scores" hidden></dl>
    <p id="how"></p>
    <p id="sample-note" class="hint"></p>
    <p>TensorQR crops the center of your photo to a square and reduces it to 32 × 32 pixels. Even an unrelated photo can match a label.</p>
    <a id="attribution" class="inline-link" href="playground.html"></a>
  </div>
</dialog>
<dialog id="help" aria-labelledby="help-title">
  <div class="dialog-head"><h2 id="help-title">How it works</h2><button class="icon-btn close" aria-label="Close"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg></button></div>
  <div class="dialog-body stack">
    <figure class="technical-video">
      <video controls playsinline muted preload="none" poster="assets/tensorqr-technical.jpg" src="assets/tensorqr-technical.mp4" aria-labelledby="video-title"></video>
      <figcaption><span id="video-title">From QR code to prediction · 45 s</span><a href="assets/tensorqr-technical.mp4" download>Save MP4</a></figcaption>
    </figure>
    <p>Models for the main TensorQR app fit in 80 bytes or less, including labels, settings and trained weights. Your browser classifies photos locally. Crack and Hex bolt use small convolutional neural networks (CNNs). The other built-in models use color, edges and texture.</p>
    <p><strong>Offline use.</strong> <span data-offline-status role="status">Preparing this browser for offline use…</span> For a device without internet, <a href="offline.html" download="TensorQR.html">download the offline reader</a> and transfer the HTML file.</p>
    <p><strong>Try a model.</strong> Select ${isSamplesPage ? 'a sample photo' : 'Start camera'} or choose Open photo. The 32 × 32 preview shows the model input. Tap the score for details or the model name to switch models.</p>
    <p><strong>Single target.</strong> Scores above the threshold count as a match. Turn on Maybe to flag scores between two thresholds.</p>
    <p><strong>Four classes.</strong> The label with the highest score wins. Try Food &amp; drink, then tap the score to compare all four labels.</p>
    <p><strong>Switch by QR.</strong> ${isSamplesPage ? 'Choose Camera, then Start camera.' : 'Choose Start camera.'} Point it at a TensorQR model code to switch automatically. For a saved QR image, choose Open photo. For text, choose More (…) → Paste code.</p>
    <p><strong>Sample photos.</strong> Try the selected model on 16 photos without camera access. Switching between Camera and Sample photos keeps your model and Maybe setting.</p>
    <p><strong><a href="research.html">Research</a>.</strong> Compare accuracy across QR sizes and try the experimental models in the Research reader.</p>
    <p><strong><a href="embedded.html">Embedded</a>.</strong> Compare Cortex-M4F Flash usage, estimated RAM and test accuracy for Food &amp; drink, <a href="embedded.html#banana">Banana</a>, <a href="embedded.html#crack">Crack</a> and <a href="embedded.html#bolt">Hex bolt</a>. Try the experimental QR codes in the Embedded reader.</p>
    <p><strong><a href="playground.html">Playground</a>.</strong> Scan a model QR code with your phone or select Try model to test it on this device.</p>
    <p><strong>Create QR.</strong> Choose More (…) → Create QR. Load an example or enter your labels and trained weights. Model data fits a V5-M code or smaller and scans offline in TensorQR. Web link adds the app address for phone cameras and may need a larger QR. To publish online, choose Web link → Publish to gallery.</p>
    <details class="qr-format" hidden></details>
    <p class="hint">This browser can store up to 30 models. TensorQR never saves your photos.</p>
  </div>
</dialog>
<dialog id="saved" aria-labelledby="saved-title">
  <div class="dialog-head"><h2 id="saved-title">Saved models</h2><button class="icon-btn close" aria-label="Close"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#X"/></svg></button></div>
  <div class="dialog-body stack"><p class="hint">Removing a model here keeps shared codes and links working.</p><div id="saved-list"></div></div>
</dialog>
<div id="toast" role="status" hidden></div>
`);
