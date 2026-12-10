import type {
  MusicCategory,
  MusicEqualizerPreset,
  MusicPlaylist,
  MusicTrack,
  MusicVoiceIntent,
} from '../types/assistant';

export const MUSIC_CATEGORIES: Array<{ id: MusicCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'gujarati', label: 'Gujarati' },
  { id: 'punjabi', label: 'Punjabi' },
  { id: 'english', label: 'English' },
];

export const EQUALIZER_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQUALIZER_LABELS = ['60Hz', '230Hz', '910Hz', '3.6k', '14k'] as const;

export const EQUALIZER_PRESETS: Record<
  MusicEqualizerPreset,
  { label: string; bands: number[] }
> = {
  balanced: { label: 'Balanced', bands: [0, 0, 0, 0, 0] },
  bass_boost: { label: 'Bass Boost', bands: [6, 4, 0, 1, 2] },
  bollywood_pop: { label: 'Bollywood Pop', bands: [3, 1, 2, 3, 2] },
  vocal_clear: { label: 'Vocal Clear', bands: [-2, 1, 5, 4, 1] },
  acoustic: { label: 'Acoustic', bands: [2, 2, 1, 3, 4] },
  club: { label: 'Club', bands: [5, 3, -1, 3, 5] },
};

const FAVORITES_STORAGE_KEY = 'bhavesh_ai_music_favorites_v1';
const PLAYLISTS_STORAGE_KEY = 'bhavesh_ai_music_playlists_v1';

export function loadLocalMusicFavorites(): MusicTrack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MusicTrack[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalMusicFavorites(tracks: MusicTrack[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(tracks));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalMusicPlaylists(): MusicPlaylist[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MusicPlaylist[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalMusicPlaylists(playlists: MusicPlaylist[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists));
  } catch {
    // Ignore storage quota issues
  }
}

export async function searchOnlineMusic(
  query: string,
  category: MusicCategory = 'all',
  limit = 16
): Promise<MusicTrack[]> {
  const params = new URLSearchParams({
    q: query.trim(),
    category,
    limit: String(limit),
  });
  const res = await fetch(`/api/music/search?${params.toString()}`);
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: 'Music search failed.' }));
    throw new Error(
      (errBody as { error?: string }).error || 'Unable to search online music.'
    );
  }
  const data = (await res.json()) as { tracks?: MusicTrack[] };
  return Array.isArray(data.tracks) ? data.tracks : [];
}

function detectCategoryFromText(text: string): MusicCategory {
  const lower = text.toLowerCase();
  if (/\bgujarati\b|\bgarba\b|\bdandiya\b|गुजराती|गरबा/i.test(lower)) {
    return 'gujarati';
  }
  if (/\bpunjabi\b|\bbhangra\b|पंजाबी/i.test(lower)) {
    return 'punjabi';
  }
  if (/\bhindi\b|\bbollywood\b|हिंदी|हिन्दी|बॉलीवुड/i.test(lower)) {
    return 'hindi';
  }
  if (/\benglish\b|\bpop\b|अंग्रेजी|इंग्लिश/i.test(lower)) {
    return 'english';
  }
  return 'all';
}

export function parseMusicVoiceCommand(transcript: string): MusicVoiceIntent | null {
  const raw = transcript.trim();
  if (!raw) return null;
  const clean = raw.replace(/[.!?।,]+$/g, '').trim();
  const lower = clean.toLowerCase();

  // Do not hijack explicit external app launches like "open spotify" or "play on youtube"
  if (/\b(spotify|youtube|wynk|jiosaavn|gaana app)\b/i.test(lower)) {
    return null;
  }

  if (
    /^(?:open|show|launch)\s+(?:the\s+)?(?:music|music player|audio player|songs?)$/i.test(
      lower
    ) ||
    /^(?:music|music player|gaana|गाना|म्यूजिक)\s+(?:kholo|khol|dikhao|खोलो|दिखाओ)$/i.test(
      lower
    )
  ) {
    return { action: 'open_music' };
  }

  if (
    /^(?:pause|stop)\s+(?:the\s+)?(?:music|song|track|audio|playback)$/i.test(lower) ||
    /^(?:gaana|music|song|गाना|म्यूजिक)\s+(?:roko|rok do|pause karo|band karo|रोको|बंद करो|पॉज़ करो)$/i.test(
      lower
    ) ||
    /^(?:pause music|music pause|gaana roko)$/i.test(lower)
  ) {
    return { action: 'pause' };
  }

  if (
    /^(?:resume|continue)\s+(?:the\s+)?(?:music|song|track|audio)$/i.test(lower) ||
    /^(?:play music|start music|gaana chalao|music chalao|गाना चलाओ|म्यूजिक चलाओ)$/i.test(
      lower
    )
  ) {
    return { action: 'play' };
  }

  if (
    /^(?:next|skip)\s+(?:the\s+)?(?:song|track|music)$/i.test(lower) ||
    /^(?:next song|agla gaana|अगला गाना|next gaana)$/i.test(lower)
  ) {
    return { action: 'next' };
  }

  if (
    /^(?:previous|prev|last|back)\s+(?:the\s+)?(?:song|track|music)$/i.test(lower) ||
    /^(?:previous song|pichla gaana|पिछला गाना|peeche wala gaana)$/i.test(lower)
  ) {
    return { action: 'previous' };
  }

  if (
    /(?:add|save)\s+(?:this\s+)?(?:song|track|music)\s+(?:to\s+)?(?:favorites?|favourites?|liked)/i.test(
      lower
    ) ||
    /(?:favorite|favourite|like)\s+(?:this\s+)?(?:song|track|music)/i.test(lower) ||
    /(?:इस\s+गाने|is gaane|ye gaana)\s+(?:को\s+)?(?:फेवरेट|favorite|लाइक)/i.test(
      lower
    )
  ) {
    return { action: 'favorite' };
  }

  const volNumMatch = lower.match(
    /(?:music\s+)?(?:volume|awaz|आवाज़)\s+(?:to|at|set\s+to|karo)?\s*(\d{1,3})\s*%?/i
  );
  if (volNumMatch) {
    const val = Math.max(0, Math.min(100, Number(volNumMatch[1])));
    return { action: 'volume', volumePercent: val };
  }
  if (
    /(?:music\s+)?(?:volume\s+up|increase\s+volume|louder|awaz\s+badhao|आवाज़\s+बढ़ाओ)/i.test(
      lower
    )
  ) {
    return { action: 'volume', volumePercent: -1 }; // +15% relative signal
  }
  if (
    /(?:music\s+)?(?:volume\s+down|decrease\s+volume|quieter|lower\s+volume|awaz\s+kam\s+karo|आवाज़\s+कम\s+करो)/i.test(
      lower
    )
  ) {
    return { action: 'volume', volumePercent: -2 }; // -15% relative signal
  }

  // Natural English play/stream search: "play arijit singh hindi songs", "stream gujarati garba"
  const enPlayMatch = clean.match(
    /^(?:please\s+)?(?:play|stream|search(?:\s+and\s+play)?|listen\s+to)\s+(.+)$/i
  );
  if (enPlayMatch && enPlayMatch[1]) {
    const query = enPlayMatch[1]
      .replace(/\b(songs?|music|tracks?|online|please)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const category = detectCategoryFromText(enPlayMatch[1]);
    if (query || category !== 'all') {
      return {
        action: 'search_play',
        query: query || `${category} hits`,
        category,
      };
    }
  }

  // Hindi/Hinglish play commands: "arijit singh ka gaana bajao", "gujarati garba chalao", "पंचाबी गाना सुनाओ"
  const hiPlayMatch = clean.match(
    /^(.+?)\s+(?:ke|ka|ki|के|का|की)?\s*(?:gaana|gaane|song|songs|music|गाना|गाने|म्यूजिक)\s+(?:bajao|chalao|sunao|play karo|बजाओ|चलाओ|सुनाओ)$/i
  );
  if (hiPlayMatch && hiPlayMatch[1]) {
    const rawSubject = hiPlayMatch[1].trim();
    const category = detectCategoryFromText(raw);
    return {
      action: 'search_play',
      query: rawSubject,
      category,
    };
  }

  return null;
}

export interface MusicPlayerSnapshot {
  currentTrack: MusicTrack | null;
  queue: MusicTrack[];
  currentIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  eqPreset: MusicEqualizerPreset;
  eqBands: number[];
  backgroundPlayback: boolean;
  error: string | null;
}

type MusicListener = (snapshot: MusicPlayerSnapshot) => void;

class BhaveshMusicEngine {
  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private gainNode: GainNode | null = null;
  private eqWired = false;

  private queue: MusicTrack[] = [];
  private currentIndex = -1;
  private isPlaying = false;
  private isLoading = false;
  private currentTime = 0;
  private duration = 0;
  private volume = 0.85;
  private isMuted = false;
  private eqPreset: MusicEqualizerPreset = 'balanced';
  private eqBands: number[] = [0, 0, 0, 0, 0];
  private backgroundPlayback = true;
  private error: string | null = null;

  private listeners = new Set<MusicListener>();

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (this.audio) return this.audio;

    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    audio.volume = this.isMuted ? 0 : this.volume;

    audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.isLoading = false;
      this.error = null;
      this.updateMediaSessionState();
      this.emit();
    });
    audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.updateMediaSessionState();
      this.emit();
    });
    audio.addEventListener('waiting', () => {
      this.isLoading = true;
      this.emit();
    });
    audio.addEventListener('canplay', () => {
      this.isLoading = false;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.duration = audio.duration;
      }
      this.emit();
    });
    audio.addEventListener('timeupdate', () => {
      this.currentTime = audio.currentTime || 0;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.duration = audio.duration;
      }
      this.emit();
    });
    audio.addEventListener('ended', () => {
      this.isPlaying = false;
      void this.next(true);
    });
    audio.addEventListener('error', () => {
      this.isPlaying = false;
      this.isLoading = false;
      this.error = 'Unable to stream this track right now. Try Next or another song.';
      this.emit();
    });

    this.audio = audio;
    this.registerMediaSessionHandlers();
    return audio;
  }

  private ensureEqualizerGraph(): void {
    if (this.eqWired || !this.audio || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = this.audioCtx || new AudioCtx();
      this.audioCtx = ctx;

      const source = ctx.createMediaElementSource(this.audio);
      this.sourceNode = source;

      const filters: BiquadFilterNode[] = EQUALIZER_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type =
          idx === 0
            ? 'lowshelf'
            : idx === EQUALIZER_FREQUENCIES.length - 1
              ? 'highshelf'
              : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        filter.gain.value = this.eqBands[idx] ?? 0;
        return filter;
      });

      const gain = ctx.createGain();
      gain.gain.value = this.isMuted ? 0 : this.volume;

      let prev: AudioNode = source;
      for (const f of filters) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(gain);
      gain.connect(ctx.destination);

      // Keep HTMLAudioElement volume at 1 so GainNode controls level smoothly
      this.audio.volume = 1;
      this.eqFilters = filters;
      this.gainNode = gain;
      this.eqWired = true;
    } catch {
      // Fallback safely to native audio.volume without crashing playback
      this.eqWired = false;
    }
  }

  private registerMediaSessionHandlers(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        void this.play();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        this.pause();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        void this.previous();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        void this.next();
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        this.stop();
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          this.seekTo(details.seekTime);
        }
      });
    } catch {
      // Ignore unsupported mediaSession actions
    }
  }

  private updateMediaSessionMetadata(track: MusicTrack | null): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      if (!track) {
        navigator.mediaSession.metadata = null;
        return;
      }
      const artwork = track.artworkUrl
        ? [
            { src: track.artworkUrl, sizes: '512x512', type: 'image/jpeg' },
            { src: track.artworkUrl, sizes: '256x256', type: 'image/jpeg' },
          ]
        : [];
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'Bhavesh AI Music',
        artwork,
      });
    } catch {
      // Ignore MediaMetadata errors on older browsers
    }
  }

  private updateMediaSessionState(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = this.isPlaying
        ? 'playing'
        : this.currentIndex >= 0
          ? 'paused'
          : 'none';
    } catch {
      // Ignore
    }
  }

  getSnapshot(): MusicPlayerSnapshot {
    return {
      currentTrack:
        this.currentIndex >= 0 && this.currentIndex < this.queue.length
          ? this.queue[this.currentIndex]
          : null,
      queue: this.queue,
      currentIndex: this.currentIndex,
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      currentTime: this.currentTime,
      duration: this.duration,
      volume: this.volume,
      isMuted: this.isMuted,
      eqPreset: this.eqPreset,
      eqBands: [...this.eqBands],
      backgroundPlayback: this.backgroundPlayback,
      error: this.error,
    };
  }

  subscribe(listener: MusicListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  async playTrack(track: MusicTrack, queue?: MusicTrack[]): Promise<void> {
    const audio = this.ensureAudio();
    if (!audio) return;

    this.ensureEqualizerGraph();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }

    if (queue && queue.length > 0) {
      this.queue = queue;
      const idx = queue.findIndex((t) => t.id === track.id);
      this.currentIndex = idx >= 0 ? idx : 0;
    } else {
      const existingIdx = this.queue.findIndex((t) => t.id === track.id);
      if (existingIdx >= 0) {
        this.currentIndex = existingIdx;
      } else {
        this.queue = [track, ...this.queue];
        this.currentIndex = 0;
      }
    }

    const active = this.queue[this.currentIndex];
    this.error = null;
    this.isLoading = true;
    this.currentTime = 0;
    this.duration = active.durationSeconds || 0;
    this.updateMediaSessionMetadata(active);
    this.emit();

    const safeSrc = active.streamUrl;
    if (!safeSrc.startsWith('/api/music/stream/') && !safeSrc.startsWith('https://')) {
      this.error = 'Unsupported stream source.';
      this.isLoading = false;
      this.emit();
      return;
    }

    audio.src = safeSrc;
    audio.load();
    try {
      await audio.play();
    } catch (err) {
      this.isLoading = false;
      this.isPlaying = false;
      this.error =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Tap Play to start audio streaming.'
          : 'Could not start playback for this track.';
      this.emit();
    }
  }

  async play(): Promise<void> {
    const audio = this.ensureAudio();
    if (!audio) return;
    if (this.currentIndex < 0 && this.queue.length > 0) {
      await this.playTrack(this.queue[0], this.queue);
      return;
    }
    if (!audio.src) return;
    this.ensureEqualizerGraph();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
    try {
      await audio.play();
    } catch {
      this.error = 'Tap Play to resume audio.';
      this.emit();
    }
  }

  pause(): void {
    if (!this.audio) return;
    this.audio.pause();
  }

  async togglePlayPause(): Promise<void> {
    if (this.isPlaying) {
      this.pause();
    } else {
      await this.play();
    }
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.isPlaying = false;
    this.isLoading = false;
    this.currentIndex = -1;
    this.currentTime = 0;
    this.duration = 0;
    this.error = null;
    this.updateMediaSessionMetadata(null);
    this.updateMediaSessionState();
    this.emit();
  }

  async next(fromEnded = false): Promise<void> {
    if (this.queue.length === 0) return;
    if (fromEnded && this.currentIndex >= this.queue.length - 1) {
      // Loop back cleanly to first track in queue or pause
      await this.playTrack(this.queue[0], this.queue);
      return;
    }
    const nextIdx = (this.currentIndex + 1) % this.queue.length;
    await this.playTrack(this.queue[nextIdx], this.queue);
  }

  async previous(): Promise<void> {
    if (this.queue.length === 0) return;
    if (this.audio && this.audio.currentTime > 4) {
      this.seekTo(0);
      return;
    }
    const prevIdx =
      this.currentIndex <= 0 ? this.queue.length - 1 : this.currentIndex - 1;
    await this.playTrack(this.queue[prevIdx], this.queue);
  }

  seekTo(seconds: number): void {
    if (!this.audio || !Number.isFinite(seconds)) return;
    const maxDur =
      Number.isFinite(this.audio.duration) && this.audio.duration > 0
        ? this.audio.duration
        : this.duration;
    this.audio.currentTime = Math.max(0, Math.min(seconds, maxDur || seconds));
    this.currentTime = this.audio.currentTime;
    this.emit();
  }

  setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.volume = clamped;
    if (clamped > 0 && this.isMuted) {
      this.isMuted = false;
    }
    const effective = this.isMuted ? 0 : this.volume;
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(effective, this.audioCtx.currentTime, 0.02);
    } else if (this.audio) {
      this.audio.volume = effective;
    }
    this.emit();
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    const effective = this.isMuted ? 0 : this.volume;
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(effective, this.audioCtx.currentTime, 0.02);
    } else if (this.audio) {
      this.audio.volume = effective;
    }
    this.emit();
  }

  setEqPreset(preset: MusicEqualizerPreset): void {
    const config = EQUALIZER_PRESETS[preset];
    if (!config) return;
    this.eqPreset = preset;
    this.eqBands = [...config.bands];
    this.applyEqBands();
    this.emit();
  }

  setEqBand(index: number, db: number): void {
    if (index < 0 || index >= EQUALIZER_FREQUENCIES.length) return;
    const clamped = Math.max(-12, Math.min(12, Math.round(db)));
    this.eqBands = this.eqBands.map((v, i) => (i === index ? clamped : v));
    this.applyEqBands();
    this.emit();
  }

  setEqBands(bands: number[], preset?: MusicEqualizerPreset): void {
    if (Array.isArray(bands) && bands.length === 5) {
      this.eqBands = bands.map((v) =>
        Math.max(-12, Math.min(12, Math.round(Number(v) || 0)))
      );
    }
    if (preset && EQUALIZER_PRESETS[preset]) {
      this.eqPreset = preset;
    }
    this.applyEqBands();
    this.emit();
  }

  private applyEqBands(): void {
    if (!this.eqWired || !this.audioCtx) return;
    this.eqFilters.forEach((filter, idx) => {
      filter.gain.setTargetAtTime(
        this.eqBands[idx] ?? 0,
        this.audioCtx!.currentTime,
        0.03
      );
    });
  }

  setBackgroundPlayback(enabled: boolean): void {
    this.backgroundPlayback = enabled;
    this.emit();
  }

  handleVisibilityChange(hidden: boolean): void {
    if (hidden && !this.backgroundPlayback && this.isPlaying) {
      this.pause();
    }
  }
}

export const musicEngine = new BhaveshMusicEngine();
