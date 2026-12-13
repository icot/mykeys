// The keymap applied before the user's text. Surfingkeys default keys.
export const DEFAULT_KEYMAP = `
# Scroll
map j scrollDown
map k scrollUp
map h scrollLeft
map l scrollRight
map d scrollHalfDown
map u scrollHalfUp
map gg scrollTop
map G scrollBottom
map 0 scrollLeftmost
map $ scrollRightmost
map cs cycleScrollTarget

# Page
map S historyBack
map D historyForward
map r reload
map yy copyUrl

# Link hints
map f hintOpen
map F hintOpenNewTab
map C hintOpenBackgroundTab
map yf hintCopyLink
map i hintInput
map gi focusFirstInput

# Tabs
map E tabPrevious
map R tabNext
map x tabClose
map X tabReopen
map t tabSwitcher
map go openUrlCurrentTab
map T openUrlNewTab

# Find and visual mode
map / find
map n findNext
map N findPrevious
map v visualMode

# Other
map ? help
map <Alt-i> passThrough
map <Alt-s> toggleSite
`;
