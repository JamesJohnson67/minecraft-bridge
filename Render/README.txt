REDPANDA BRIDGE - RENDER

Deploy this folder as a Render Web Service.

Build command:
npm install

Start command:
npm start

Environment variable:
BRIDGE_TOKEN

Generate a long private token in Render.
Never publish it in GitHub or share it publicly.

Endpoints:
GET  /health
POST /api/event/bedrock
POST /api/event/education
GET  /api/poll/bedrock
GET  /api/poll/education
WS   /ws?edition=bedrock
WS   /ws?edition=education

HTTP requests require:
Authorization: Bearer YOUR_TOKEN

WebSocket requests also require the same Authorization header.

This is an in-memory prototype.
Messages are lost if the service restarts.
This service does not host Minecraft worlds.
