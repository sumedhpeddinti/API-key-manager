#!/bin/bash

# API Manager Launcher Script
# This script starts the server and opens the browser automatically

echo "🚀 Starting API Manager..."

# Navigate to the project directory
cd "$(dirname "$0")"

# Kill any existing process on port 3000
pkill -f "node server.js" 2>/dev/null

# Wait a moment
sleep 1

# Start the server in the background
node server.js &

# Store the PID of the server
SERVER_PID=$!

echo "⏳ Waiting for server to start..."
sleep 2

# Try to open the browser
if command -v xdg-open &> /dev/null; then
    # Linux
    xdg-open http://localhost:3000 &
elif command -v open &> /dev/null; then
    # macOS
    open http://localhost:3000 &
elif command -v start &> /dev/null; then
    # Windows (Git Bash or similar)
    start http://localhost:3000 &
fi

echo "✅ API Manager is running at http://localhost:3000"
echo "📝 Press Ctrl+C in the terminal to stop the server"

# Keep the script running and handle Ctrl+C gracefully
trap "kill $SERVER_PID 2>/dev/null; echo ''; echo '🛑 API Manager stopped'; exit 0" INT TERM

# Wait for the server process
wait $SERVER_PID
