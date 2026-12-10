import React, { useCallback, useEffect, useState } from 'react';
import {
  Disc3,
  ExternalLink,
  Heart,
  ListMusic,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  SkipBack,
  SkipForward,
  Sliders,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  EQUALIZER_LABELS,
  EQUALIZER_PRESETS,
  MUSIC_CATEGORIES,
  musicEngine,
  searchOnlineMusic,
  type MusicPlayerSnapshot,
} from '../services/musicService';
import type {
  AssistantSettings,
  MusicCategory,
  MusicEqualizerPreset,
  MusicPlaylist,
  MusicTrack,
} from '../types/assistant';

interface MusicWorkspaceProps {
  settings: AssistantSettings;
  onUpdateSettings: (next: Partial<AssistantSettings>) => void;
  favorites: MusicTrack[];
  playlists: MusicPlaylist[];
  onToggleFavorite: (track: MusicTrack) => Promise<void> | void;
  onCreatePlaylist: (name: string) => Promise<MusicPlaylist | null>;
  onDeletePlaylist: (playlistId: string) => Promise<void> | void;
  onAddTrackToPlaylist: (playlistId: string, track: MusicTrack) => Promise<void> | void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void> | void;
  initialSearchQuery?: string;
}

type MusicSubTab = 'discover' | 'favorites' | 'playlists' | 'eq';

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const MusicWorkspace: React.FC<MusicWorkspaceProps> = ({
  settings,
  onUpdateSettings,
  favorites,
  playlists,
  onToggleFavorite,
  onCreatePlaylist,
  onDeletePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  initialSearchQuery = '',
}) => {
  const [subTab, setSubTab] = useState<MusicSubTab>('discover');
  const [category, setCategory] = useState<MusicCategory>('all');
  const [searchInput, setSearchInput] = useState(initialSearchQuery);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [player, setPlayer] = useState<MusicPlayerSnapshot>(() =>
    musicEngine.getSnapshot()
  );
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistPickerTrackId, setPlaylistPickerTrackId] = useState<string | null>(
    null
  );

  useEffect(() => {
    return musicEngine.subscribe(setPlayer);
  }, []);

  const runSearch = useCallback(async (q: string, cat: MusicCategory) => {
    setIsSearching(true);
    setSearchError(null);
    try {
      const results = await searchOnlineMusic(q, cat, 16);
      setTracks(results);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Unable to search online music.'
      );
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    void runSearch(initialSearchQuery, category);
  }, [category, initialSearchQuery, runSearch]);

  useEffect(() => {
    if (
      playlists.length > 0 &&
      (!selectedPlaylistId || !playlists.some((p) => p.id === selectedPlaylistId))
    ) {
      setSelectedPlaylistId(playlists[0].id);
    }
  }, [playlists, selectedPlaylistId]);

  const favoriteIds = new Set(favorites.map((t) => t.id));
  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;
  const currentTrack = player.currentTrack;

  const handleSelectPreset = (preset: MusicEqualizerPreset) => {
    const presetCfg = EQUALIZER_PRESETS[preset];
    if (!presetCfg) return;
    musicEngine.setEqPreset(preset);
    onUpdateSettings({
      musicEqPreset: preset,
      musicEqBands: [...presetCfg.bands],
    });
  };

  const handleBandChange = (idx: number, val: number) => {
    musicEngine.setEqBand(idx, val);
    const nextBands = musicEngine.getSnapshot().eqBands;
    onUpdateSettings({ musicEqBands: nextBands });
  };

  const handleVolumeChange = (vol: number) => {
    musicEngine.setVolume(vol);
    onUpdateSettings({ musicVolume: Number(vol.toFixed(2)) });
  };

  const handleCreatePlaylistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPlaylistName.trim();
    if (!clean) return;
    const created = await onCreatePlaylist(clean);
    setNewPlaylistName('');
    if (created) {
      setSelectedPlaylistId(created.id);
    }
  };

  const renderTrackRow = (
    track: MusicTrack,
    queueContext: MusicTrack[],
    removablePlaylistId?: string
  ) => {
    const isCurrent = currentTrack?.id === track.id;
    const isLiked = favoriteIds.has(track.id);
    const showPicker = playlistPickerTrackId === track.id;

    return (
      <div
        key={`${removablePlaylistId || 'list'}-${track.id}`}
        className={`rounded-xl border p-2.5 transition-colors ${
          isCurrent
            ? 'border-cyan-300/65 bg-cyan-500/20'
            : 'border-cyan-400/20 bg-[#041645]/75 hover:border-cyan-300/40'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (isCurrent) {
                void musicEngine.togglePlayPause();
              } else {
                void musicEngine.playTrack(track, queueContext);
              }
            }}
            aria-label={isCurrent && player.isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
            className="relative h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-cyan-300/35 bg-[#020b28]"
          >
            {track.artworkUrl ? (
              <img
                src={track.artworkUrl}
                alt={track.title}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-cyan-300">
                <Disc3 className="h-6 w-6" />
              </div>
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-[#02081f]/45 text-white">
              {isCurrent && player.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-cyan-200" />
              ) : isCurrent && player.isPlaying ? (
                <Pause className="h-4 w-4 fill-white" />
              ) : (
                <Play className="h-4 w-4 fill-white pl-0.5" />
              )}
            </span>
          </button>

          <div
            onClick={() => {
              if (isCurrent) {
                void musicEngine.togglePlayPause();
              } else {
                void musicEngine.playTrack(track, queueContext);
              }
            }}
            className="min-w-0 flex-1 cursor-pointer"
          >
            <p className="truncate text-xs font-semibold text-white">
              {track.title}
            </p>
            <p className="truncate text-[11px] text-sky-200/75">
              {track.artist}
              {track.album ? ` · ${track.album}` : ''}
            </p>
            <div className="mt-0.5 flex items-center gap-2 text-[10px] text-cyan-300/85">
              <span className="capitalize">{track.category}</span>
              <span>·</span>
              <span>
                {track.provider === 'audius' ? 'Full Stream' : '30s Preview'}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {formatSeconds(track.durationSeconds)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void onToggleFavorite(track)}
              aria-label={isLiked ? 'Remove from favorites' : 'Add to favorites'}
              className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                isLiked
                  ? 'bg-cyan-500/25 text-rose-400'
                  : 'text-sky-200/70 hover:bg-cyan-500/15 hover:text-white'
              }`}
            >
              <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-400' : ''}`} />
            </button>

            {removablePlaylistId ? (
              <button
                type="button"
                onClick={() =>
                  void onRemoveTrackFromPlaylist(removablePlaylistId, track.id)
                }
                aria-label="Remove track from playlist"
                className="cursor-pointer rounded-lg p-1.5 text-sky-200/70 hover:bg-rose-500/20 hover:text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setPlaylistPickerTrackId(showPicker ? null : track.id)
                }
                aria-label="Add track to playlist"
                className="cursor-pointer rounded-lg p-1.5 text-sky-200/70 hover:bg-cyan-500/15 hover:text-cyan-200"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {showPicker && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-cyan-400/20 pt-2">
            <span className="text-[10px] font-medium text-cyan-200">
              Add to playlist:
            </span>
            {playlists.length === 0 ? (
              <button
                type="button"
                onClick={async () => {
                  const created = await onCreatePlaylist('My Favorites Mix');
                  if (created) {
                    await onAddTrackToPlaylist(created.id, track);
                  }
                  setPlaylistPickerTrackId(null);
                }}
                className="cursor-pointer rounded-lg border border-cyan-300/45 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500/35"
              >
                + Create &quot;My Favorites Mix&quot;
              </button>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    void onAddTrackToPlaylist(pl.id, track);
                    setPlaylistPickerTrackId(null);
                  }}
                  className="cursor-pointer rounded-lg border border-cyan-400/35 bg-[#020b28] px-2 py-0.5 text-[10px] font-medium text-cyan-100 hover:bg-cyan-500/25"
                >
                  + {pl.name}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Modern Now Playing Card */}
      <div className="rounded-2xl border border-cyan-300/45 bg-gradient-to-br from-[#07266e]/90 via-[#041748]/95 to-[#020c2c] p-3.5 shadow-[0_10px_28px_rgba(0,180,255,0.12)]">
        <div className="flex items-center gap-3">
          <div className="aspect-square h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-cyan-300/50 bg-[#020b28]">
            {currentTrack?.artworkUrl ? (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-cyan-300">
                <Music className="h-7 w-7" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-bold text-white">
                {currentTrack ? currentTrack.title : 'Bhavesh AI Music Player'}
              </p>
              {currentTrack && (
                <button
                  type="button"
                  onClick={() => void onToggleFavorite(currentTrack)}
                  aria-label="Toggle current song favorite"
                  className="shrink-0 cursor-pointer rounded-lg p-1 text-sky-200 hover:bg-cyan-500/20"
                >
                  <Heart
                    className={`h-4 w-4 ${
                      favoriteIds.has(currentTrack.id)
                        ? 'fill-rose-400 text-rose-400'
                        : 'text-sky-200/80'
                    }`}
                  />
                </button>
              )}
            </div>
            <p className="truncate text-xs text-sky-200/80">
              {currentTrack
                ? currentTrack.artist
                : 'Stream Hindi, Gujarati, Punjabi & English tracks'}
            </p>
            <div className="mt-1 flex items-center gap-2 text-[10px] text-cyan-300">
              <span>
                {currentTrack
                  ? currentTrack.provider === 'audius'
                    ? 'Full Stream · Audius'
                    : '30s Preview · Apple iTunes'
                  : 'Legal streaming APIs'}
              </span>
              {currentTrack?.externalUrl && (
                <a
                  href={currentTrack.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-cyan-200 underline hover:text-white"
                >
                  <span>Artist page</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Seek Bar */}
        <div className="mt-3 space-y-1">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(player.duration || currentTrack?.durationSeconds || 1))}
            value={Math.min(
              Math.round(player.currentTime),
              Math.max(1, Math.round(player.duration || currentTrack?.durationSeconds || 1))
            )}
            disabled={!currentTrack}
            onChange={(e) => musicEngine.seekTo(Number(e.target.value))}
            aria-label="Seek music progress"
            className="h-1.5 w-full cursor-pointer accent-cyan-400 disabled:opacity-40"
          />
          <div className="flex justify-between text-[10px] text-sky-200/75 tabular-nums">
            <span>{formatSeconds(player.currentTime)}</span>
            <span>
              {formatSeconds(player.duration || currentTrack?.durationSeconds || 0)}
            </span>
          </div>
        </div>

        {/* Transport + Volume Row */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void musicEngine.previous()}
              disabled={player.queue.length === 0}
              aria-label="Previous track"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-cyan-400/35 bg-[#020b28] text-cyan-100 hover:bg-cyan-500/20 disabled:opacity-40"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void musicEngine.togglePlayPause()}
              disabled={!currentTrack && tracks.length === 0}
              aria-label={player.isPlaying ? 'Pause music' : 'Play music'}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-cyan-300/70 bg-cyan-500/35 text-white hover:bg-cyan-500/55 disabled:opacity-40"
            >
              {player.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : player.isPlaying ? (
                <Pause className="h-4 w-4 fill-white" />
              ) : (
                <Play className="h-4 w-4 fill-white pl-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void musicEngine.next()}
              disabled={player.queue.length === 0}
              aria-label="Next track"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-cyan-400/35 bg-[#020b28] text-cyan-100 hover:bg-cyan-500/20 disabled:opacity-40"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => musicEngine.setMuted(!player.isMuted)}
              aria-label={player.isMuted ? 'Unmute audio' : 'Mute audio'}
              className="cursor-pointer rounded-lg p-1.5 text-cyan-200 hover:bg-cyan-500/20"
            >
              {player.isMuted || player.volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={player.isMuted ? 0 : Math.round(player.volume * 100)}
              onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
              aria-label="Music volume"
              className="w-20 cursor-pointer accent-cyan-400 sm:w-24"
            />
          </div>
        </div>

        {player.error && (
          <p className="mt-2 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-200">
            {player.error}
          </p>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-cyan-400/30 bg-[#020b28]/85 p-1">
        {(
          [
            { id: 'discover', label: 'Discover', icon: Music },
            { id: 'favorites', label: `Liked (${favorites.length})`, icon: Heart },
            { id: 'playlists', label: `Lists (${playlists.length})`, icon: ListMusic },
            { id: 'eq', label: 'Audio & EQ', icon: Sliders },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                active
                  ? 'bg-cyan-500/30 text-white'
                  : 'text-sky-200/75 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* DISCOVER TAB */}
      {subTab === 'discover' && (
        <div className="space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(searchInput, category);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-cyan-300/75" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search Hindi, Gujarati, Punjabi, English songs..."
                className="w-full rounded-xl border border-cyan-400/35 bg-[#020b28] py-2 pr-3 pl-8 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="cursor-pointer rounded-xl border border-cyan-300/60 bg-cyan-500/30 px-3 text-xs font-semibold text-white hover:bg-cyan-500/45 disabled:opacity-50"
            >
              Search
            </button>
          </form>

          {/* Categories */}
          <div className="grid grid-cols-5 gap-1 rounded-xl border border-cyan-400/25 bg-[#020b28]/70 p-1">
            {MUSIC_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`cursor-pointer rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                  category === cat.id
                    ? 'bg-cyan-500/35 text-cyan-100'
                    : 'text-sky-200/70 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {searchError && (
            <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {searchError}
            </p>
          )}

          {isSearching ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-cyan-200">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Searching legal online music catalog...</span>
            </div>
          ) : tracks.length === 0 ? (
            <p className="py-5 text-center text-xs text-sky-200/75">
              No tracks found. Try another song name, artist, or category.
            </p>
          ) : (
            <div className="space-y-2">
              {tracks.map((track) => renderTrackRow(track, tracks))}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-xl border border-cyan-400/20 bg-[#020b28]/70 px-3 py-2 text-[11px] text-sky-200/80">
            <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
            <span>
              Voice examples: &ldquo;Play Arijit Singh Hindi songs&rdquo;, &ldquo;Gujarati garba chalao&rdquo;, &ldquo;Next song&rdquo;, &ldquo;Pause music&rdquo;, &ldquo;Volume 70%&rdquo;.
            </span>
          </div>
        </div>
      )}

      {/* FAVORITES TAB */}
      {subTab === 'favorites' && (
        <div className="space-y-2">
          {favorites.length === 0 ? (
            <div className="rounded-2xl border border-cyan-400/20 bg-[#041645]/60 p-5 text-center">
              <Heart className="mx-auto h-7 w-7 text-cyan-300/75" />
              <p className="mt-2 text-xs font-medium text-white">No Favorites Yet</p>
              <p className="mt-1 text-[11px] text-sky-200/75">
                Tap the heart on any song or say &ldquo;Add this song to favorites&rdquo;.
              </p>
            </div>
          ) : (
            favorites.map((track) => renderTrackRow(track, favorites))
          )}
        </div>
      )}

      {/* PLAYLISTS TAB */}
      {subTab === 'playlists' && (
        <div className="space-y-3">
          <form onSubmit={(e) => void handleCreatePlaylistSubmit(e)} className="flex gap-2">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="New playlist name (e.g. Garba Night)..."
              maxLength={80}
              className="flex-1 rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-2 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
            />
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/60 bg-cyan-500/30 px-3 text-xs font-semibold text-white hover:bg-cyan-500/45"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create</span>
            </button>
          </form>

          {playlists.length === 0 ? (
            <div className="rounded-2xl border border-cyan-400/20 bg-[#041645]/60 p-5 text-center text-xs text-sky-200/75">
              Create your first playlist above, then tap <strong>+</strong> on any track in Discover to add songs.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activePlaylist?.id === pl.id
                        ? 'border-cyan-300/70 bg-cyan-500/30 text-white'
                        : 'border-cyan-400/25 bg-[#041645]/75 text-sky-200 hover:text-white'
                    }`}
                  >
                    {pl.name} ({pl.tracks.length})
                  </button>
                ))}
              </div>

              {activePlaylist && (
                <div className="space-y-2 rounded-2xl border border-cyan-400/25 bg-[#041645]/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-white">
                        {activePlaylist.name}
                      </h4>
                      <p className="text-[11px] text-sky-200/75">
                        {activePlaylist.tracks.length} track
                        {activePlaylist.tracks.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {activePlaylist.tracks.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            void musicEngine.playTrack(
                              activePlaylist.tracks[0],
                              activePlaylist.tracks
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/60 bg-cyan-500/30 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/45"
                        >
                          <Play className="h-3 w-3 fill-white" />
                          <span>Play All</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onDeletePlaylist(activePlaylist.id)}
                        aria-label={`Delete playlist ${activePlaylist.name}`}
                        className="cursor-pointer rounded-lg border border-rose-400/35 bg-rose-500/15 p-1.5 text-rose-200 hover:bg-rose-500/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {activePlaylist.tracks.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-sky-200/70">
                      This playlist is empty. Add songs from Discover using the + icon.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activePlaylist.tracks.map((track) =>
                        renderTrackRow(track, activePlaylist.tracks, activePlaylist.id)
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* AUDIO & EQUALIZER TAB */}
      {subTab === 'eq' && (
        <div className="space-y-3">
          {/* Background Playback Toggle */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
            <div>
              <p className="text-xs font-semibold text-white">
                Background Audio Playback
              </p>
              <p className="text-[11px] text-sky-200/75">
                Keep music streaming with Media Session controls when switching tabs
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.musicBackgroundPlayback}
              onClick={() => {
                const next = !settings.musicBackgroundPlayback;
                musicEngine.setBackgroundPlayback(next);
                onUpdateSettings({ musicBackgroundPlayback: next });
              }}
              className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
                settings.musicBackgroundPlayback
                  ? 'border-cyan-300 bg-cyan-500/55'
                  : 'border-sky-700 bg-slate-900'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.musicBackgroundPlayback ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* 5-Band Equalizer & Presets */}
          <div className="space-y-3 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-white">
                5-Band Audio Equalizer
              </p>
              <button
                type="button"
                onClick={() => handleSelectPreset('balanced')}
                className="cursor-pointer text-[11px] font-medium text-cyan-300 hover:text-white"
              >
                Reset
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                Object.entries(EQUALIZER_PRESETS) as Array<
                  [MusicEqualizerPreset, { label: string; bands: number[] }]
                >
              ).map(([presetId, cfg]) => (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => handleSelectPreset(presetId)}
                  className={`cursor-pointer rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    player.eqPreset === presetId
                      ? 'border-cyan-300/70 bg-cyan-500/35 text-white'
                      : 'border-cyan-400/25 bg-[#020b28] text-sky-200/80 hover:text-white'
                  }`}
                >
                  {cfg.label}
                </button>
              ))}
            </div>

            <div className="space-y-2 border-t border-cyan-400/20 pt-2.5">
              {EQUALIZER_LABELS.map((freqLabel, idx) => {
                const db = player.eqBands[idx] ?? 0;
                return (
                  <div key={freqLabel} className="flex items-center gap-3">
                    <span className="w-11 text-[11px] font-semibold text-cyan-200 tabular-nums">
                      {freqLabel}
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={db}
                      onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                      aria-label={`Equalizer ${freqLabel}`}
                      className="flex-1 cursor-pointer accent-cyan-400"
                    />
                    <span className="w-11 text-right text-[11px] text-sky-100 tabular-nums">
                      {db > 0 ? `+${db}` : db} dB
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
