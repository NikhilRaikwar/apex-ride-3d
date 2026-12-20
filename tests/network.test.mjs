import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createServer } from '../server.mjs';
import { Network } from '../src/network.js';

const profile = { name: 'Ravi', color: '#dd6600' };
const settings = { mode: 'race', route: { id: 'pass', name: 'Hill pass', points: [[0, 0, 0], [0, 0, -100]] } };
const state = { s: 100, d: -0.5, speed: 12.5, lean: 0.1 };

function mailbox() {
  const messages = [];
  async function next(type, matches = () => true) {
    const until = Date.now() + 12000;
    while (Date.now() < until) {
      const i = messages.findIndex(m => m.type === type && matches(m));
      if (i >= 0) return messages.splice(i, 1)[0];
      await delay(5);
    }
    assert.fail('Missing ' + type + '. Received: ' + JSON.stringify(messages));
  }
  return { messages, next, phase: phase => next('room', m => m.room.phase === phase) };
}

async function fixture(t) {
  const server = await createServer({ production: true, countdownMs: 80, graceMs: 2200 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  const sockets = [], networks = [];
  globalThis.location = new URL('http://' + host);
  t.after(async () => {
    for (const client of networks) client.leave();
    for (const ws of sockets) ws.terminate();
    delete globalThis.location;
    await new Promise(resolve => server.close(resolve));
  });
  const connect = async first => {
    const ws = new WebSocket('ws://' + host + '/ws');
    const box = mailbox();
    sockets.push(ws);
    ws.on('message', data => box.messages.push(JSON.parse(data)));
    await once(ws, 'open');
    const send = data => ws.send(JSON.stringify(data));
    if (first) send(first);
    return { ...box, send, ws };
  };
  const browser = () => {
    const box = mailbox();
    const client = new Network(event => box.messages.push(event));
    networks.push(client);
    return { ...box, client };
  };
  return { browser, connect };
}

test('browser clients race on the shared clock with host controls and lobby reset', async t => {
  const { browser } = await fixture(t);
  const a = browser(), b = browser();
  a.client.create(profile, {...settings,route:{...settings.route,points:[[0,0,0],[0,0,-20]]}});
  const { room, me } = await a.phase('lobby');
  assert.match(room.code, /^[A-Z2-9]{5}$/);
  assert.equal(room.host, me);
  assert.equal(room.settings.mode,'race');
  b.client.join(' ' + room.code.toLowerCase() + ' ', { ...profile, name: 'Uma' });
  const { me: guest } = await b.phase('lobby');
  b.client.start();
  assert.match((await b.next('error')).message, /host/);
  a.client.start();
  const [startA, startB] = await Promise.all([a.phase('countdown'), b.phase('countdown')]);
  assert.ok(Math.abs(startA.room.startAt - startB.room.startAt) < 75);
  await Promise.all([a.phase('running'), b.phase('running')]);
  b.client.input({gas:true});
  const first = await a.next('room', m => m.room.results.length === 1);
  assert.equal(first.room.results[0].id, guest);
  assert.equal(first.room.phase, 'running');
  a.client.input({gas:true});
  const { room: done } = await b.phase('finished');
  assert.deepEqual(done.results.map(r => r.id), [guest, me]);
  assert.ok(done.results[0].time >= 0 && done.results[0].time <= done.results[1].time);
  a.client.lobby();
  const reset = await b.phase('lobby');
  assert.deepEqual(reset.room.results, []);
  assert.equal(reset.room.startAt, null);
  assert.ok(reset.room.players.every(p => p.state === null));
  a.client.leave();
  assert.equal((await b.next('room', m => m.room.host === guest)).room.players.length, 1);
});

test('solo starts, late join and automatic reconnect preserve progress and migrate host', async t => {
  const { browser } = await fixture(t);
  const a = browser(), b = browser();
  a.client.create(profile, { ...settings, mode: 'ride' });
  const { room, me } = await a.phase('lobby');
  a.client.start();
  await a.phase('running');
  a.client.input({gas:true,steer:0});
  const frame=await a.next('raceFrame',m=>m.states.some(p=>p.id===me&&p.state?.s>12));
  b.client.join(room.code, { ...profile, name: 'Sam' });
  const joined = await b.phase('running');
  const progress=joined.room.players.find(p => p.id === me).state.s;
  assert.ok(progress>=frame.states.find(p=>p.id===me).state.s);
  a.client.socket.close();
  const dropped = await b.next('room', m => m.room.host === joined.me);
  assert.equal(dropped.room.players.find(p => p.id === me).connected, false);
  const restored = await a.next('room', m => m.resumed);
  assert.equal(restored.me, me);
  assert.equal(restored.room.host, joined.me);
  assert.equal(restored.room.players.length, 2);
  assert.ok(restored.room.players.find(p => p.id === me).state.s>=progress);
  assert.equal(await a.client.toggleVoice(), false);
  assert.match((await a.next('voice')).message, /HTTPS/);
});

test('room and identity validation, capped seats and private signaling between opted-in riders', async t => {
  const { connect } = await fixture(t);
  const a = await connect({ type: 'create', settings, profile });
  const { code, id } = await a.next('welcome');
  const b = await connect({ type: 'resume', code, id, token: 'wrong' });
  assert.match((await b.next('error')).message, /expired/);
  b.send({ type: 'join', code, profile: { name: 'bad', color: 'red' } });
  assert.match((await b.next('error')).message, /color/);
  b.send({ type: 'join', code, profile });
  const other = await b.next('welcome');
  assert.notEqual(other.id, id);
  a.send({ type: 'voice', enabled: true });
  await b.next('room', m => m.room.players.some(p => p.voice));
  const signal = { type: 'signal', to: other.id, description: { type: 'offer', sdp: 'offer' } };
  a.send(signal);
  a.send({ type: 'ping', sent: 1 });
  await a.next('pong');
  b.send({ type: 'voice', enabled: true });
  await a.next('room', m => m.room.players.every(p => p.voice));
  a.send({ ...signal, description: { type: 'offer', sdp: 'accepted' } });
  const received = await b.next('signal');
  assert.equal(received.id, id);
  assert.equal(received.description.sdp, 'accepted');
  for (let i = 2; i < 6; i++) {
    const c = await connect({ type: 'join', code, profile });
    const snapshot = (await c.phase('lobby')).room;
    assert.equal(snapshot.players.length, i + 1);
    assert.ok(snapshot.players.every(p => !('token' in p)));
  }
  const full = await connect({ type: 'join', code, profile });
  assert.match((await full.next('error')).message, /full/);
});

test('rejects malformed routes and oversized frames, ignores invalid rider positions', async t => {
  const { connect } = await fixture(t);
  const a = await connect();
  for (const points of [[[0, 0, 0]], [[0, 'NaN', 0], [1, 2, 3]], Array(1001).fill([0, 0, 0])]) {
    a.send({ type: 'create', profile, settings: { mode: 'race', route: { points } } });
    assert.match((await a.next('error')).message, /route/);
  }
  a.send({ type: 'create', profile, settings });
  await a.phase('lobby');
  a.send({ type: 'start' });
  await a.phase('running');
  a.send({ type: 'state', state: { ...state, speed: 'bad' } });
  a.send({ type: 'finish' });
  a.send({ type: 'ping', sent: 1 });
  await a.next('pong');
  a.send({type:'input',controls:{gas:true}});
  assert.equal((await a.phase('finished')).room.results.length, 1);
  const closed = once(a.ws, 'close');
  a.ws.send('x'.repeat(132000));
  const [code] = await closed;
  assert.equal(code, 1009);
});
