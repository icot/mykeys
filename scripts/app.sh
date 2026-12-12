#!/bin/sh
# Builds the MyKeys wrapper app (which embeds the Safari extension) and opens
# it once so Safari registers the new extension build.
set -eu
cd "$(dirname "$0")/.."
xcodebuild -project xcode/MyKeys/MyKeys.xcodeproj -scheme MyKeys -configuration Debug \
  -derivedDataPath build/xcode build -quiet
open build/xcode/Build/Products/Debug/MyKeys.app
