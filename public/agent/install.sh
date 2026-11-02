#!/bin/bash
# Installs the RezPointMCP agent as a per-user LaunchAgent.
# Usage: curl -fsSL <server>/agent/install.sh | bash -s -- <server-url> <agent-token>
set -euo pipefail

SERVER="${1:?usage: install.sh <server-url> <agent-token>}"
TOKEN="${2:?usage: install.sh <server-url> <agent-token>}"
SERVER="${SERVER%/}"
LABEL="com.rezpointmcp.agent"
DIR="$HOME/Library/Application Support/RezPointMCP"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
APP="$DIR/RezPoint Helper.app"
APP_ID="xyz.rezpoint.helper"
# Bump only when the launcher below changes: rebuilding the app makes macOS ask
# for its permissions again.
LAUNCHER_VERSION="1"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "The RezPointMCP agent only runs on macOS." >&2
  exit 1
fi
case "$TOKEN" in amag_*) ;; *) echo "That doesn't look like an agent token (should start with amag_)." >&2; exit 1 ;; esac

echo "→ Installing to $DIR"
mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
curl -fsSL "$SERVER/agent/rezpointmcp-agent.js" -o "$DIR/rezpointmcp-agent.js"

CONFIG_JSON="$(curl -fsSL "$SERVER/api/agent/config")"
umask 077
/usr/bin/osascript -l JavaScript -e '
function run(argv) {
  var c = JSON.parse(argv[0]);
  c.agent_token = argv[1];
  c.server_url = argv[2];
  return JSON.stringify(c, null, 2);
}' "$CONFIG_JSON" "$TOKEN" "$SERVER" > "$DIR/config.json"
chmod 600 "$DIR/config.json"

# The helper runs inside a small app so macOS can grant it Reminders access
# (needed for repeating reminders). The app only loads rezpointmcp-agent.js, so
# agent updates don't change the app or reset its permissions.
CURRENT="$(/usr/bin/plutil -extract RezPointLauncherVersion raw "$APP/Contents/Info.plist" 2>/dev/null || true)"
if [[ "$CURRENT" != "$LAUNCHER_VERSION" ]]; then
  echo "→ Building RezPoint Helper.app"
  rm -rf "$APP"
  LAUNCHER="$(mktemp -t rezpoint-launcher)"
  cat > "$LAUNCHER" <<'JS'
ObjC.import("Foundation");
function run() {
  var path = ObjC.unwrap($.NSHomeDirectory()) + "/Library/Application Support/RezPointMCP/rezpointmcp-agent.js";
  var src = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
  if (src.isNil()) throw new Error("Missing " + path + " - reinstall the RezPoint Mac helper");
  (0, eval)(ObjC.unwrap(src)); // defines main() globally
  return main();
}
JS
  /usr/bin/osacompile -l JavaScript -o "$APP" "$LAUNCHER"
  rm -f "$LAUNCHER"
  INFO="$APP/Contents/Info.plist"
  /usr/bin/plutil -replace CFBundleIdentifier -string "$APP_ID" "$INFO"
  /usr/bin/plutil -replace CFBundleName -string "RezPoint Helper" "$INFO"
  /usr/bin/plutil -replace CFBundleDisplayName -string "RezPoint Helper" "$INFO"
  /usr/bin/plutil -replace LSUIElement -bool YES "$INFO"
  /usr/bin/plutil -replace RezPointLauncherVersion -string "$LAUNCHER_VERSION" "$INFO"
  /usr/bin/plutil -replace NSRemindersUsageDescription -string "RezPoint adds and updates reminders that Claude creates for you, including repeating ones." "$INFO"
  /usr/bin/plutil -replace NSRemindersFullAccessUsageDescription -string "RezPoint adds and updates reminders that Claude creates for you, including repeating ones." "$INFO"
  /usr/bin/plutil -replace NSAppleEventsUsageDescription -string "RezPoint uses Calendar, Reminders and Notes to carry out what you ask Claude." "$INFO"
  /usr/bin/xattr -cr "$APP"
  /usr/bin/codesign --force --deep --sign - "$APP"
fi

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$APP/Contents/MacOS/applet</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>15</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/agent.err.log</string>
  <key>StandardErrorPath</key><string>$DIR/agent.err.log</string>
</dict>
</plist>
PLIST

# Replace any install under the previous name ("AppleMCP").
launchctl bootout "gui/$(id -u)/com.applemcp.agent" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.applemcp.agent.plist"
rm -rf "$HOME/Library/Application Support/AppleMCP"

# Start fresh log, (re)load the agent.
: > "$DIR/agent.log"
: > "$DIR/agent.err.log"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "✓ Agent installed and running."
echo
echo "macOS will now ask whether \"RezPoint Helper\" may control Calendar, Reminders"
echo "and Notes, and for full access to Reminders (for repeating reminders)."
echo "Click OK / Allow on each prompt. If you miss one, turn it on under"
echo "System Settings → Privacy & Security → Automation (and → Reminders) → RezPoint Helper."
echo
echo "Logs:      tail -f \"$DIR/agent.log\""
echo "Uninstall: curl -fsSL $SERVER/agent/uninstall.sh | bash"
