<div align="center">
  <img width="720" src="assets/banner.svg" alt="alone">

  <p><b>A website that only one person in the world can be on at a time.</b></p>

  <a href="https://alone.maximjsx.com"><img src="https://img.shields.io/badge/visit-alone.maximjsx.com-ffb44a?style=flat&labelColor=0b0b0c" alt="alone.maximjsx.com"></a>
  <img src="https://img.shields.io/badge/node-20%2B-ffb44a?style=flat&logo=nodedotjs&logoColor=white&labelColor=0b0b0c" alt="Node 20+">
  <img src="https://img.shields.io/badge/license-MIT-ffb44a?style=flat&labelColor=0b0b0c" alt="MIT">
</div>

Everybody else waits in a live line. When it is your turn the tab beeps and you have 15 seconds to go inside. Then you get 60 seconds alone, the note the last person left, and one chance to leave a note for whoever comes next.

## How it works

```mermaid
sequenceDiagram
    participant You
    participant Server
    participant Next as Next in line
    You->>Server: get in line
    Server-->>You: position, wait, who is inside
    Server-->>You: ready (15 s to claim)
    You->>Server: claim
    Server-->>You: the last note, 60 s
    You->>Server: your note
    Server-->>Next: ready
```

One Node process holds the line in memory and talks to every browser over a WebSocket. A closed tab gives up its spot, and a visitor who does not claim within 15 seconds is skipped. Links in notes are replaced with `[link]`, and a `data/blocklist.txt` (one word per line) rejects notes outright. Every note is kept in `data/notes.ndjson`.

## Run it

```bash
npm install
npm start
```

Then open `http://localhost:8080`.

| Variable | Default | |
|---|---|---|
| `PORT` | `8080` | |
| `TURN_SECONDS` | `60` | time inside |
| `CLAIM_SECONDS` | `15` | time to claim a turn |
| `MAX_PER_IP` | `2` | open connections per address |
| `TRUST_PROXY` | `false` | read the address from `X-Forwarded-For`, set it behind a reverse proxy |
| `DATA_DIR` | `./data` | counter, last note, archive, blocklist |

## Deploy

The line has to live in one long-running process, so the server runs on a VPS, Railway or Fly.io:

```bash
docker build -t alone .
docker run -d -p 8080:8080 -v alone-data:/data -e TRUST_PROXY=true alone
```

Put a reverse proxy with TLS in front, for example Caddy:

```
alone.maximjsx.com {
    reverse_proxy localhost:8080
}
```

Caddy passes WebSocket upgrades through on its own.

The page can also stay on Vercel while the line runs elsewhere: set `WS_URL` (for example `wss://example.com/ws`) and the page connects there.

<div align="center"><sub>MIT | made by <a href="https://github.com/maximjsx">maximjsx</a></sub></div>
