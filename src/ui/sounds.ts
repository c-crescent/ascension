import type { Cue } from './soundCues.ts';

/**
 * Plays the sound effects. There are none in the game itself: they come from the owner's private
 * storage (soundStore.ts), so for everyone else this never makes a sound.
 */

export const LEVELS = ['Off', 'Quiet', 'Normal', 'Loud'] as const;
export type Level = (typeof LEVELS)[number];
const LOUDNESS: Record<Level, number> = { Off: 0, Quiet: 0.3, Normal: 0.6, Loud: 1 };
const LEVEL_KEY = 'ascension-simulator-sound';
/** What M goes back to. */
const LAST_KEY = 'ascension-simulator-sound-on';

/** The files are equally loud. These should stay in the background. The longest name that fits counts. */
const SOFTER: Readonly<Record<string, number>> = { runes: 0.5, power: 0.5, discard: 0.8, 'row-card': 0.8, 'gem-fades': 0.6, 'event-helps': 0.5 };

/** A sound that could not start on time is left out after this many milliseconds. */
const TOO_LATE = 150;
/** Skipping lets a sound this short finish, in seconds. */
const SHORT = 1;
const FADE = 0.15;
/** How much a sound's pitch may differ from one time to the next. */
const VARIETY = 0.03;

interface Playing {
  name: string;
  source: AudioBufferSourceNode;
  volume: GainNode;
  /** In the context's own time, in seconds. */
  startsAt: number;
  keep: boolean;
}

/** What the player needs from the browser, so tests can stand in for it. */
export interface Speakers {
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  /** May only be asked for from a click or key press. */
  open(): AudioContext;
  decode(file: ArrayBuffer): Promise<AudioBuffer>;
  /** In milliseconds. */
  now(): number;
  random(): number;
}

const softness = (name: string): number => {
  const fits = Object.keys(SOFTER).filter((start) => name === start || name.startsWith(`${start}-`));
  return fits.length === 0 ? 1 : SOFTER[fits.toSorted((a, b) => b.length - a.length)[0]!]!;
};

/** "draw-2" is another version of "draw". */
export const soundOf = (file: string): string => file.replace(/-\d$/, '');

export class SoundPlayer {
  level: Level;
  private last: Level;
  private motion = true;
  private around: Speakers;
  private context: AudioContext | null = null;
  private output: AudioNode | null = null;
  private master: GainNode | null = null;
  /** By sound, then by file. */
  private files = new Map<string, Map<string, Blob>>();
  private decoded = new Map<Blob, Promise<AudioBuffer | null>>();
  /** Which version of a sound played last. */
  private turns = new Map<string, number>();
  private playing = new Set<Playing>();
  /** Goes up when everything is skipped, so that sounds still being prepared know. */
  private round = 0;
  /** Goes up when even the sounds to keep are dropped. */
  private stops = 0;
  private listeners = new Set<() => void>();

  constructor(around: Speakers) {
    this.around = around;
    this.last = this.read(LAST_KEY) ?? 'Normal';
    if (this.last === 'Off') this.last = 'Normal';
    this.level = this.read(LEVEL_KEY) ?? 'Normal';
  }

  /** Whether sounds can be heard now. With Animations Off, the game is silent. */
  get isOn(): boolean {
    return this.motion && this.level !== 'Off';
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setLevel(level: Level): void {
    this.level = level;
    this.write(LEVEL_KEY, level);
    if (level === 'Off') this.silence();
    else {
      this.last = level;
      this.write(LAST_KEY, level);
    }
    if (this.master) this.master.gain.value = LOUDNESS[level];
    this.tell();
  }

  /** Off, and back to the volume from before. */
  toggle(): void {
    if (this.motion) this.setLevel(this.level === 'Off' ? this.last : 'Off');
  }

  setMotion(on: boolean): void {
    this.motion = on;
    this.tell();
  }

  /** Adds a file, or takes them all away. */
  add(file: string, content: Blob): void {
    const sound = soundOf(file);
    if (!this.files.has(sound)) this.files.set(sound, new Map());
    this.files.get(sound)!.set(file, content);
    // Those of the Monsters are many and long, so they wait until they are needed.
    if (!sound.startsWith('defeat-')) void this.prepare(content);
  }
  clear(): void {
    this.silence();
    this.files.clear();
    this.decoded.clear();
  }

  /** Gets the sounds of these cards ready, because they may be defeated soon. */
  expect(cards: readonly string[]): void {
    for (const card of cards) for (const file of this.files.get(`defeat-${card}`)?.values() ?? []) void this.prepare(file);
  }

  /** Browsers allow sound only from a click or a key press on, and phones may stop it again after a call. */
  wake(): void {
    if (!this.isOn || this.files.size === 0) return;
    try {
      if (!this.context) {
        const context = this.around.open();
        this.master = context.createGain();
        this.master.gain.value = LOUDNESS[this.level];
        // Holds back the peaks of many sounds at once, which would crackle.
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        this.master.connect(limiter);
        limiter.connect(context.destination);
        this.output = this.master;
        this.context = context;
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    } catch {
      // No sound on this device. The game goes on.
    }
  }

  play(cues: readonly Cue[]): void {
    if (!this.isOn || !this.context || cues.length === 0) return;
    const { round, stops, context } = this;
    const begun = this.around.now();
    for (const cue of cues) {
      const versions = [...(this.files.get(cue.name)?.values() ?? [])];
      if (versions.length === 0) continue;
      const turn = ((this.turns.get(cue.name) ?? -1) + 1) % versions.length;
      this.turns.set(cue.name, turn);
      void Promise.all([this.prepare(versions[turn]!), context.state === 'running' ? null : context.resume()]).then(([sound]) => {
        if (!sound || !this.isOn || stops !== this.stops) return;
        const isSkipped = round !== this.round;
        const wait = isSkipped ? 0 : cue.at - (this.around.now() - begun);
        if ((isSkipped && !cue.keep) || wait < -TOO_LATE) return;
        this.start(cue, sound, Math.max(0, wait) / 1000);
      }).catch(() => {});
    }
  }

  private start({ name, keep = false }: Cue, sound: AudioBuffer, wait: number): void {
    const context = this.context!;
    const startsAt = context.currentTime + wait;
    // Monsters can be long. Only the newest is heard.
    if (name.startsWith('defeat-')) for (const one of this.playing) if (one.name.startsWith('defeat-') && one.startsAt < startsAt) this.fade(one, startsAt);
    const source = context.createBufferSource();
    source.buffer = sound;
    source.playbackRate.value = 1 + (this.around.random() * 2 - 1) * VARIETY;
    const volume = context.createGain();
    volume.gain.value = softness(name);
    source.connect(volume);
    volume.connect(this.output!);
    const one: Playing = { name, source, volume, startsAt, keep };
    this.playing.add(one);
    source.onended = () => {
      this.playing.delete(one);
      volume.disconnect();
    };
    source.start(startsAt);
  }

  private fade({ source, volume }: Playing, from: number): void {
    volume.gain.setValueAtTime(volume.gain.value, from);
    volume.gain.linearRampToValueAtTime(0, from + FADE);
    source.stop(from + FADE);
  }

  /** The player skips the animation: what has not begun is dropped, and what is long fades out. */
  skip(): void {
    this.round++;
    const now = this.context?.currentTime ?? 0;
    for (const one of [...this.playing]) {
      const isWaiting = one.startsAt > now;
      if (isWaiting) {
        this.drop(one);
        if (one.keep) this.start({ name: one.name, at: 0, keep: true }, one.source.buffer!, 0);
      } else if (one.source.buffer!.duration > SHORT && !one.keep) this.fade(one, now);
    }
  }

  /** Stops everything, for Undo. */
  silence(): void {
    this.round++;
    this.stops++;
    const now = this.context?.currentTime ?? 0;
    for (const one of [...this.playing]) {
      if (one.startsAt > now) this.drop(one);
      else this.fade(one, now);
    }
  }

  /** The page is out of sight: nothing new begins. */
  hold(): void {
    this.round++;
    this.stops++;
    const now = this.context?.currentTime ?? 0;
    for (const one of [...this.playing]) if (one.startsAt > now) this.drop(one);
  }

  private drop(one: Playing): void {
    this.playing.delete(one);
    one.source.onended = null;
    one.source.stop();
    one.source.disconnect();
    one.volume.disconnect();
  }

  /** Null for a file that is not a sound. */
  private prepare(file: Blob): Promise<AudioBuffer | null> {
    let sound = this.decoded.get(file);
    if (!sound) {
      sound = file.arrayBuffer().then((bytes) => this.around.decode(bytes)).catch(() => null);
      this.decoded.set(file, sound);
    }
    return sound;
  }

  private read(key: string): Level | undefined {
    try {
      const saved = this.around.storage.getItem(key);
      return LEVELS.find((name) => name === saved);
    } catch {
      return undefined;
    }
  }

  private write(key: string, level: Level): void {
    try {
      this.around.storage.setItem(key, level);
    } catch {
      // The choice then lasts until the page is closed.
    }
  }

  private tell(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

export const soundPlayer = new SoundPlayer({
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  open: () => new AudioContext(),
  // This kind of context may be used before the first click.
  decode: (file) => new OfflineAudioContext(2, 1, 44_100).decodeAudioData(file),
  now: () => performance.now(),
  random: Math.random,
});

/** Call once. Returns how to stop. */
export function listenForSound(): () => void {
  const wake = () => soundPlayer.wake();
  const onHide = () => document.hidden && soundPlayer.hold();
  window.addEventListener('click', wake, true);
  window.addEventListener('keydown', wake, true);
  document.addEventListener('visibilitychange', onHide);
  return () => {
    window.removeEventListener('click', wake, true);
    window.removeEventListener('keydown', wake, true);
    document.removeEventListener('visibilitychange', onHide);
  };
}
