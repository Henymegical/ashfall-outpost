import { createServer } from './server.js';

const port = Number(process.env.OUTPOST_PORT ?? 2567);
const host = process.env.OUTPOST_HOST ?? '127.0.0.1';
const { server } = createServer({devCaveSpawn:process.argv.includes('--dev-cave-spawn')});
await server.listen(port, host);
console.log(`Ashfall Outpost слушает http://${host}:${port}`);
