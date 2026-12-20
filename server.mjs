import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer as httpServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { RaceSession } from './src/race-session.js';
import {validWeather} from './src/weather-presets.js';
import { withWebAnalytics } from './web-analytics.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const dist = resolve(root, 'dist');
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const riderColors = ['#ff4827','#d6ff39','#36bafc','#f1f2ec','#b093ff','#ffae13'];
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.avif': 'image/avif', '.hdr': 'application/octet-stream',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};

async function staticFile(req, res, path) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  const name = decodeURIComponent(path === '/' ? 'index.html' : path.slice(1));
  const file = resolve(dist, name);
  if (!file.startsWith(dist + sep) || /[\\:\0]/.test(name)) return res.writeHead(404).end();
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return res.writeHead(404).end('File not found');
  if (name === 'index.html') {
    const html = withWebAnalytics(await readFile(file, 'utf8'), process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN);
    res.writeHead(200, {
      'Content-Type': mime['.html'],
      'Content-Length': Buffer.byteLength(html),
      'Cache-Control': 'no-cache',
    });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  res.writeHead(200, {
    'Content-Type': mime[extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

function iceServers() {
  const servers = [{ urls: process.env.STUN_URL || 'stun:stun.l.google.com:19302' }];
  const urls = (process.env.TURN_URLS || process.env.TURN_URL || '')
    .split(',').map(s => s.trim()).filter(s => /^turns?:/.test(s));
  const { TURN_USERNAME: username, TURN_CREDENTIAL: credential } = process.env;
  if (urls.length && username && credential) servers.push({ urls, username, credential });
  return servers;
}

const bounded = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
function label(value, length) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, length);
}

function checkSettings(settings) {
  const { mode, route } = settings || {};
  const points = route?.points;
  if (!['race', 'ride'].includes(mode) || !Array.isArray(points)
    || points.length < 2 || points.length > 1000) return null;
  let distance = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], prev = points[i - 1];
    if (!Array.isArray(p) || p.length !== 3 || !p.every(n => bounded(n, -25e6, 25e6))) return null;
    if (prev) distance += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
  }
  if (!bounded(distance, 1, 1e6)) return null;
  const safeRoute = { id: label(route.id, 80), name: label(route.name, 96), points };
  if (route.source) safeRoute.source = label(route.source, 120);
  if(['plains','hills'].includes(route.terrain))safeRoute.terrain=route.terrain;
  if (Number.isFinite(route.distance)) safeRoute.distance = distance;
  return { distance, settings: { mode, route: safeRoute, weather:validWeather(settings.weather) } };
}

function checkState(state, distance) {
  const { s, d, speed, lean } = state || {};
  if (!bounded(s, -100, distance * 1.2 + 100) || !bounded(d, -300, 300)
    || !bounded(speed, -100, 200) || !bounded(lean, -7, 7)) return null;
  return {s,d,speed,lean,
    ...(state.dir===-1||state.dir===1?{dir:state.dir}:{}),
    ...(bounded(state.fall,0,2.8)?{fall:state.fall,fallSide:state.fallSide===-1?-1:1}:{})};
}

function send(ws, data) {
  if (ws?.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > 2e6) return ws.terminate();
  if (data.type === 'state' && ws.bufferedAmount > 128e3) return;
  ws.send(JSON.stringify(data));
}

function attachRooms(server, { countdownMs, graceMs }) {
  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    // Only claim /ws, leaving Vite's separate hot-reload socket intact.
    if (req.url?.split('?')[0] !== '/ws') return;
    if (req.headers.origin) {
      try {
        if (new URL(req.headers.origin).host !== req.headers.host) return socket.destroy();
      } catch { return socket.destroy(); }
    }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws));
  });

  function destroyRoom(room) {
    clearTimeout(room.timer);
    for (const player of room.players.values()) clearTimeout(player.expiry);
    rooms.delete(room.code);
  }

  function publish(room) {
    const { code, host, settings, phase, startAt, results } = room;
    const players = [...room.players.values()].map(({ id, name, color, voice, ws, state }) =>
      ({ id, name, color, voice, connected: !!ws, state }));
    const snapshot = { code, host, settings, phase, startAt, results, players };
    for (const p of room.players.values()) {
      send(p.ws, { type: 'room', room: snapshot, me: p.id, now: Date.now() });
    }
  }

  function checkFinished(room) {
    if (room.phase !== 'running' || room.settings.mode !== 'race') return;
    const online = [...room.players.values()].filter(p => p.ws);
    if (online.length && online.every(p => room.results.some(r => r.id === p.id))) {
      room.phase = 'finished';
    }
  }

  function remove(room, player, permanent) {
    player.ws = null;
    player.voice = false;
    if (permanent) {
      room.players.delete(player.id);
      room.race?.players.delete(player.id);
      if (!room.players.size) return destroyRoom(room);
    } else {
      player.expiry = setTimeout(() => remove(room, player, true), graceMs);
      player.expiry.unref();
    }
    if (room.host === player.id) room.host = [...room.players.values()].find(p => p.ws)?.id ?? null;
    checkFinished(room);
    publish(room);
  }

  function setPhase(room, start) {
    clearTimeout(room.timer);
    room.results = [];
    for (const p of room.players.values()) p.state = null;
    room.phase = start ? 'countdown' : 'lobby';
    room.startAt = start ? Date.now() + countdownMs : null;
    room.race = start
      ? new RaceSession(room.settings.route,[...room.players.keys()],room.startAt,room.settings.mode,room.settings.weather) : null;
    room.lastFrame = 0;
    room.publishedResults=0;
    if (start) {
      room.timer = setTimeout(() => {
        room.phase = 'running';
        publish(room);
      }, countdownMs);
      room.timer.unref();
    }
    publish(room);
  }

  wss.on('connection', ws => {
    let room, player, burst = 0, since = Date.now();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    // ws starts the close handshake itself on invalid frames (including 1009).
    ws.on('error', () => { if (ws.readyState === WebSocket.OPEN) ws.terminate(); });
    const error = message => send(ws, { type: 'error', message });
    const timeout = setTimeout(() => ws.close(1008, 'Join a room first'), 10000);
    timeout.unref();
    ws.on('close', () => {
      clearTimeout(timeout);
      if (player?.ws === ws) remove(room, player, false);
    });

    ws.on('message', (data, binary) => {
      if (Date.now() - since >= 1000) { since = Date.now(); burst = 0; }
      if (binary || ++burst > 180) return ws.close(1008, 'Unsupported message or rate');
      let m;
      try { m = JSON.parse(data.toString()); }
      catch { return error('Invalid message.'); }
      if (typeof m?.type !== 'string') return error('Invalid message.');
      if (m.type === 'ping' && Number.isFinite(m.sent)) {
        return send(ws, { type: 'pong', sent: m.sent, now: Date.now() });
      }
      if (!player) {
        if (!['create', 'join', 'resume'].includes(m.type)) return error('Join a room first.');
        let target;
        if (m.type === 'create') {
          const checked = checkSettings(m.settings);
          if (!checked) return error('Select a valid route of 2 to 1,000 points.');
          let code;
          do {
            code = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('');
          } while (rooms.has(code));
          target = { ...checked, code, players: new Map(), results: [], phase: 'lobby', startAt: null };
        } else {
          target = rooms.get(label(m.code, 16).toUpperCase());
          if (!target) return error('Room not found. Check the code or create a new room.');
          if(m.type==='join' && target.settings.mode==='race' && target.phase!=='lobby')
            return error('This race has started. Join the next lobby.');
        }
        if (m.type === 'resume') {
          const prior = target.players.get(m.id);
          if (!prior || prior.token !== m.token) return error('Session expired. Rejoin with the room code.');
          clearTimeout(prior.expiry);
          prior.ws?.close(1000, 'Session resumed');
          player = prior;
          player.voice = false;
        } else {
          if (target.players.size >= 6) return error('That room is full (6 riders).');
          const name = label(m.profile?.name, 24);
          let color = m.profile?.color;
          if (!name || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
            return error('Choose a rider name and bike color.');
          }
          const used=new Set([...target.players.values()].map(p=>p.color.toLowerCase()));
          if(used.has(color.toLowerCase()))color=riderColors.find(c=>!used.has(c))||color;
          player = { id: randomUUID(), token: randomBytes(24).toString('hex'), name, color,
            voice: false, state: null, lastSent: 0 };
          target.players.set(player.id, player);
          if(target.phase!=='lobby'&&target.settings.mode==='ride')target.race?.join(player.id);
        }
        clearTimeout(timeout);
        room = target;
        rooms.set(room.code, room);
        player.ws = ws;
        room.host ??= player.id;
        send(ws, { type: 'welcome', code: room.code, id: player.id, token: player.token, iceServers: iceServers() });
        publish(room);
        return;
      }
      if (player.ws !== ws) return;
      switch (m.type) {
        case 'input':
          if(room.phase==='running')room.race?.input(player.id,m.controls);
          break;
        case 'reverse':
          if(room.phase==='running')room.race?.reverse(player.id);
          break;
        case 'leave':
          remove(room, player, true);
          ws.close(1000);
          break;
        case 'start':
        case 'lobby':
          if (room.host !== player.id) return error('Only the host can do that.');
          if (m.type === 'start' && !['lobby', 'finished'].includes(room.phase)) return;
          setPhase(room, m.type === 'start');
          break;
        case 'state': {
          if(room.race) return;
          if (room.phase !== 'running' || room.results.some(r => r.id === player.id)) return;
          const state = checkState(m.state, room.distance);
          if (!state) return;
          player.state = state;
          const now = Date.now();
          if (now - player.lastSent < 28) return;
          player.lastSent = now;
          for (const p of room.players.values()) {
            if (p !== player) send(p.ws, { type: 'state', id: player.id, state });
          }
          break;
        }
        case 'finish':
          if(room.race) return;
          if (room.settings.mode !== 'race' || room.phase !== 'running'
            || room.results.some(r => r.id === player.id)) return;
          // The client samples a smooth spline, while the server measures the route polyline.
          if (!player.state || player.state.s < room.distance * 0.93) return error('Reach the finish line first.');
          room.results.push({ id: player.id, time: Math.max(0, Date.now() - room.startAt) });
          checkFinished(room);
          publish(room);
          break;
        case 'voice':
          if (typeof m.enabled !== 'boolean' || player.voice === m.enabled) return;
          player.voice = m.enabled;
          publish(room);
          break;
        case 'signal': {
          const other = room.players.get(m.to);
          if (!player.voice || !other?.voice || other === player || data.length > 32768) return;
          const { description, candidate } = m;
          if (['offer', 'answer'].includes(description?.type) && typeof description.sdp === 'string') {
            send(other.ws, { type: 'signal', id: player.id, description });
          } else if (typeof candidate?.candidate === 'string') {
            send(other.ws, { type: 'signal', id: player.id, candidate });
          }
          break;
        }
        default: error('Unknown action.');
      }
    });
  });
  const physics=setInterval(()=>{
    const now=Date.now();
    for(const room of rooms.values()){
      if(!room.race||room.phase!=='running')continue;
      room.race.step(now);
      for(const p of room.players.values()){
        const state=room.race.state(p.id);
        if(!state)continue;
        p.state=state;
        if(room.settings.mode==='race'&&state.done&&!room.results.some(r=>r.id===p.id))
          room.results.push({id:p.id,time:state.time});
      }
      checkFinished(room);
      if(now-room.lastFrame>=50){
        room.lastFrame=now;
        for(const p of room.players.values()){
          send(p.ws,{type:'raceFrame',states:[...room.players.keys()].map(id=>({id,state:room.race.state(id)}))});
        }
      }
      if(room.phase==='finished')publish(room);
      else if(room.results.length!==(room.publishedResults||0)){
        room.publishedResults=room.results.length;publish(room);
      }
    }
  }, 11);
  physics.unref();
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN) { ws.alive = false; ws.ping(); }
    }
  }, 12000);
  heartbeat.unref();
  server.on('close', () => {
    clearInterval(physics);
    clearInterval(heartbeat);
    for (const room of rooms.values()) destroyRoom(room);
    wss.close();
  });
}

export async function createServer({ production = false, countdownMs = 3000, graceMs = 20000 } = {}) {
  let vite;
  const server = httpServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path.startsWith('/api/')) {
        const { handleMap } = await import('./map.mjs');
        await handleMap(req, res);
      } else if (production) {
        await staticFile(req, res, path);
      } else {
        vite.middlewares(req, res, () => res.writeHead(404).end());
      }
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end('Request failed');
    }
  });
  if (!production) {
    // Vite already allows localhost and IP addresses. Set VITE_ALLOWED_HOSTS to
    // a comma-separated list of additional trusted hostnames for a dev proxy.
    const allowedHosts = (process.env.VITE_ALLOWED_HOSTS || '').split(',').map(s => s.trim()).filter(Boolean);
    vite = await (await import('vite')).createServer({
      root, server: { middlewareMode: true, hmr: { server, path: '/__vite_hmr' }, allowedHosts },
    });
    server.on('close', () => vite.close());
  }
  attachRooms(server, { countdownMs, graceMs });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const production = process.argv.includes('--production');
  const server = await createServer({ production });
  const port = Number(process.env.PORT || 5173);
  server.listen(port, '0.0.0.0', () => console.log('Ride listening on http://localhost:' + server.address().port));
}
