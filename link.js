// Talks to the board. Commands: "lamp:on" on <topic>/cmd. Board reports "lamp:3,fan:0" or "offline" on <topic>/state.
/* global mqtt */
export class BoardLink {
  constructor({ url, topic, onStatus, onState }) {
    this.topic = topic;
    this.onStatus = onStatus;
    this.net = false;
    this.board = false;
    this.replies = []; // how long the board took to answer, last 10
    this.client = mqtt.connect(url, { queueQoSZero: false, reconnectPeriod: 2000, keepalive: 20 });
    this.client.on('connect', () => { this.net = true; this.askedAt = null; this.client.subscribe(`${topic}/state`); this.report(); });
    this.client.on('close', () => { this.net = false; this.board = false; this.report(); });
    this.client.on('error', () => {});
    this.client.on('message', (_t, payload) => {
      const text = payload.toString();
      this.board = text !== 'offline';
      this.report();
      if (this.board && this.askedAt) {
        this.replies = [...this.replies.slice(-9), performance.now() - this.askedAt];
        this.askedAt = null;
      }
      if (this.board) {
        onState(Object.fromEntries(text.split(',').map((p) => p.split(':')).map(([k, v]) => [k, Number(v)])));
      }
    });
  }

  report() { this.onStatus(!this.net ? 'no-net' : this.board ? 'ready' : 'no-board'); }

  send(deviceId, action) {
    if (!this.net) return false;
    this.client.publish(`${this.topic}/cmd`, `${deviceId}:${action}`);
    this.askedAt ||= performance.now();
    return this.board;
  }

  // The board answers every message with its state, so this times it without changing anything.
  ping() {
    if (this.askedAt && performance.now() - this.askedAt > 5000) {
      this.replies = [...this.replies.slice(-9), Infinity]; // lost
      this.askedAt = null;
    }
    if (!this.askedAt) this.send('ping', '1');
  }
}
