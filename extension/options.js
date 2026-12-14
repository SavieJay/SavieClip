import { appUrl, DEFAULT_APP } from "./classify.js";

const input = document.getElementById("app");
const status = document.getElementById("status");
input.value = await appUrl();

document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  let value;
  try {
    const url = new URL(input.value.trim() || DEFAULT_APP);
    if (!/^https?:$/.test(url.protocol)) throw new Error();
    value = url.origin;
  } catch {
    status.textContent = "That isn't a web address.";
    return;
  }
  await chrome.storage.sync.set({ app: value });
  input.value = value;
  status.textContent = "Saved.";
});
