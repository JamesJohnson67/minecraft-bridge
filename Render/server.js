const express = require("express");
const http = require("http");
const crypto = require("crypto");
const { WebSocketServer, WebSocket } = require("ws");

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

const PORT = Number(process.env.PORT || 10000);
const TOKEN = process.env.BRIDGE_TOKEN;

app.use(express.json({ limit: "16kb" }));
app.use(express.static("public"));

const queues = {
    bedrock: [],
    education: []
};

const clients = new Set();

function validEdition(value) {
    return value === "bedrock" || value === "education";
}

function authorised(req) {
    return Boolean(
        TOKEN &&
        req.get("authorization") === `Bearer ${TOKEN}`
    );
}

function validateMessage(input) {
    if (!input || typeof input !== "object") return null;

    if (input.type === "block") {
        if (!["place", "break"].includes(input.action)) return null;
        if (typeof input.blockId !== "string") return null;
        if (input.blockId.length > 100) return null;

        const p = input.position;

        if (!p || !["x", "y", "z"].every(
            key => Number.isInteger(p[key])
        )) return null;

        return {
            id: crypto.randomUUID(),
            type: "block",
            action: input.action,
            blockId: input.blockId,
            position: { x: p.x, y: p.y, z: p.z },
            at: Date.now()
        };
    }

    if (input.type === "player") {
        if (typeof input.name !== "string") return null;
        if (input.name.length > 32) return null;

        const p = input.position;

        if (!p || !["x", "y", "z"].every(
            key => Number.isFinite(p[key])
        )) return null;

        return {
            id: crypto.randomUUID(),
            type: "player",
            name: input.name,
            position: { x: p.x, y: p.y, z: p.z },
            at: Date.now()
        };
    }

    return null;
}

function relay(source, message) {
    const target = source === "bedrock" ? "education" : "bedrock";
    const packet = { ...message, source };

    queues[target].push(packet);

    if (queues[target].length > 2000) {
        queues[target].shift();
    }

    for (const client of clients) {
        if (
            client !== message.sender &&
            client.readyState === WebSocket.OPEN &&
            client.edition === target
        ) {
            client.send(JSON.stringify(packet));
        }
    }

    return target;
}

app.get("/health", (_req, res) => {
    res.json({
        ok: true,
        service: "RedPanda Bridge",
        connectedClients: clients.size
    });
});

app.post("/api/event/:edition", (req, res) => {
    if (!authorised(req)) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    const source = req.params.edition;

    if (!validEdition(source)) {
        return res.status(400).json({ error: "Invalid edition" });
    }

    const message = validateMessage(req.body);

    if (!message) {
        return res.status(400).json({ error: "Invalid event" });
    }

    const target = relay(source, message);

    res.json({
        accepted: true,
        destination: target,
        id: message.id
    });
});

app.get("/api/poll/:edition", (req, res) => {
    if (!authorised(req)) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    const edition = req.params.edition;

    if (!validEdition(edition)) {
        return res.status(400).json({ error: "Invalid edition" });
    }

    res.json({
        messages: queues[edition].splice(0, 100)
    });
});

wss.on("connection", (ws, req) => {
    const url = new URL(req.url, "http://localhost");
    const edition = url.searchParams.get("edition");

    if (
        !validEdition(edition) ||
        !TOKEN ||
        req.headers.authorization !== `Bearer ${TOKEN}`
    ) {
        ws.close(1008, "Authentication required");
        return;
    }

    ws.edition = edition;
    clients.add(ws);

    ws.send(JSON.stringify({
        type: "connected",
        edition
    }));

    ws.on("message", raw => {
        let input;

        try {
            input = JSON.parse(raw.toString());
        } catch {
            return;
        }

        const message = validateMessage(input);

        if (!message) return;

        const target = edition === "bedrock" ? "education" : "bedrock";
        const packet = { ...message, source: edition };

        queues[target].push(packet);

        if (queues[target].length > 2000) {
            queues[target].shift();
        }

        for (const client of clients) {
            if (
                client !== ws &&
                client.readyState === WebSocket.OPEN &&
                client.edition === target
            ) {
                client.send(JSON.stringify(packet));
            }
        }
    });

    ws.on("close", () => clients.delete(ws));
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(`RedPanda Bridge running on port ${PORT}`);
});
