import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { WebSocketServer } from 'ws';
import { Chain } from './src/chain.js';
import { Room } from './src/room.js';

const PORT = Number(process.env.PORT ?? 8080);
const TURN_SECONDS = Number(process.env.TURN_SECONDS ?? 60);
const CLAIM_SECONDS = Number(process.env.CLAIM_SECONDS ?? 15);
const MAX_PER_IP = Number(process.env.MAX_PER_IP ?? 2);
const TRUST_PROXY = process.env.TRUST_PROXY === 'true';
const DATA = process.env.DATA_DIR ?? join(import.meta.dirname, 'data');

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.webmanifest': 'application/manifest+json',
};

const files = await loadPublic(join(import.meta.dirname, 'public'));
const chain = await Chain.open(DATA);
const room = new Room(chain, { turnMs: TURN_SECONDS * 1000, claimMs: CLAIM_SECONDS * 1000 });
const connections = new Map();

const server = createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/health') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ waiting: room.waiting, visitors: chain.visitors }));
        return;
    }
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file) {
        response.writeHead(404, { 'content-type': 'text/plain' });
        response.end('Not here. Nobody is.');
        return;
    }
    response.writeHead(200, {
        'content-type': file.type,
        'cache-control': file.type.startsWith('text/html') ? 'no-cache' : 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
    });
    response.end(file.body);
});

const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });

sockets.on('connection', (socket, request) => {
    const ip = addressOf(request);
    const open = connections.get(ip) ?? 0;
    if (open >= MAX_PER_IP) {
        socket.send(JSON.stringify({ t: 'busy' }));
        socket.close(1008, 'one spot per person');
        return;
    }
    connections.set(ip, open + 1);

    const visitor = {
        alive: true,
        send: message => socket.readyState === socket.OPEN && socket.send(JSON.stringify(message)),
        close: () => setTimeout(() => socket.close(1000), 250),
    };
    socket.on('pong', () => visitor.alive = true);
    socket.on('message', raw => {
        let message;
        try {
            message = JSON.parse(raw.toString());
        } catch {
            return;
        }
        if (message.t === 'claim') {
            room.claim(visitor);
        } else if (message.t === 'write') {
            room.write(visitor, message.text);
        }
    });
    socket.on('close', () => {
        room.leave(visitor);
        const left = (connections.get(ip) ?? 1) - 1;
        if (left > 0) {
            connections.set(ip, left);
        } else {
            connections.delete(ip);
        }
    });
    socket.visitor = visitor;
    room.join(visitor);
});

setInterval(() => {
    for (const socket of sockets.clients) {
        if (!socket.visitor?.alive) {
            socket.terminate();
            continue;
        }
        socket.visitor.alive = false;
        socket.ping();
    }
}, 30_000).unref();

server.listen(PORT, () => console.log(`alone is listening on :${PORT}`));

function addressOf(request) {
    const forwarded = request.headers['x-forwarded-for'];
    if (TRUST_PROXY && typeof forwarded === 'string') {
        return forwarded.split(',')[0].trim();
    }
    return request.socket.remoteAddress;
}

async function loadPublic(directory) {
    const files = new Map();
    for (const name of await readdir(directory)) {
        const type = TYPES[extname(name)];
        if (type) {
            files.set('/' + name, { type, body: await readFile(join(directory, name)) });
        }
    }
    return files;
}
