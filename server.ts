import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/api';
import { attachMultiplayerWebSocketServer, roomManager } from './server/multiplayer';

const app = createApiApp({
  listRooms: (filters) => roomManager.listRooms(filters),
  createRoom: (params) => roomManager.createCustomRoom(params),
});
const server = http.createServer(app);
attachMultiplayerWebSocketServer(server);
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Oyeku Killzone 0 (Irete Labs · OSE Engine) listening on http://localhost:${PORT}`);
  });
}

startServer();

