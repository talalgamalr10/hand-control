// Finds the hands in the camera picture, on whichever of the phone's two engines is faster.
import { HandLandmarker } from './vendor/vision_bundle.mjs';

const WARM_UP = 6;     // the first frames are always slow
const SAMPLE = 15;
const SLOW_MS = 50;    // above this it is worth trying the other engine
const MEMORY = 'hand-engine';

const recall = () => { try { return localStorage.getItem(MEMORY); } catch { return null; } };
const remember = (engine) => { try { localStorage.setItem(MEMORY, engine); } catch { /* private mode */ } };

export class HandDetector {
  constructor({ wasm, model }) {
    this.fileset = {
      wasmLoaderPath: new URL('vendor/vision_wasm_internal.js', location.href).href,
      wasmBinaryPath: URL.createObjectURL(wasm),
    };
    this.model = model;
    this.ms = 0;
    this.frames = 0;
    this.stamp = 0;
    this.copy = document.createElement('canvas');
  }

  create(delegate) {
    return HandLandmarker.createFromOptions(this.fileset, {
      baseOptions: { modelAssetBuffer: this.model.slice(), delegate }, runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.6,
    });
  }

  async load() {
    const known = recall();
    this.settled = known !== null;
    this.engine = known === 'CPU' ? 'CPU' : 'GPU';
    try { this.landmarker = await this.create(this.engine); } catch {
      this.engine = this.engine === 'GPU' ? 'CPU' : 'GPU';
      this.landmarker = await this.create(this.engine);
      this.settled = true;
    }
  }

  // The CPU engine loses the second hand in small pictures when it reads the video directly, but not from a canvas.
  picture(video, engine) {
    if (engine === 'GPU') return video;
    const { copy } = this;
    if (copy.width !== video.videoWidth || copy.height !== video.videoHeight) {
      copy.width = video.videoWidth;
      copy.height = video.videoHeight;
    }
    copy.getContext('2d').drawImage(video, 0, 0);
    return copy;
  }

  // The landmarker breaks for good if time ever goes backwards.
  run(landmarker, engine, video) {
    this.stamp = Math.max(performance.now(), this.stamp + 1);
    const start = performance.now();
    const found = landmarker.detectForVideo(this.picture(video, engine), this.stamp);
    return { found, ms: performance.now() - start };
  }

  detect(video) {
    const { found, ms } = this.run(this.landmarker, this.engine, video);
    this.frames += 1;
    if (this.frames > WARM_UP) this.ms = this.ms ? this.ms * 0.9 + ms * 0.1 : ms;
    if (!this.settled && this.frames === WARM_UP + SAMPLE) {
      this.settled = true;
      if (this.ms > SLOW_MS) this.tryOther(video); else remember(this.engine);
    }
    return found;
  }

  async tryOther(video) {
    let other;
    try {
      other = await this.create('CPU');
      this.run(other, 'CPU', video);
      this.run(other, 'CPU', video);
      let total = 0;
      for (let i = 0; i < 4; i += 1) total += this.run(other, 'CPU', video).ms;
      if (total / 4 < this.ms) {
        [this.landmarker, other] = [other, this.landmarker];
        this.engine = 'CPU';
        this.ms = total / 4;
      }
      remember(this.engine);
    } catch (e) { console.warn(e); }
    other?.close();
  }
}
