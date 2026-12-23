#!/bin/bash
# Stops and removes the RezPointMCP agent (and any older "AppleMCP" install).
set -euo pipefail
LABEL="com.rezpointmcp.agent"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
rm -rf "$HOME/Library/Application Support/RezPointMCP"  # includes RezPoint Helper.app
# Forget the permissions macOS gave RezPoint Helper.
tccutil reset All xyz.rezpoint.helper >/dev/null 2>&1 || true
# Older installs used the previous name.
launchctl bootout "gui/$(id -u)/com.applemcp.agent" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.applemcp.agent.plist"
rm -rf "$HOME/Library/Application Support/AppleMCP"
echo "✓ RezPointMCP agent removed."
echo "If you added checklists, you can also delete RezPoint Checklist in the Shortcuts app."
