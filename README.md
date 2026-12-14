# MyKeys

Keyboard-only browsing for Safari, modelled on the Firefox extension
Surfingkeys: scroll, follow links through hint labels, switch tabs, find text
and select it without the mouse. The tab switcher (`t`, and the toolbar popup)
is ported from altMx.

## Build and install

Requirements: Xcode, Node 23.6 or later (tests run TypeScript directly).
`make` with no target lists all targets.

```sh
make run           # npm ci if needed → bundle → xcodebuild (Debug) → open MyKeys.app
```

Then in Safari:

1. Safari › Settings › Extensions: enable **MyKeys**.
2. In the same pane, set "Edit websites" (or the per-site permission) to
   **Always Allow on Every Website**. Without it the content script only runs
   on sites you approve one by one.

After changing code, run `make run` again and reload open pages to get the new
content script.

For daily use, `make install` builds a Release app, copies it to
`~/Applications/MyKeys.app` (`INSTALL_DIR=...` to change) and opens it once.
Run `make clean` afterwards so Safari does not also find the Debug copy in
`build/`; Safari loads the extension from whichever app was registered, and
deleting that app removes the extension.

Signing is manual: the Makefile passes the Apple Development certificate from
the login keychain and team `4R2MAFWN93` to `xcodebuild`, so no Xcode account
or provisioning profile is involved. Override with
`make app TEAM=... IDENTITY="..."`. The Xcode project
(`xcode/MyKeys/MyKeys.xcodeproj/project.xcproj`) has the same settings for
builds started from Xcode. `make verify` checks the signatures. If Safari lists
the extension as unsigned, enable Develop › Developer Settings › Allow unsigned
extensions.

## Keys

Press `?` on any page for the current list. Defaults:

| Keys | Action |
|---|---|
| `j` `k` `h` `l` | Scroll down / up / left / right |
| `d` `u` | Scroll half a page down / up |
| `gg` `G` `0` `$` | Top / bottom / leftmost / rightmost |
| `cs` | Switch which scrollable element is scrolled |
| `S` `D` | Back / forward |
| `r` | Reload |
| `yy` | Copy the page URL |
| `f` | Click a link or button (hint labels) |
| `F` / `C` | Open a link in a new tab / background tab |
| `yf` | Copy a link URL |
| `i` / `gi` | Focus an input (hints) / the first input |
| `E` `R` | Previous / next tab |
| `x` / `X` | Close tab / reopen closed tab |
| `t` | Fuzzy tab switcher; also opens URLs and searches (below) |
| `T` | Tab switcher with `%` typed: open a URL or search in a new tab |
| `go` | Open a URL or search in this tab |
| `/` `n` `N` | Find, next match, previous match |
| `v` | Caret / visual selection mode (`y` copies) |
| `Alt-i` | Send keys to the page until `Esc` |
| `Alt-s` | Turn MyKeys off / on for this site |

A count before a key repeats it: `5j`, `3R`.

`Cmd-.` (or the toolbar button) opens the tab switcher as a popup. That works
on pages where MyKeys' keys can't run, such as the Start page.

In the tab switcher, Enter switches to the selected tab. When no tab matches
the text, the list shows one row instead, "Open <url>" or "Search <text>", and
Enter opens it in a new tab. A query that starts with `%` (`%example.com`,
`% two words`) lists only that row, so it opens the text even when a tab
matches. `T` opens the switcher with `% ` already typed; delete the `%` to
search tabs instead. Text without spaces that looks like a host (`example.com`,
`localhost:3000`, an IP address) or has a scheme opens as a URL; anything else
goes to `searchEngine`.

Ctrl-R in the tab switcher lists tabs closed since Safari started instead of
open tabs, newest first, with the same fuzzy matching; Enter reopens the
selected one in its old window and position. Ctrl-R again goes back to open
tabs. The list keeps the last 500 closed pages (`set closedTabsMax`, 0 to
5000), one entry per URL, and is the same list `X` reopens from.

## Changing keys

Safari › Settings › Extensions › MyKeys › Settings opens the options page. Its
text is applied on top of the defaults, line by line:

```
map J tabNext               # keys, then a command name (the page lists them)
map <Ctrl-d> scrollHalfDown # <Ctrl-x> <Alt-x> <Shift-Tab> <Esc> <Enter> <Space>
unmap x
unmapAll                    # start from an empty keymap
set scrollStep 100
set smoothScroll false
set hintChars asdfghjkl
set searchEngine https://duckduckgo.com/?q=%s
set blurAutofocus false     # keep inputs that pages focus on load
set closedTabsMax 1000      # closed tabs kept for X and Ctrl-R (0 to 5000)
set theme light             # auto (default), light or dark
set dark.accent #bb9af7     # one color of one theme, as a hex value
```

Lines with errors are reported with their line number and skipped. Open tabs
pick up saved changes without a reload.

### Colors

The tab switcher, help, find bar, status and toasts have a light and a dark
palette. With `set theme auto`, the default, they follow the macOS appearance
and switch when it changes, including while the tab switcher is open. `set
theme light` or `set theme dark` keeps one palette.

`set light.<color> <hex>` and `set dark.<color> <hex>` change one color of one
palette. The options page lists the colors in effect with their names: `bg`,
`fg`, `muted`, `border`, `panel`, `selection`, `accent`, `match`, `current`,
`caret` and `shadow`. Values are `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`.
Hint labels and find highlights keep the same colors in both palettes, since
they sit on top of the page.

## Development

```sh
make build          # bundle src/ into extension/dist/
make watch          # rebuild on change
make typecheck
make test           # unit tests (node --test)
make e2e            # loads content.js, popup and options pages in Playwright's WebKit
make check          # typecheck + test + e2e
make app            # build and sign the app without opening it (CONFIG=Release for release)
make serve          # test/fixtures/page.html on http://localhost:8000 for trying keys in Safari
make xcode          # open the Xcode project
make icons          # render assets/*.svg into the extension and app icon PNGs
make clean          # remove extension/dist and build/
```

The end-to-end tests need WebKit for Playwright once: `make e2e-setup`.
`V=1` shows full `xcodebuild` output.

Layout:

```
assets/             icon sources: icon.svg (app and extension), toolbar.svg (template)
extension/          manifest, popup.html, options.html, icons/; dist/ is generated
src/content/        content script: keys, modes, scroll, hints, find, visual, omnibar
src/background/     service worker: tab operations, MRU order, closed-tab stack
src/shared/         keymap parser, key notation, commands, fuzzy matcher, tab switcher view
src/popup/          toolbar popup
src/options/        options page
test/               unit tests; test/e2e/ and test/fixtures/ for the WebKit tests
scripts/            render-icons.ts (make icons)
xcode/              Xcode wrapper app generated by safari-web-extension-packager
```

## Limits

- No keys on Safari's Start page, Safari's own pages, other extensions' pages
  or `file://` URLs. Safari doesn't run content scripts there; `Cmd-.` (the
  tab-switcher popup) still works. MyKeys' own settings page loads the content
  script itself, so its keys work there.
- Cmd-key combinations can't be bound; Safari keeps them.
- No move-tab commands (Safari has no `tabs.move`), and the omnibar has no
  bookmarks or history (no `bookmarks` / `history` APIs).
- Without a `sessions` API, `X` reopens the closed tab's URL but not its
  back/forward history. Safari's own Cmd-Shift-T keeps it.
- No hints inside cross-origin iframes.
