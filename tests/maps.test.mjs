import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoute, importGPX, routes } from '../src/routes.js';
import { handleMap } from '../map.mjs';

test('offline real road extracts have usable lengths, spacing and curvature', () => {
  assert.equal(routes[0].id, 'manali');
  assert.equal(routes.length, 4);
  for (const route of routes) {
    assert.match(route.source, /OpenStreetMap/);
    assert.ok(route.distance > 2500 && route.distance < 4500);
    assert.ok(route.points.length <= 1000);
    assert.deepEqual(route.points[0], [0, 0, 0]);
    let lastHeading;
    for (let i = 1; i < route.points.length; i++) {
      const [dx, dy, dz] = route.points[i].map((v, j) => v - route.points[i - 1][j]);
      const ds = Math.hypot(dx, dz);
      assert.ok(ds > 10 && ds < 13 && Math.abs(dy) < 0.12 * ds);
      const heading = Math.atan2(dx, dz);
      if (i > 1) assert.ok(Math.cos(heading - lastHeading) > 0.8);
      lastHeading = heading;
    }
  }
});

test('GPS normalisation handles dense samples, duplicates, elevation and antimeridian', () => {
  const samples = Array.from({ length: 25000 }, (_, i) => [i * 0.00001, 0, i * 0.02 + 100]);
  const r = buildRoute('gpx', 'Hill', [samples[0], ...samples], true);
  assert.equal(r.points.length, 1000);
  assert.match(r.source, /GPX elevation/);
  assert.deepEqual(r.points[0], [0, 0, 0]);
  assert.ok(r.points.at(-1)[0] > 27000);
  assert.equal(r.points.at(-1)[1], 499.98);
  const crossing = buildRoute('gpx', 'East', [[179.995, 2], [-179.999, 1.999]], true);
  assert.match(crossing.source, /Simulated/);
  assert.ok(crossing.points.at(-1)[0] > 600 && crossing.points.at(-1)[2] > 100);
});

test('invalid GPS data and unsafe GPX are rejected before rendering', async () => {
  for (const points of [[[0, 0], [0, 0.001]], [[0, 0], [0, 1]], [[NaN, -3], [0, 0]], [[0, 100], [1, 2]]]) {
    assert.throws(() => buildRoute('gpx', '', points, true));
  }
  await assert.rejects(importGPX({ size: 6e6 }), /5 MB/);
  await assert.rejects(importGPX({ text: async () => '<!DOCTYPE gpx><gpx\/>' }), /document type/);
});

async function request(from, to) {
  const url = '/api/route?' + new URLSearchParams({ from, to });
  const res = {
    writeHead(status) { this.status = status; },
    end(payload) { this.body = JSON.parse(payload); },
  };
  await handleMap({ url, headers: {}, method: 'GET' }, res);
  return res;
}

test('map endpoint validates input before calling providers', async () => {
  for (const pair of [['', 'town'], ['123,2', '1,4'], ['0,0', '1,1'], ['A', 'a']]) {
    const response = await request(...pair);
    assert.equal(response.status, 400);
    assert.ok(response.body.error);
  }
});

test('map endpoint supports mixed inputs, throttles upstream, and caches successful searches', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(options.headers['User-Agent']);
    calls.push({ time: Date.now(), url });
    if (url.includes('/api/?')) return Response.json({ features: [{ geometry: { coordinates: [77, 32] } }] });
    return Response.json({ code: 'Ok', routes: [{ geometry: { coordinates: [[77, 32], [77.01, 32]] } }] });
  });
  const pair = ['Town', '32,77.01'];
  const a = await request(...pair);
  const b = await request(...pair);
  assert.equal(a.status, 200);
  assert.deepEqual(a.body, b.body);
  assert.ok(a.body.distance > 900 && a.body.distance < 970);
  assert.equal(calls.length, 2);
  assert.ok(calls[1].time - calls[0].time >= 1000);
  assert.ok(calls[1].url.includes('77.000000,32.000000;77.010000,32.000000'));
});

test('a destination name produces a nearby ride without coordinates', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('/api/?')) return Response.json({features:[{geometry:{coordinates:[77,32]}}]});
    if (url.includes('/route/v1/')) return Response.json({
      code:'Ok',routes:[{geometry:{coordinates:[[76.98,31.98],[77,32]]}}]
    });
    return Response.json({elevation:[]});
  });
  const res={writeHead(status){this.status=status},end(body){this.body=JSON.parse(body)}};
  await handleMap({url:'/api/route?destination=Solang+Valley',headers:{},method:'GET'},res);
  assert.equal(res.status,200);
  assert.match(res.body.name,/Solang Valley/);
  assert.ok(res.body.points.length>2);
});
