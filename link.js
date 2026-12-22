// Talks to the board. Commands: "lamp:on" on <topic>/cmd. Board reports "lamp:3,fan:0" or "offline" on <topic>/state.
/* global mqtt */
export class BoardLink {
  constructor({ url, topic, onStatus, onState }) {
    this.topic = topic;
    this.onStatus = onStatus;
    this.net = false;
    this.board = false;
    this.client = mqtt.connect(url, { queueQoSZero: false, reconnectPeriod: 2000, keepalive: 20 });
    this.client.on('connect', () => { this.net = true; this.client.subscribe(`${topic}/state`); this.report(); });
    this.client.on('close', () => { this.net = false; this.board = false; this.report(); });
    this.client.on('error', () => {});
    this.client.on('message', (_t, payload) => {
      const text = payload.toString();
      this.board = text !== 'offline';
      this.report();
      if (this.board) {
        onState(Object.fromEntries(text.split(',').map((p) => p.split(':')).map(([k, v]) => [k, Number(v)])));
      }
    });
  }

  report() { this.onStatus(!this.net ? 'no-net' : this.board ? 'ready' : 'no-board'); }

  send(deviceId, action) {
    if (!this.net) return false;
    this.client.publish(`${this.topic}/cmd`, `${deviceId}:${action}`);
    return this.board;
  }
}
