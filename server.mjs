import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import {WebSocketServer, WebSocket} from 'ws';

const html = readFileSync(new URL('./dist/index.html', import.meta.url), 'utf8')
  .replace('<head>', '<head><meta name="gravipoulpe-lan" content="1">');
const server = createServer((req, res) => {
  if (!['/', '/index.html'].includes(req.url.split('?')[0])) return res.writeHead(404).end();
  res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(html);
});
const rooms = new Map();
const sockets = new WebSocketServer({noServer:true, maxPayload:16384});
server.on('upgrade', (req, socket, head) => {
  if (req.headers.origin !== 'http://' + req.headers.host || !/^\/gp-[a-z0-9]{4,8}$/.test(req.url)) return socket.destroy();
  const group = rooms.get(req.url) || new Set();
  if (group.size >= 10) return socket.destroy();
  sockets.handleUpgrade(req, socket, head, client => {
    rooms.set(req.url, group);
    group.add(client);
    function relay(data) {
      for (const other of group) {
        if (other !== client && other.readyState === WebSocket.OPEN && other.bufferedAmount < 65536) other.send(data);
      }
    }
    let peer, count = 0;
    const interval = setInterval(() => { count = 0; }, 1000);
    client.on('error', () => client.terminate());
    client.on('message', raw => {
      if (++count > 100) return client.terminate();
      let d;
      try { d = JSON.parse(raw.toString()); } catch { return client.terminate(); }
      if (typeof d?.peer !== 'string' || d.peer.length > 100 || !['hello','state','bye'].includes(d.type)) return;
      peer ??= d.peer;
      if (peer === d.peer) relay(JSON.stringify(d));
    });
    client.on('close', () => {
      clearInterval(interval);
      group.delete(client);
      if (peer) relay(JSON.stringify({type:'bye',peer}));
      if (!group.size) rooms.delete(req.url);
    });
  });
});
const port = Number(process.env.PORT || 4173);
server.listen(port, '0.0.0.0', () => {
  for (const ip of Object.values(networkInterfaces()).flat()) {
    if (ip.family === 'IPv4') console.log('GRAVIPOULPE  http://' + ip.address + ':' + server.address().port);
  }
});
