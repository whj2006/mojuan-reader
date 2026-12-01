import { createServer } from "node:http";
import { Readable } from "node:stream";
import worker from "./dist/server/index.js";

const args = process.argv.slice(2);
const portIndex = args.indexOf("--port");
const port = Number(process.env.PORT ?? (portIndex >= 0 ? args[portIndex + 1] : 3000));
createServer(async (req, res) => {
  try {
    const result = await worker.fetch(new Request(new URL(req.url, "http://localhost"), { method: req.method }));
    res.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) Readable.fromWeb(result.body).pipe(res);
    else res.end();
  } catch {
    res.writeHead(500).end();
  }
}).listen(port, "0.0.0.0");
