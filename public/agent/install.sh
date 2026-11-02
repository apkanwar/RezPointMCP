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

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/osascript</string>
    <string>-l</string>
    <string>JavaScript</string>
    <string>$DIR/rezpointmcp-agent.js</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>15</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/agent.log</string>
  <key>StandardErrorPath</key><string>$DIR/agent.log</string>
</dict>
</plist>
PLIST

# Replace any install under the previous name ("AppleMCP").
launchctl bootout "gui/$(id -u)/com.applemcp.agent" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.applemcp.agent.plist"
rm -rf "$HOME/Library/Application Support/AppleMCP"

# Start fresh log, (re)load the agent.
: > "$DIR/agent.log"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "✓ Agent installed and running."
echo
echo "macOS will now ask whether \"osascript\" may control Calendar, Reminders and Notes."
echo "Click OK on each prompt. If you miss one, enable it under"
echo "System Settings → Privacy & Security → Automation → osascript."
echo "It also asks for full access to Reminders, which repeating reminders need"
echo "(System Settings → Privacy & Security → Reminders → osascript)."
echo
echo "Logs:      tail -f \"$DIR/agent.log\""
echo "Uninstall: curl -fsSL $SERVER/agent/uninstall.sh | bash"
