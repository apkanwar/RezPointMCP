#!/bin/bash
# Stops and removes the Apple MCP agent.
set -euo pipefail
LABEL="com.applemcp.agent"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
rm -rf "$HOME/Library/Application Support/AppleMCP"
echo "✓ Apple MCP agent removed."
