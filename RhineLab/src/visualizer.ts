/**
 * Minimal spectrum analyser for the detail player.
 *
 * The AudioContext is shared; every rendered <audio> element gets its own
 * MediaElementSource, and the previous one is detached when the panel changes.
 */
export class SpectrumVisualizer {
  private context?: AudioContext;
  private analyser?: AnalyserNode;
  private source?: MediaElementAudioSourceNode;
  private element?: HTMLAudioElement;
  private canvas?: HTMLCanvasElement;
  private frame = 0;
  private data?: Uint8Array;
  private wave?: Uint8Array;
  private peak: number[] = [];
  style: "bars" | "wave" = "bars";
  sensitivity = 1;

  attach(element: HTMLAudioElement) {
    this.detach();
    this.element = element;
    try {
      this.context ??= new AudioContext();
      this.analyser ??= this.context.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.data ??= new Uint8Array(this.analyser.frequencyBinCount);
      this.wave ??= new Uint8Array(this.analyser.fftSize);
      this.source = this.context.createMediaElementSource(element);
      this.source.connect(this.analyser);
      this.analyser.connect(this.context.destination);
    } catch (error) {
      // Re-attaching the same element throws; sound keeps flowing natively.
      void error;
      this.source = undefined;
    }
  }

  detach() {
    this.stop();
    try {
      this.source?.disconnect();
    } catch {}
    this.source = undefined;
    this.element = undefined;
    this.canvas = undefined;
  }

  setCanvas(canvas: HTMLCanvasElement, enabled: boolean) {
    this.canvas = canvas;
    if (!enabled) {
      this.stop();
      this.clear();
      return;
    }
    this.resize(canvas);
    if (this.element && !this.element.paused) this.start();
    else this.clear();
  }

  resume() {
    void this.context?.resume().catch(() => {});
  }

  private resize(canvas: HTMLCanvasElement) {
    const ratio = Math.min(2, devicePixelRatio || 1);
    const width = canvas.clientWidth || 636;
    const height = canvas.clientHeight || 64;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }

  start() {
    if (this.frame) return;
    if (!this.canvas || !this.analyser) return;
    const tick = () => {
      this.draw();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  clear() {
    const canvas = this.canvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.drawGrid(ctx, canvas);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
    const ratio = canvas.width / (canvas.clientWidth || 636);
    ctx.strokeStyle = "rgba(90, 86, 76, 0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i <= 3; i++) {
      const y = (canvas.height / 4) * i;
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
    }
    ctx.stroke();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  private draw() {
    const canvas = this.canvas;
    const analyser = this.analyser;
    if (!canvas || !analyser || !this.data) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (canvas.width !== Math.round((canvas.clientWidth || 636) * Math.min(2, devicePixelRatio || 1))) {
      this.resize(canvas);
    }
    const ratio = canvas.width / (canvas.clientWidth || 636);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.drawGrid(ctx, canvas);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const width = canvas.clientWidth || 636;
    const height = canvas.clientHeight || 64;

    if (this.style === "wave" && this.wave) {
      analyser.getByteTimeDomainData(this.wave as Uint8Array<ArrayBuffer>);
      const width = canvas.clientWidth || 636;
      const height = canvas.clientHeight || 64;
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#946b3c";
      ctx.beginPath();
      for (let x = 0; x < width; x++) {
        const at = Math.min(this.wave.length - 1, Math.floor((x / width) * this.wave.length));
        const v = (this.wave[at] - 128) / 128;
        const y = height / 2 - v * (height / 2 - 2) * this.sensitivity;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = "rgba(90, 86, 76, 0.35)";
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      return;
    }
    analyser.getByteFrequencyData(this.data as Uint8Array<ArrayBuffer>);
    const bars = 48;
    const gap = 2;
    const barWidth = (width - gap * (bars - 1)) / bars;
    for (let i = 0; i < bars; i++) {
      const index = Math.floor(Math.pow(i / bars, 1.65) * (this.data.length * 0.72));
      const value = (this.data[index] / 255) * this.sensitivity;
      const target = Math.max(0, value);
      this.peak[i] = Math.max(target, (this.peak[i] ?? 0) * 0.92);
      const barHeight = Math.max(1.5, target * (height - 4));
      const x = i * (barWidth + gap);
      ctx.fillStyle = i % 6 === 0 ? "rgba(148, 107, 60, 0.92)" : "rgba(37, 40, 32, 0.82)";
      ctx.fillRect(x, height - barHeight, barWidth, barHeight);
      ctx.fillStyle = "rgba(148, 107, 60, 0.55)";
      ctx.fillRect(x, height - Math.max(barHeight, this.peak[i] * (height - 4)) - 1, barWidth, 1);
    }
  }
}
