# SavieClip for Chrome

A small toolbar button. On a video in Google Drive, Dropbox or a direct `.mp4`/`.mov`/`.webm` link, it opens
SavieClip with that link filled in, so you can make clips without downloading and re-uploading the file.
Right-click a link or a video and choose **Make clips with SavieClip** to do the same.

## YouTube

YouTube doesn't allow other apps to download videos, even from the owner's channel, so SavieClip doesn't. On a
YouTube page the button explains the one extra step instead and opens the video in **YouTube Studio**, which has a
**Download** button (⋮ next to Save) for your own uploads. Upload that file, or put it in Google Drive and use the
button there.

## Try it

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and pick this `extension` folder.
3. If your SavieClip isn't at `https://savieclip.netlify.app`, open the extension's **Settings** and enter its address.

## Files

| File | What it does |
| --- | --- |
| `classify.js` | Decides whether a link can be imported, is YouTube, or neither. Keep in step with `web/src/lib/import-link.ts`. |
| `popup.*` | The toolbar popup. |
| `background.js` | The right-click menu. |
| `options.*` | The SavieClip address. |
| `scripts/make_icons.py` | Draws `icons/*.png`. |
| `scripts/package.sh` | Builds `savieclip-extension.zip` for the Chrome Web Store. |

Tests: `node --test extension/classify.test.mjs`.

The extension asks only for `activeTab` (to read the current tab's address when you press the button),
`contextMenus` and `storage` (for the SavieClip address). It sends nothing anywhere itself: it opens a SavieClip tab.
