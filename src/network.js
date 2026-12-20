// The room socket carries rider state and WebRTC signaling. Audio goes between
// consenting riders, and the microphone is released on disconnect or leave.
export class Network {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.peers = new Map();
    this.muted = new Set();
    this.room = this.me = this.socket = null;
    this.voiceRequest = 0;
  }

  get connected() { return this.socket?.readyState === 1 && !!this.me; }
  get voiceEnabled() { return !!this.stream; }

  create(profile, settings) { this._connect({ type: 'create', profile, settings }); }
  join(code, profile) { this._connect({ type: 'join', code: code.trim().toUpperCase(), profile }); }
  start() { this._send({ type: 'start' }); }
  lobby() { this._send({ type: 'lobby' }); }
  reverse() { this._send({type:'reverse'}); }
  input(controls) {
    const now=performance.now();
    if(now-this.lastSent<45)return false;
    this.lastSent=now;
    this._send({type:'input',controls});
    return true;
  }

  leave() {
    const joined = !!this.me;
    this._reset();
    if (joined) this.onEvent({ type: 'left', message: '' });
  }

  sendState({ s, d, speed, lean, dir, fall, fallSide }) {
    if (!this.room || this.room.phase !== 'running') return;
    this.lastState = { s, d, speed, lean, dir, fall:fall||0, fallSide:fallSide||1 };
    const now = performance.now();
    if (now - this.lastSent < 48 || this.socket?.bufferedAmount > 64 * 1024) return;
    this.lastSent = now;
    this._send({ type: 'state', state: this.lastState });
  }

  finish() {
    if (this.room?.phase !== 'running' || this.room.settings.mode !== 'race') return;
    // Flush the final position even if the previous frame hit the rate limit.
    this.finishPending = true;
    if (this.lastState) this._send({ type: 'state', state: this.lastState });
    this._send({ type: 'finish' });
  }

  _send(data) {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(data));
  }

  _reset() {
    clearTimeout(this.retry);
    clearTimeout(this.timeout);
    clearInterval(this.pings);
    this._send({ type: 'leave' });
    const ws = this.socket;
    this.socket = null;
    ws?.close();
    this._stopVoice(false);
    this.room = this.me = this.session = this.lastState = this.raceEpoch = null;
    this.muted.clear();
    this.lastSent = -Infinity;
    this.finishPending = false;
    this.attempts = 0;
  }

  _connect(request) {
    if (request.type !== 'resume') this._reset();
    const endpoint = new URL('/ws', location.href);
    endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = this.socket = new WebSocket(endpoint);
    this.bestRTT = Infinity;
    this.clockOffset = 0;
    this.timeout = setTimeout(() => ws.close(), 6000);
    ws.onopen = () => {
      if (this.socket !== ws) return;
      const ping = () => this._send({ type: 'ping', sent: Date.now() });
      ping();
      this._send(request);
      this.pings = setInterval(ping, 10000);
    };
    ws.onmessage = event => {
      if (this.socket !== ws) return;
      const data = JSON.parse(event.data);
      switch (data.type) {
        case 'pong': {
          const now = Date.now(), rtt = now - data.sent;
          if (rtt < this.bestRTT) {
            this.bestRTT = rtt;
            this.clockOffset = data.sent + rtt / 2 - data.now;
          }
          break;
        }
        case 'welcome':
          this.session = { type: 'resume', code: data.code, id: data.id, token: data.token };
          this.iceServers = data.iceServers;
          break;
        case 'room': {
          clearTimeout(this.timeout);
          const resumed = this.attempts > 0;
          this.attempts = 0;
          this.me = data.me;
          this.room = data.room;
          if (this.raceEpoch !== this.room.startAt) {
            this.raceEpoch = this.room.startAt;
            this.lastState = null;
            this.lastSent = -Infinity;
            this.finishPending = false;
          }
          if (this.raceEpoch) this.room.startAt = Math.round(this.raceEpoch + this.clockOffset);
          if (this.room.results.some(result => result.id === this.me)) this.finishPending = false;
          if (resumed && this.finishPending) this.finish();
          this._syncPeers();
          this.onEvent({ type: 'room', room: this.room, me: this.me, resumed });
          break;
        }
        case 'state':
          this.onEvent(data);
          break;
        case 'raceFrame':
          this.onEvent(data);
          break;
        case 'signal':
          this._signal(data);
          break;
        case 'error': {
          const expired = this.attempts > 0;
          if (!this.me || expired) this._reset();
          this.onEvent({ type: expired ? 'left' : 'error', message: data.message });
          break;
        }
      }
    };
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = null;
      clearTimeout(this.timeout);
      clearInterval(this.pings);
      this._stopVoice(false);
      if (this.session && this.attempts < 5) {
        const delay = 400 * 2 ** this.attempts++;
        this.retry = setTimeout(() => this._connect(this.session), delay);
      } else {
        const type = this.me ? 'left' : 'error';
        this._reset();
        this.onEvent({ type, message: 'Could not reach the room server. Check your connection and try again.' });
      }
    };
  }

  async toggleVoice() {
    if (this.stream || this.asking) {
      this._stopVoice(true);
      return false;
    }
    if (!this.connected) return this._voice('Join a room before enabling voice.');
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia || !globalThis.RTCPeerConnection) {
      return this._voice('Voice requires HTTPS or localhost and a browser with microphone support.');
    }
    this.asking = true;
    const request = ++this.voiceRequest;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (request !== this.voiceRequest || !this.connected) {
        for (const track of stream.getTracks()) track.stop();
        return false;
      }
      this.stream = stream;
      for (const track of stream.getAudioTracks()) {
        track.onended = () => { if (this.stream === stream) this._stopVoice(true); };
      }
      this._send({ type: 'voice', enabled: true });
      return this._voice();
    } catch {
      if (request === this.voiceRequest) return this._voice('Microphone unavailable. Check your browser permission.');
      return false;
    } finally {
      if (request === this.voiceRequest) this.asking = false;
    }
  }

  setMuted(id, muted) {
    if (muted) this.muted.add(id);
    else this.muted.delete(id);
    const peer = this.peers.get(id);
    if (peer) peer.audio.muted = !!muted;
  }

  _voice(message = '') {
    this.onEvent({ type: 'voice', enabled: !!this.stream, message });
    return !!this.stream;
  }

  _stopVoice(notify) {
    const active = !!this.stream || this.asking;
    this.voiceRequest++;
    this.asking = false;
    for (const id of this.peers.keys()) this._dropPeer(id);
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (notify) this._send({ type: 'voice', enabled: false });
    if (active) this._voice();
  }

  _dropPeer(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    peer.pc.close();
    peer.audio.pause();
    peer.audio.srcObject = null;
    document.removeEventListener('pointerdown', peer.play);
  }

  _syncPeers() {
    if (!this.stream) return;
    const enabled = this.room.players.some(p => p.id === this.me && p.voice);
    const others = this.room.players.filter(p => enabled && p.voice && p.connected && p.id !== this.me);
    for (const id of this.peers.keys()) {
      if (!others.some(p => p.id === id)) this._dropPeer(id);
    }
    for (const { id } of others) {
      if (this.peers.has(id)) continue;
      try {
        const pc = new RTCPeerConnection({ iceServers: this.iceServers });
        const audio = new Audio();
        audio.autoplay = true;
        audio.muted = this.muted.has(id);
        const peer = { pc, audio, candidates: [] };
        this.peers.set(id, peer);
        peer.play = () => audio.play().catch(() => {
          if (this.peers.get(id) === peer) document.addEventListener('pointerdown', peer.play, { once: true });
        });
        pc.ontrack = ({ streams }) => {
          if (this.peers.get(id) !== peer) return;
          audio.srcObject = streams[0];
          peer.play();
        };
        pc.onicecandidate = ({ candidate }) => {
          if (candidate && this.peers.get(id) === peer) this._send({ type: 'signal', to: id, candidate });
        };
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' && this.peers.get(id) === peer) {
            this._dropPeer(id);
            this._voice('Voice connection failed. Try reconnecting voice or check the TURN relay.');
          }
        };
        for (const track of this.stream.getAudioTracks()) pc.addTrack(track, this.stream);
        // Exactly one offerer per pair, even when both riders enable voice together.
        if (this.me < id) this._describe(id, peer);
      } catch {
        this._dropPeer(id);
        this._voice('Could not start a voice connection.');
      }
    }
  }

  async _describe(id, peer) {
    try {
      await peer.pc.setLocalDescription();
      if (this.peers.get(id) === peer) {
        this._send({ type: 'signal', to: id, description: peer.pc.localDescription });
      }
    } catch {
      if (this.peers.get(id) === peer) this._voice('Voice negotiation failed. Try reconnecting voice.');
    }
  }

  async _signal({ id, description, candidate }) {
    const peer = this.peers.get(id);
    if (!peer) return;
    const { pc, candidates } = peer;
    try {
      if (description) {
        await pc.setRemoteDescription(description);
        for (const queued of candidates.splice(0)) await pc.addIceCandidate(queued);
        if (description.type === 'offer') await this._describe(id, peer);
      } else if (candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(candidate);
        else if (candidates.length < 64) candidates.push(candidate);
      }
    } catch {
      if (this.peers.get(id) === peer) this._voice('Voice connection failed. Try reconnecting voice.');
    }
  }
}
