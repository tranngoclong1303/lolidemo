import type { IncomingMessage, ServerResponse } from 'node:http';
import { getRequestListener } from '@hono/node-server';
import { app } from './app';

/** Trên Vercel không có máy chủ chạy liên tục: mỗi yêu cầu /api/* gọi hàm này, giao diện do Vercel tự phát. */
const listener = getRequestListener(app.fetch, { overrideGlobalObjects: false });
export default (req: IncomingMessage, res: ServerResponse) => listener(req, res);
