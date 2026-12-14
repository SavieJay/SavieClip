import { appUrl, classify, importPage } from "./classify.js";

const main = document.getElementById("main");

function render(html) {
  main.innerHTML = html;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const app = await appUrl();
const result = classify(tab?.url ?? "");

if (result.kind === "import") {
  render(`
    <h1>Make clips from this video</h1>
    <p class="muted">SavieClip will copy it from ${esc(result.source)} and find the best moments. The file has to be shared as "Anyone with the link".</p>
    <a class="btn btn-primary" id="go" href="#">Make clips</a>`);
  document.getElementById("go").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: importPage(app, result.url) });
    window.close();
  });
} else if (result.kind === "youtube") {
  render(`
    <h1>YouTube videos need one extra step</h1>
    <p class="muted">YouTube doesn't let other apps download videos, even from your own channel. You can download your own in YouTube Studio:</p>
    <ol>
      <li>Open the video in Studio.</li>
      <li>Choose <strong>⋮</strong> next to Save, then <strong>Download</strong>.</li>
      <li>Upload the file to SavieClip, or put it in Google Drive and use this button there.</li>
    </ol>
    <a class="btn btn-primary" href="${esc(result.studio)}" target="_blank" rel="noopener">Open in YouTube Studio</a>
    <a class="btn btn-secondary" href="${esc(app)}/dashboard" target="_blank" rel="noopener">Upload to SavieClip</a>`);
} else {
  render(`
    <h1>Open a video first</h1>
    <p class="muted">${esc(result.hint ?? "Open a sermon or podcast video in Google Drive, Dropbox or a direct video link, then press this button.")}</p>
    <a class="btn btn-secondary" href="${esc(app)}/dashboard" target="_blank" rel="noopener">Upload a file instead</a>`);
}
