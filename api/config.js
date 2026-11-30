// On Vercel only the page is served here, the line itself runs on a separate server.
export function GET() {
    return Response.json({ socket: process.env.WS_URL ?? null }, { headers: { 'cache-control': 'no-store' } });
}
