import { setTimeout as wait } from 'node:timers/promises';
import { buildRoute } from './src/routes.js';
import { enrichTerrain } from './terrain-profile.mjs';

// Demo providers are only for occasional, explicit requests in a local game.
// For public traffic configure your own Photon and OSRM base URLs.
const photon = (process.env.PHOTON_URL || 'https://photon.komoot.io').replace(/\/+$/, '');
const osrm = (process.env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
const agent = process.env.MAP_USER_AGENT || 'ApexRide/1.0 (local motorcycle game, user-selected routes)';
const cache = new Map();
let nextRequest = 0;
let active = false;

class MapError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

async function query(url, service) {
  const cached = cache.get(url);
  if (cached?.expires > Date.now()) return cached.data;
  // handleMap serialises lookups across all players. Share a 1 req/s budget.
  await wait(Math.max(0, nextRequest - Date.now()));
  nextRequest = Date.now() + 1100;
  let data;
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': agent, Accept: 'application/json' },
      signal: AbortSignal.timeout(7500),
    });
    if (response.status === 429) {
      nextRequest = Date.now() + 60000;
      throw new MapError('Map requests are paused. Try again in a minute or import GPX.', 429);
    }
    if (response.status === 400 && service === 'Routing') {
      throw new MapError('No connected road found. Choose two points closer to a public road.');
    }
    if (!response.ok) throw new Error();
    data = await response.json();
  } catch (error) {
    if (error instanceof MapError) throw error;
    throw new MapError(service + ' is unavailable. Try a built-in ride or import GPX.', 502);
  }
  if (cache.size >= 100) cache.delete(cache.keys().next().value);
  cache.set(url, { data, expires: Date.now() + 3600000 });
  return data;
}

function parsePlace(input) {
  const name = input?.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 128 || /[<>\u0000-\u001f]/.test(name)) {
    throw new MapError('Enter two public places or coordinates as latitude, longitude.');
  }
  if (!/^[+\-\d.,\s]+$/.test(name)) return { name };
  const parts = name.split(/\s*,\s*|\s+/);
  const [lat, lon] = parts.map(Number);
  if (parts.length !== 2 || parts.includes('') || !Number.isFinite(lat + lon)
    || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new MapError('Use latitude, longitude in decimal degrees, for example 32.25363, 77.18901.');
  }
  return { name, xy: [lon, lat] };
}

async function locate(place, near) {
  if (place.xy) return place.xy;
  const params = new URLSearchParams({ q: place.name, limit: '1', lang: 'en' });
  if (near) {
    params.set('lon', near[0]);
    params.set('lat', near[1]);
  }
  const data = await query(photon + '/api/?' + params, 'Place search');
  const pos = data?.features?.[0]?.geometry?.coordinates;
  if (pos?.length !== 2 || !pos.every(Number.isFinite) || Math.abs(pos[0]) > 180 || Math.abs(pos[1]) > 90) {
    throw new MapError('Place not found. Include a town and country or use decimal coordinates.');
  }
  return pos;
}

async function resolveRoad(start, end) {
  const a = await locate(start, end.xy);
  const b = await locate(end, a);
  const dx = ((b[0] - a[0] + 540) % 360 - 180) * Math.cos((a[1] + b[1]) * Math.PI / 360);
  if (Math.hypot(dx, b[1] - a[1]) * 111195 > 33000) {
    throw new MapError('Places are too far apart. Choose a route under 30 km, or add a town to each name.');
  }
  const coords = [a, b].map(p => p.map(v => v.toFixed(6)).join(',')).join(';');
  const data = await query(osrm + '/route/v1/driving/' + coords
    + '?overview=full&geometries=geojson&steps=false&radiuses=1500;1500', 'Routing');
  const gps = data?.routes?.[0]?.geometry?.coordinates;
  if (data?.code !== 'Ok' || !Array.isArray(gps)) {
    throw new MapError('No connected road found. Choose two points closer to a public road.');
  }
  const name = [start, end].map(p => p.name.split(',')[0].slice(0, 36)).join(' → ');
  try {
    const route=buildRoute('custom',name,gps);
    route.terrain='plains';
    return await enrichTerrain(route,gps);
  } catch (error) {
    throw new MapError(error.message);
  }
}

async function resolveDestination(input) {
  const place=parsePlace(input)
  if(place.xy)throw new MapError('Enter a town or landmark name.')
  const xy=await locate(place)
  // Pick a short approach to the destination. Routing determines the actual
  // connected road, and alternate approaches cover coastlines and valleys.
  const latScale=Math.cos(xy[1]*Math.PI/180)
  for(const [dx,dy] of [[-.018,-.018],[.018,-.018],[0,.026]]) {
    const start={name:'Nearby',xy:[xy[0]+dx/Math.max(.1,latScale),xy[1]+dy]}
    try {
      const route=await resolveRoad(start,{...place,xy})
      route.name=place.name.split(',')[0].slice(0,48)+' · Scenic ride'
      return route
    } catch(error) {
      if(!(error instanceof MapError)||error.status>=500||error.status===429)throw error
    }
  }
  throw new MapError('No nearby connected road found. Try a nearby town or landmark.')
}

export async function handleMap(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  if (url.pathname !== '/api/route') return send(404, { error: 'Unknown endpoint.' });
  if (req.method !== 'GET') return send(405, { error: 'Use GET to find a route.' });
  if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Use the in-game route picker.' });
  if (active || nextRequest - Date.now() > 2000) {
    return send(429, { error: 'Map search is busy. Try again in a moment.' });
  }
  active = true;
  try {
    if(url.searchParams.has('destination')) {
      send(200,await resolveDestination(url.searchParams.get('destination')))
      return
    }
    const from = parsePlace(url.searchParams.get('from'));
    const to = parsePlace(url.searchParams.get('to'));
    if (from.name.toLowerCase() === to.name.toLowerCase()) throw new MapError('Choose two different places.');
    send(200, await resolveRoad(from, to));
  } catch (error) {
    if (error instanceof MapError) send(error.status, { error: error.message });
    else send(500, { error: 'Road search failed. Try a saved ride or GPX.' });
  } finally {
    active = false;
  }
}
