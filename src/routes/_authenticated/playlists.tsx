import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ListMusic, Music4 } from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AppShell } from "@/components/app-shell";
import { EmptyState, Panel, StatCard } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { KeyDistribution } from "@/components/feature-charts";
import { formatNumber } from "@/lib/format";
import { colorFor } from "@/lib/features";
import {
  analyzePlaylists,
  buildFocusedPlaylist,
  
  listSpotifyPlaylists,
  previewFocusedMatches,
  getLibraryBounds,
  searchLibraryTracks,

  type FocusedCandidate,
  type PlaylistAnalysis,
} from "@/lib/playlists.functions";

export const Route = createFileRoute("/_authenticated/playlists")({
  head: () => ({
    meta: [
      { title: "Playlist analysis — SoundMetrics" },
      {
        name: "description",
        content:
          "Pick playlists from your Spotify account and compare their tempo, key, energy and danceability profiles side by side.",
      },
      { property: "og:title", content: "Playlist analysis — SoundMetrics" },
      {
        property: "og:description",
        content: "Audio profiles and side-by-side comparison for your Spotify playlists.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Playlists,
});

const MAX_SELECTED = 3;

function fmt(value: number | null, digits = 0, unit = "") {
  if (value === null || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}${unit ? ` ${unit}` : ""}`;
}

function Playlists() {
  const navigate = useNavigate();
  const fetchPlaylists = useServerFn(listSpotifyPlaylists);
  const analyze = useServerFn(analyzePlaylists);
  const createPlaylist = useServerFn(buildFocusedPlaylist);
  
  const previewMatches = useServerFn(previewFocusedMatches);
  const libraryBounds = useServerFn(getLibraryBounds);
  const searchLibrary = useServerFn(searchLibraryTracks);

  const [selected, setSelected] = useState<string[]>([]);
  /** Ordered URIs of the songs picked for the new playlist. */
  const [order, setOrder] = useState<string[]>([]);
  const [dragUri, setDragUri] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [librarySearch, setLibrarySearch] = useState("");
  const [seed, setSeed] = useState<FocusedCandidate | null>(null);
  const [created, setCreated] = useState<{ url: string; count: number; name: string } | null>(null);
  const [playlistName, setPlaylistName] = useState("Mix");
  const [key, setKey] = useState<string>("Any");
  const [keyFilterEnabled, setKeyFilterEnabled] = useState(false);
  const [trackCount, setTrackCount] = useState(50);
  const [tempoMin, setTempoMin] = useState(0);
  const [tempoMax, setTempoMax] = useState(220);
  const [tempoFilterEnabled, setTempoFilterEnabled] = useState(false);
  const [energyMin, setEnergyMin] = useState(0);
  const [energyMax, setEnergyMax] = useState(1);
  const [energyFilterEnabled, setEnergyFilterEnabled] = useState(false);
  const [danceabilityMin, setDanceabilityMin] = useState(0);
  const [danceabilityMax, setDanceabilityMax] = useState(1);
<<<<<<< Updated upstream
  const [danceabilityFilterEnabled, setDanceabilityFilterEnabled] = useState(false);
=======
  const [danceabilityFilterEnabled, setDanceabilityFilterEnabled] = useState(true);
  const [loudnessMin, setLoudnessMin] = useState(-35);
  const [loudnessMax, setLoudnessMax] = useState(-5);
  const [loudnessFilterEnabled, setLoudnessFilterEnabled] = useState(true);
  const [brightnessMin, setBrightnessMin] = useState(0);
  const [brightnessMax, setBrightnessMax] = useState(8000);
  const [brightnessFilterEnabled, setBrightnessFilterEnabled] = useState(true);
>>>>>>> Stashed changes
  const initializedRangeDefaults = useRef(false);


  const playlists = useQuery({
    queryKey: ["spotify-playlists"],
    queryFn: () => fetchPlaylists({ data: undefined as never }),
    staleTime: 5 * 60_000,
  });

  const report = useMutation({
    mutationFn: (playlistIds: string[]) => analyze({ data: { playlistIds } }),
  });

  const buildPlaylist = useMutation({
    mutationFn: () =>
      createPlaylist({
        data: {
          name: playlistName.trim() || "Focused mix",
          description: `Tempo ${effectiveFilters.tempoMin}-${effectiveFilters.tempoMax} BPM · energy ${effectiveFilters.energyMin}-${effectiveFilters.energyMax} · dance ${effectiveFilters.danceabilityMin}-${effectiveFilters.danceabilityMax} · loudness ${effectiveFilters.loudnessMin}-${effectiveFilters.loudnessMax} dB · brightness ${effectiveFilters.brightnessMin}-${effectiveFilters.brightnessMax} Hz${effectiveFilters.key ? ` · ${effectiveFilters.key}` : ""}`,
          tempoMin: effectiveFilters.tempoMin,
          tempoMax: effectiveFilters.tempoMax,
          energyMin: effectiveFilters.energyMin,
          energyMax: effectiveFilters.energyMax,
          danceabilityMin: effectiveFilters.danceabilityMin,
          danceabilityMax: effectiveFilters.danceabilityMax,
          loudnessMin: effectiveFilters.loudnessMin,
          loudnessMax: effectiveFilters.loudnessMax,
          brightnessMin: effectiveFilters.brightnessMin,
          brightnessMax: effectiveFilters.brightnessMax,
          key: effectiveFilters.key,
          limit: trackCount,
          ...(order.length > 0 ? { uris: order.slice(0, 100) } : {}),
        },
      }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.message, {
          description: result.needsReconnect
            ? "Reconnect Spotify on the Data page to grant playlist permissions."
            : undefined,
          action: result.needsReconnect
            ? {
                label: "Reconnect Spotify",
                onClick: () => void navigate({ to: "/data" }),
              }
            : undefined,
        });
        return;
      }
      toast.success(`Created playlist with ${result.count} tracks.`);
      setCreated({
        url: result.url,
        count: result.count,
        name: playlistName.trim() || "Focused mix",
      });

    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Could not create the playlist.");
    },
  });

  const effectiveFilters = useMemo(
    () => ({
      tempoMin: tempoFilterEnabled ? tempoMin : 0,
      tempoMax: tempoFilterEnabled ? tempoMax : 300,
      energyMin: energyFilterEnabled ? energyMin : 0,
      energyMax: energyFilterEnabled ? energyMax : 1,
      danceabilityMin: danceabilityFilterEnabled ? danceabilityMin : 0,
      danceabilityMax: danceabilityFilterEnabled ? danceabilityMax : 1,
      loudnessMin: loudnessFilterEnabled ? loudnessMin : -60,
      loudnessMax: loudnessFilterEnabled ? loudnessMax : 0,
      brightnessMin: brightnessFilterEnabled ? brightnessMin : 0,
      brightnessMax: brightnessFilterEnabled ? brightnessMax : 20000,
      key: keyFilterEnabled && key !== "Any" ? key : undefined,
      seedTrackId: seed?.trackId,
    }),
<<<<<<< Updated upstream
    [danceabilityFilterEnabled, danceabilityMax, danceabilityMin, energyFilterEnabled, energyMax, energyMin, key, keyFilterEnabled, seed, tempoFilterEnabled, tempoMax, tempoMin],
=======
    [brightnessFilterEnabled, brightnessMax, brightnessMin, danceabilityFilterEnabled, danceabilityMax, danceabilityMin, energyFilterEnabled, energyMax, energyMin, key, keyFilterEnabled, loudnessFilterEnabled, loudnessMax, loudnessMin, tempoFilterEnabled, tempoMax, tempoMin],
>>>>>>> Stashed changes
  );

  /** Nothing is previewed until the listener narrows the library somehow. */
  const hasCriteria =
    tempoFilterEnabled ||
    energyFilterEnabled ||
    danceabilityFilterEnabled ||
    (keyFilterEnabled && key !== "Any") ||
    seed !== null;

  // Typing in a field shouldn't fire a request per keystroke.
  const [queryFilters, setQueryFilters] = useState(effectiveFilters);
  useEffect(() => {
    const timer = setTimeout(() => setQueryFilters(effectiveFilters), 250);
    return () => clearTimeout(timer);
  }, [effectiveFilters]);

  const bounds = useQuery({
    queryKey: ["library-bounds"],
    queryFn: () => libraryBounds({ data: undefined as never }),
    staleTime: 10 * 60_000,
  });

  const numericRanges = useMemo(
    () => ({
      tempo: { min: 0, max: bounds.data?.maxTempo ?? 220 },
      energy: { min: 0, max: bounds.data?.maxEnergy ?? 1 },
      danceability: { min: 0, max: bounds.data?.maxDanceability ?? 1 },
    }),
    [bounds.data],
  );

  useEffect(() => {
    if (initializedRangeDefaults.current || !bounds.data) return;
    setTempoMax(numericRanges.tempo.max);
    setEnergyMax(numericRanges.energy.max);
    setDanceabilityMax(numericRanges.danceability.max);
    initializedRangeDefaults.current = true;
  }, [bounds.data, numericRanges]);

  const [searchTerm, setSearchTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(librarySearch.trim()), 250);
    return () => clearTimeout(timer);
  }, [librarySearch]);

  const libraryResults = useQuery({
    queryKey: ["library-search", searchTerm],
    queryFn: () => searchLibrary({ data: { query: searchTerm } }),
    enabled: searchTerm.length > 0,
    staleTime: 60_000,
  });

  const preview = useQuery({
    queryKey: ["focused-preview", queryFilters],
    queryFn: () =>
      previewMatches({
        data: {
          tempoMin: queryFilters.tempoMin,
          tempoMax: queryFilters.tempoMax,
          energyMin: queryFilters.energyMin,
          energyMax: queryFilters.energyMax,
          danceabilityMin: queryFilters.danceabilityMin,
          danceabilityMax: queryFilters.danceabilityMax,
          loudnessMin: queryFilters.loudnessMin,
          loudnessMax: queryFilters.loudnessMax,
          brightnessMin: queryFilters.brightnessMin,
          brightnessMax: queryFilters.brightnessMax,
          ...(queryFilters.key ? { key: queryFilters.key } : {}),
          ...(queryFilters.seedTrackId ? { seedTrackId: queryFilters.seedTrackId } : {}),
          limit: 200,
        },
      }),
    enabled: hasCriteria,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

  const candidates = useMemo<FocusedCandidate[]>(
    () => (hasCriteria ? (preview.data?.candidates ?? []) : []),
    [preview.data, hasCriteria],
  );

  const totalMatches = hasCriteria ? (preview.data?.total ?? 0) : 0;

  const visibleCandidates = useMemo(() => {
<<<<<<< Updated upstream
=======
    const songNeedle = songSearch.trim().toLowerCase();
    const artistNeedle = artistSearch.trim().toLowerCase();

    const rangeMatch = (value: number | null, min: number, max: number) => {
      if (value === null) return 1;
      if (value >= min && value <= max) return 1;
      const closest = Math.min(Math.abs(value - min), Math.abs(value - max));
      const span = Math.max(Math.abs(max - min), 1);
      return Math.max(0, 1 - closest / span);
    };

>>>>>>> Stashed changes
    const scored = candidates.map((candidate) => {
      let score = 0;
      let dataPoints = 0;

      if (tempoFilterEnabled && candidate.tempo !== null) {
        dataPoints += 1;
        score += rangeMatch(candidate.tempo, tempoMin, tempoMax);
      }

      if (energyFilterEnabled && candidate.energy !== null) {
        dataPoints += 1;
        score += rangeMatch(candidate.energy, energyMin, energyMax);
      }

      if (danceabilityFilterEnabled && candidate.danceability !== null) {
        dataPoints += 1;
        score += rangeMatch(candidate.danceability, danceabilityMin, danceabilityMax);
      }

      if (loudnessFilterEnabled && candidate.loudness !== null) {
        dataPoints += 1;
        score += rangeMatch(candidate.loudness, loudnessMin, loudnessMax);
      }

      if (brightnessFilterEnabled && candidate.brightness !== null) {
        dataPoints += 1;
        score += rangeMatch(candidate.brightness, brightnessMin, brightnessMax);
      }

      if (keyFilterEnabled && key !== "Any") {
        dataPoints += 1;
        if (candidate.songKey) {
          score += candidate.songKey.toUpperCase().startsWith(key.toUpperCase()) ? 1 : 0;
        } else {
          score += 0;
        }
      }

      const normalizedScore = dataPoints > 0 ? (score / dataPoints) * 100 : 100;
      return { candidate, score: normalizedScore };
    });

<<<<<<< Updated upstream
    return scored.sort((a, b) => b.score - a.score);
  }, [candidates, danceabilityFilterEnabled, danceabilityMax, danceabilityMin, energyFilterEnabled, energyMax, energyMin, key, keyFilterEnabled, tempoFilterEnabled, tempoMax, tempoMin]);

=======
    return scored
      .filter(({ songMatch, artistMatch }) => songMatch && artistMatch)
      .sort((a, b) => b.score - a.score);
  }, [artistSearch, brightnessFilterEnabled, brightnessMax, brightnessMin, candidates, danceabilityFilterEnabled, danceabilityMax, danceabilityMin, energyFilterEnabled, energyMax, energyMin, key, keyFilterEnabled, loudnessFilterEnabled, loudnessMax, loudnessMin, songSearch, tempoFilterEnabled, tempoMax, tempoMin]);
>>>>>>> Stashed changes
  const byUri = useMemo(
    () => new Map(candidates.map((candidate) => [candidate.uri, candidate])),
    [candidates],
  );

<<<<<<< Updated upstream
=======
  const numericRanges = useMemo(() => {
    const tempoValues = candidates.map((candidate) => candidate.tempo).filter((value): value is number => value !== null);
    const energyValues = candidates.map((candidate) => candidate.energy).filter((value): value is number => value !== null);
    const danceValues = candidates.map((candidate) => candidate.danceability).filter((value): value is number => value !== null);
    const loudnessValues = candidates.map((candidate) => candidate.loudness).filter((value): value is number => value !== null);
    const brightnessValues = candidates.map((candidate) => candidate.brightness).filter((value): value is number => value !== null);

    const rangeFor = (values: number[], fallbackMin: number, fallbackMax: number) => {
      if (values.length === 0) return { min: fallbackMin, max: fallbackMax };
      const min = Math.min(...values);
      const max = Math.max(...values);
      return { min, max };
    };

    return {
      tempo: rangeFor(tempoValues, 0, 220),
      energy: rangeFor(energyValues, 0, 1),
      danceability: rangeFor(danceValues, 0, 1),
      loudness: rangeFor(loudnessValues, -60, 0),
      brightness: rangeFor(brightnessValues, 0, 8000),
    };
  }, [candidates]);

  useEffect(() => {
    if (initializedRangeDefaults.current) return;
    if (candidates.length === 0) return;

    setTempoMin(numericRanges.tempo.min);
    setTempoMax(numericRanges.tempo.max);
    setEnergyMin(numericRanges.energy.min);
    setEnergyMax(numericRanges.energy.max);
    setDanceabilityMin(numericRanges.danceability.min);
    setDanceabilityMax(numericRanges.danceability.max);
    setLoudnessMin(numericRanges.loudness.min);
    setLoudnessMax(numericRanges.loudness.max);
    setBrightnessMin(numericRanges.brightness.min);
    setBrightnessMax(numericRanges.brightness.max);
    initializedRangeDefaults.current = true;
  }, [brightnessMax, brightnessMin, candidates.length, numericRanges.brightness.max, numericRanges.brightness.min, numericRanges.danceability.max, numericRanges.danceability.min, numericRanges.energy.max, numericRanges.energy.min, numericRanges.loudness.max, numericRanges.loudness.min, numericRanges.tempo.max, numericRanges.tempo.min]);

>>>>>>> Stashed changes
  // Drop picks that no longer match the current filters.
  const picked = useMemo(() => order.filter((uri) => byUri.has(uri)), [order, byUri]);


  function togglePick(uri: string) {
    setOrder((current) =>
      current.includes(uri) ? current.filter((value) => value !== uri) : [...current, uri],
    );
  }

  function move(uri: string, delta: number) {
    setOrder((current) => {
      const list = current.filter((value) => byUri.has(value));
      const index = list.indexOf(uri);
      const next = index + delta;
      if (index < 0 || next < 0 || next >= list.length) return current;
      const copy = [...list];
      const [item] = copy.splice(index, 1);
      copy.splice(next, 0, item!);
      return copy;
    });
  }

  function dropOn(targetUri: string) {
    if (!dragUri || dragUri === targetUri) return;
    setOrder((current) => {
      const list = current.filter((value) => byUri.has(value));
      const from = list.indexOf(dragUri);
      const to = list.indexOf(targetUri);
      if (from < 0 || to < 0) return current;
      const copy = [...list];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item!);
      return copy;
    });
    setDragUri(null);
  }

  function sortPicked(by: "tempo" | "energy" | "shuffle") {
    setOrder((current) => {
      const list = current.filter((value) => byUri.has(value));
      if (by === "shuffle") {
        const copy = [...list];
        for (let i = copy.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j]!, copy[i]!];
        }
        return copy;
      }
      return [...list].sort(
        (a, b) => (byUri.get(b)?.[by] ?? 0) - (byUri.get(a)?.[by] ?? 0),
      );
    });
  }

  const filtered = useMemo(() => {
    const items = playlists.data?.playlists ?? [];
    const needle = search.trim().toLowerCase();
    return needle ? items.filter((item) => item.name.toLowerCase().includes(needle)) : items;
  }, [playlists.data, search]);

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length >= MAX_SELECTED
          ? current
          : [...current, id],
    );
  }

  const results = report.data?.reports ?? [];
  const skipped = report.data?.skipped ?? [];
  const playlistName2 = (id: string) =>
    playlists.data?.playlists.find((item) => item.id === id)?.name ?? "Playlist";

  const filterFieldError = (value: number, min: number, max: number) => {
    if (!Number.isFinite(value)) return "Invalid";
    if (value < min || value > max) return "Out of range";
    return null;
  };

  const tempoMinError = filterFieldError(tempoMin, numericRanges.tempo.min, tempoMax);
  const tempoMaxError = filterFieldError(tempoMax, tempoMin, numericRanges.tempo.max);
  const energyMinError = filterFieldError(energyMin, numericRanges.energy.min, energyMax);
  const energyMaxError = filterFieldError(energyMax, energyMin, numericRanges.energy.max);
  const danceabilityMinError = filterFieldError(
    danceabilityMin,
    numericRanges.danceability.min,
    danceabilityMax,
  );
  const danceabilityMaxError = filterFieldError(
    danceabilityMax,
    danceabilityMin,
    numericRanges.danceability.max,
  );
  const loudnessMinError = filterFieldError(loudnessMin, numericRanges.loudness.min, loudnessMax);
  const loudnessMaxError = filterFieldError(loudnessMax, loudnessMin, numericRanges.loudness.max);
  const brightnessMinError = filterFieldError(
    brightnessMin,
    numericRanges.brightness.min,
    brightnessMax,
  );
  const brightnessMaxError = filterFieldError(
    brightnessMax,
    brightnessMin,
    numericRanges.brightness.max,
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <header>
          <h1 className="font-display text-2xl font-bold tracking-tight">Playlists</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick up to {MAX_SELECTED} playlists from your Spotify account and compare their audio
            profiles. Anything we haven&apos;t measured yet joins the enrichment queue automatically.
          </p>
        </header>

        <Panel title="Build a playlist" description="Match songs by tempo, energy, danceability and key. This pulls the closest audio profile from your tracked library and builds a Spotify playlist for it.">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs uppercase tracking-widest text-muted-foreground">
                  Playlist name
                </label>
                <Input value={playlistName} onChange={(event) => setPlaylistName(event.target.value)} />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Key
                  </label>
                  <button
                    type="button"
                    onClick={() => setKeyFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      keyFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {keyFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Select
                  value={keyFilterEnabled ? key : "Any"}
                  onValueChange={(value) => {
                    setKeyFilterEnabled(true);
                    setKey(value);
                  }}
                  disabled={!keyFilterEnabled}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Any key" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Any">Any key</SelectItem>
                    {[
                      "C",
                      "C#",
                      "D",
                      "D#",
                      "E",
                      "F",
                      "F#",
                      "G",
                      "G#",
                      "A",
                      "A#",
                      "B",
                    ].map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Tempo min ({fmt(numericRanges.tempo.min, 0)})
                  </label>
                  <button
                    type="button"
                    onClick={() => setTempoFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      tempoFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {tempoFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  min={numericRanges.tempo.min}
                  max={numericRanges.tempo.max}
                  value={tempoMin}
                  disabled={!tempoFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setTempoMin(nextValue);
                  }}
                />
                {tempoMinError ? (
                  <p className="mt-1 text-[10px] text-red-400">{tempoMinError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Tempo max ({fmt(numericRanges.tempo.max, 0)})
                  </label>
                  <button
                    type="button"
                    onClick={() => setTempoFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      tempoFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {tempoFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  min={numericRanges.tempo.min}
                  max={numericRanges.tempo.max}
                  value={tempoMax}
                  disabled={!tempoFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setTempoMax(nextValue);
                  }}
                />
                {tempoMaxError ? (
                  <p className="mt-1 text-[10px] text-red-400">{tempoMaxError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Energy min ({fmt(numericRanges.energy.min, 2)})
                  </label>
                  <button
                    type="button"
                    onClick={() => setEnergyFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      energyFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {energyFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min={numericRanges.energy.min}
                  max={numericRanges.energy.max}
                  value={energyMin}
                  disabled={!energyFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setEnergyMin(nextValue);
                  }}
                />
                {energyMinError ? (
                  <p className="mt-1 text-[10px] text-red-400">{energyMinError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Energy max ({fmt(numericRanges.energy.max, 2)})
                  </label>
                  <button
                    type="button"
                    onClick={() => setEnergyFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      energyFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {energyFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min={numericRanges.energy.min}
                  max={numericRanges.energy.max}
                  value={energyMax}
                  disabled={!energyFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setEnergyMax(nextValue);
                  }}
                />
                {energyMaxError ? (
                  <p className="mt-1 text-[10px] text-red-400">{energyMaxError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Dance min ({fmt(numericRanges.danceability.min, 2)})
                  </label>
                  <button
                    type="button"
                    onClick={() => setDanceabilityFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      danceabilityFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {danceabilityFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min={numericRanges.danceability.min}
                  max={numericRanges.danceability.max}
                  value={danceabilityMin}
                  disabled={!danceabilityFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setDanceabilityMin(nextValue);
                  }}
                />
                {danceabilityMinError ? (
                  <p className="mt-1 text-[10px] text-red-400">{danceabilityMinError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Dance max ({fmt(numericRanges.danceability.max, 2)})
                  </label>
                  <button
                    type="button"
                    onClick={() => setDanceabilityFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      danceabilityFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {danceabilityFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min={numericRanges.danceability.min}
                  max={numericRanges.danceability.max}
                  value={danceabilityMax}
                  disabled={!danceabilityFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setDanceabilityMax(nextValue);
                  }}
                />
                {danceabilityMaxError ? (
                  <p className="mt-1 text-[10px] text-red-400">{danceabilityMaxError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Loudness min ({fmt(numericRanges.loudness.min, 1, "dB")})
                  </label>
                  <button
                    type="button"
                    onClick={() => setLoudnessFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      loudnessFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {loudnessFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="0.1"
                  min={numericRanges.loudness.min}
                  max={numericRanges.loudness.max}
                  value={loudnessMin}
                  disabled={!loudnessFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setLoudnessMin(nextValue);
                  }}
                />
                {loudnessMinError ? (
                  <p className="mt-1 text-[10px] text-red-400">{loudnessMinError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Loudness max ({fmt(numericRanges.loudness.max, 1, "dB")})
                  </label>
                  <button
                    type="button"
                    onClick={() => setLoudnessFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      loudnessFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {loudnessFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="0.1"
                  min={numericRanges.loudness.min}
                  max={numericRanges.loudness.max}
                  value={loudnessMax}
                  disabled={!loudnessFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setLoudnessMax(nextValue);
                  }}
                />
                {loudnessMaxError ? (
                  <p className="mt-1 text-[10px] text-red-400">{loudnessMaxError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Brightness min ({fmt(numericRanges.brightness.min, 0, "Hz")})
                  </label>
                  <button
                    type="button"
                    onClick={() => setBrightnessFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      brightnessFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {brightnessFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="10"
                  min={numericRanges.brightness.min}
                  max={numericRanges.brightness.max}
                  value={brightnessMin}
                  disabled={!brightnessFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setBrightnessMin(nextValue);
                  }}
                />
                {brightnessMinError ? (
                  <p className="mt-1 text-[10px] text-red-400">{brightnessMinError}</p>
                ) : null}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs uppercase tracking-widest text-muted-foreground">
                    Brightness max ({fmt(numericRanges.brightness.max, 0, "Hz")})
                  </label>
                  <button
                    type="button"
                    onClick={() => setBrightnessFilterEnabled((current) => !current)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] transition ${
                      brightnessFilterEnabled
                        ? "border-primary/60 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {brightnessFilterEnabled ? "On" : "Off"}
                  </button>
                </div>
                <Input
                  type="number"
                  step="10"
                  min={numericRanges.brightness.min}
                  max={numericRanges.brightness.max}
                  value={brightnessMax}
                  disabled={!brightnessFilterEnabled}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (!Number.isFinite(nextValue)) return;
                    setBrightnessMax(nextValue);
                  }}
                />
                {brightnessMaxError ? (
                  <p className="mt-1 text-[10px] text-red-400">{brightnessMaxError}</p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <label className="mb-2 block text-xs uppercase tracking-widest text-muted-foreground">
                Number of tracks
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="number"
                  min={10}
                  max={100}
                  value={trackCount}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (Number.isNaN(nextValue)) return;
                    setTrackCount(Math.min(Math.max(nextValue, 10), 100));
                  }}
                  className="w-28"
                />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {!hasCriteria
                  ? "Turn on a filter or search for a song to see matches from your library."
                  : preview.isLoading
                    ? "Counting matching tracks…"
                    : preview.isError
                      ? "Match lookup failed — retry below."
                      : `${formatNumber(totalMatches)} tracks match these filters${
                          totalMatches < trackCount
                            ? ` — fewer than the ${trackCount} requested`
                            : ""
                        }.`}
              </p>


            </div>
            <Button
              disabled={buildPlaylist.isPending || (!hasCriteria && picked.length === 0)}
              onClick={() => {
                setCreated(null);
                void buildPlaylist.mutateAsync();
              }}
            >
              {buildPlaylist.isPending
                ? "Creating…"
                : picked.length > 0
                  ? `Create playlist with ${picked.length} tracks`
                  : `Create playlist (${trackCount})`}
            </Button>
          </div>

          {created && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/50 bg-primary/10 p-3 text-sm">
              <span>
                Created <span className="font-medium">{created.name}</span> with {created.count}{" "}
                tracks in your Spotify account.
              </span>
              <span className="flex items-center gap-2">
                <a
                  href={created.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-primary underline underline-offset-4"
                >
                  Open in Spotify
                </a>
                <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>
                  Dismiss
                </Button>
              </span>
            </div>
          )}


          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border/70 p-3">
              <div className="mb-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">Matching tracks</h3>
                    <p className="text-xs text-muted-foreground">
                      {preview.isLoading
                        ? "Loading matches…"
                        : `${picked.length} of ${formatNumber(candidates.length)} selected${
                            (preview.data?.total ?? 0) > candidates.length
                              ? ` · showing the top ${candidates.length} of ${formatNumber(preview.data?.total ?? 0)}`
                              : ""
                          }`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={candidates.length === 0}
                      onClick={() =>
                        setOrder(candidates.slice(0, trackCount).map((candidate) => candidate.uri))
                      }
                    >
                      Select {Math.min(trackCount, candidates.length) || ""}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={picked.length === 0}
                      onClick={() => setOrder([])}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-[10px] uppercase tracking-widest text-muted-foreground">
                    Find similar to a song or artist
                  </label>
                  <Input
                    value={librarySearch}
                    onChange={(event) => setLibrarySearch(event.target.value)}
                    placeholder="Search your library…"
                    className="h-9"
                  />
                  {seed && (
                    <div className="flex items-center gap-2 rounded-lg border border-primary/50 bg-primary/10 px-2 py-1.5 text-xs">
                      <span className="min-w-0 flex-1 truncate">
                        Similar to <span className="font-medium">{seed.name}</span>
                        {seed.artistName ? ` · ${seed.artistName}` : ""}
                      </span>
                      <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => setSeed(null)}>
                        Clear
                      </Button>
                    </div>
                  )}
                  {searchTerm.length > 0 && (libraryResults.data?.results.length ?? 0) > 0 && (
                    <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border/60 p-1">
                      {libraryResults.data?.results.map((result) => (
                        <li key={result.trackId}>
                          <button
                            type="button"
                            className="w-full truncate rounded px-2 py-1 text-left text-xs hover:bg-elevated/60"
                            onClick={() => {
                              setSeed(result);
                              setLibrarySearch("");
                            }}
                          >
                            {result.name}
                            <span className="text-muted-foreground">
                              {result.artistName ? ` · ${result.artistName}` : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

              </div>

              {preview.isLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 w-full" />
                  ))}
                </div>
              ) : preview.isError ? (
                <div className="space-y-3">
                  <EmptyState
                    title="Couldn't load matching tracks"
                    hint={
                      preview.error instanceof Error
                        ? preview.error.message
                        : "The match lookup failed. Try again."
                    }
                  />
                  <div className="flex justify-center">
                    <Button size="sm" variant="outline" onClick={() => void preview.refetch()}>
                      Retry
                    </Button>
                  </div>
                </div>
              ) : !hasCriteria ? (
                <EmptyState
                  title="Pick a filter to start"
                  hint="Turn on tempo, energy, danceability or key — or search for a song to find similar tracks in your library."
                />
              ) : visibleCandidates.length === 0 ? (
                <EmptyState
                  title="No measured tracks match"
                  hint="Widen the tempo, energy or danceability range, or pick a broader key."
                />


              ) : (
                <ul className="max-h-[26rem] space-y-1 overflow-y-auto pr-1">
                  {visibleCandidates.map(({ candidate, score }) => {
                    const active = picked.includes(candidate.uri);
                    const matchPct = Math.round(score);
                    const matchTone =
                      matchPct >= 80
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                        : matchPct >= 60
                          ? "bg-amber-500/15 text-amber-300 border-amber-400/30"
                          : "bg-rose-500/15 text-rose-300 border-rose-400/30";
                    return (
                      <li key={candidate.uri}>
                        <button
                          type="button"
                          onClick={() => togglePick(candidate.uri)}
                          aria-pressed={active}
                          className={`flex w-full items-center gap-3 rounded-lg border p-2 text-left transition ${
                            active
                              ? "border-primary/60 bg-primary/10"
                              : "border-transparent hover:bg-elevated/60"
                          }`}
                        >
                          {candidate.albumImage ? (
                            <img
                              src={candidate.albumImage}
                              alt=""
                              loading="lazy"
                              className="h-10 w-10 rounded object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 items-center justify-center rounded bg-elevated">
                              <Music4 className="h-4 w-4 text-muted-foreground" />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {candidate.name}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {candidate.artistName ?? "Unknown artist"}
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-[11px] leading-tight text-muted-foreground">
                            <span className={`mb-1 inline-flex rounded-full border px-1.5 py-0.5 font-medium ${matchTone}`}>
                              {matchPct}%
                            </span>
                            <span className="block">{fmt(candidate.tempo, 0, "BPM")}</span>
                            <span className="block">
                              {candidate.songKey ?? "—"} · E {fmt(candidate.energy, 2)} · D{" "}
                              {fmt(candidate.danceability, 2)}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-border/70 p-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Your tracklist</h3>
                  <p className="text-xs text-muted-foreground">
                    Drag to reorder — this is the exact order sent to Spotify.
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" disabled={picked.length < 2} onClick={() => sortPicked("tempo")}>
                    Tempo
                  </Button>
                  <Button size="sm" variant="outline" disabled={picked.length < 2} onClick={() => sortPicked("energy")}>
                    Energy
                  </Button>
                  <Button size="sm" variant="outline" disabled={picked.length < 2} onClick={() => sortPicked("shuffle")}>
                    Shuffle
                  </Button>
                </div>
              </div>

              {picked.length === 0 ? (
                <EmptyState
                  title="No songs picked yet"
                  hint="Tap tracks on the left to add them to your playlist."
                />
              ) : (
                <ol className="max-h-[26rem] space-y-1 overflow-y-auto pr-1">
                  {picked.map((uri, index) => {
                    const candidate = byUri.get(uri)!;
                    return (
                      <li
                        key={uri}
                        draggable
                        onDragStart={() => setDragUri(uri)}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={() => dropOn(uri)}
                        onDragEnd={() => setDragUri(null)}
                        className={`flex items-center gap-2 rounded-lg border border-border/60 bg-elevated/40 p-2 ${
                          dragUri === uri ? "opacity-50" : ""
                        }`}
                      >
                        <span className="w-6 shrink-0 text-center text-xs text-muted-foreground">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{candidate.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {candidate.artistName ?? "Unknown artist"} · {fmt(candidate.tempo, 0, "BPM")}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            aria-label="Move up"
                            disabled={index === 0}
                            onClick={() => move(uri, -1)}
                          >
                            ↑
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            aria-label="Move down"
                            disabled={index === picked.length - 1}
                            onClick={() => move(uri, 1)}
                          >
                            ↓
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            aria-label="Remove"
                            onClick={() => togglePick(uri)}
                          >
                            ×
                          </Button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        </Panel>


        <Panel
          title="Your Spotify playlists"
          description={`${formatNumber(playlists.data?.playlists.length ?? 0)} playlists · ${selected.length}/${MAX_SELECTED} selected`}
          action={
            <div className="flex items-center gap-2">
              {selected.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                disabled={selected.length === 0 || report.isPending}
                onClick={() => report.mutate(selected)}
              >
                {report.isPending ? "Analyzing…" : "Analyze"}
              </Button>
            </div>
          }
        >
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search playlists"
            className="mb-4 max-w-xs"
          />

          {playlists.data?.rateLimitedSeconds !== undefined && (
            <div className="mb-4 rounded-xl border border-border/70 bg-elevated/40 p-3 text-sm text-muted-foreground">
              Spotify is rate limiting this account. Showing what loaded so far — try again in about{" "}
              {Math.max(1, Math.round((playlists.data.rateLimitedSeconds ?? 0) / 60))} minutes.
            </div>
          )}

          {playlists.data?.needsReconnect && (
            <div className="mb-4 flex flex-col gap-3 rounded-xl border border-border/70 bg-elevated/40 p-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <p>
                Your Spotify connection needs playlist permissions before SoundMetrics can create
                or analyze playlists.
              </p>
              <Button
                size="sm"
                className="shrink-0"
                onClick={() => void navigate({ to: "/data" })}
              >
                Reconnect Spotify
              </Button>
            </div>
          )}

          {playlists.isLoading ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-16 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="space-y-3">
              <EmptyState
                title={
                  (playlists.data?.probeFailures ?? 0) > 0
                    ? "Couldn't verify your playlists right now"
                    : "No playlists found"
                }
                hint={
                  (playlists.data?.probeFailures ?? 0) > 0
                    ? "Spotify was slow or rate limited while checking your playlists. Retry in a moment."
                    : playlists.isError
                      ? "Spotify didn't respond. Retry in a moment."
                      : "If you just granted playlist access, reconnect Spotify from the Data page to refresh the permissions."
                }
              />
              <div className="flex justify-center">
                <Button size="sm" variant="outline" onClick={() => void playlists.refetch()}>
                  Retry
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((item) => {
                const active = selected.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggle(item.id)}
                    className={
                      "flex items-center gap-3 rounded-xl border p-3 text-left transition-colors " +
                      (active
                        ? "border-primary bg-primary/10"
                        : "border-border/70 bg-elevated/40 hover:border-border hover:bg-elevated")
                    }
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt=""
                        loading="lazy"
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated">
                        <ListMusic className="h-4 w-4 text-muted-foreground" />
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{item.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatNumber(item.tracks)} tracks
                        {item.owner ? ` · ${item.owner}` : ""}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Panel>

        {report.isError && (
          <Panel title="Analysis failed">
            <p className="text-sm text-muted-foreground">
              {report.error instanceof Error ? report.error.message : "Something went wrong."}
            </p>
            <Button size="sm" className="mt-3" onClick={() => report.mutate(selected)}>
              Try again
            </Button>
          </Panel>
        )}

        {report.isPending && <Skeleton className="h-64 w-full rounded-xl" />}

        {!report.isPending && skipped.length > 0 && (
          <Panel title="Some playlists couldn't be analyzed">
            <ul className="space-y-1 text-sm text-muted-foreground">
              {skipped.map((item) => (
                <li key={item.id}>
                  <span className="text-foreground">{playlistName2(item.id)}</span> — {item.reason}
                </li>
              ))}
            </ul>
            <Button
              size="sm"
              className="mt-3"
              onClick={() => void navigate({ to: "/data" })}
            >
              Reconnect Spotify
            </Button>
          </Panel>
        )}

        {!report.isPending &&
          report.isSuccess &&
          results.length > 0 &&
          results.every((row) => row.measuredTempo === 0 && row.measuredEnergy === 0) && (
            <Panel title="No measurements yet">
              <p className="text-sm text-muted-foreground">
                These playlists loaded fine, but none of their songs have tempo or energy readings
                yet. Leave the app open — the analyzer measures preview clips in the background.
              </p>
            </Panel>
          )}


        {results.length > 0 && !report.isPending && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Playlists"
                value={formatNumber(results.length)}
                icon={ListMusic}
                accent
              />
              <StatCard
                label="Tracks"
                value={formatNumber(results.reduce((sum, row) => sum + row.totalTracks, 0))}
                icon={Music4}
              />
              <StatCard
                label="Tempo measured"
                value={formatNumber(results.reduce((sum, row) => sum + row.measuredTempo, 0))}
                sub="tracks with a BPM reading"
                icon={Music4}
              />
              <StatCard
                label="Energy measured"
                value={formatNumber(results.reduce((sum, row) => sum + row.measuredEnergy, 0))}
                sub="from preview analysis"
                icon={Music4}
              />
            </div>

            {results.length > 1 && <Comparison results={results} />}

            {results.map((playlist, index) => (
              <PlaylistReport key={playlist.id} playlist={playlist} index={index} />
            ))}
          </>
        )}
      </div>
    </AppShell>
  );
}

function Comparison({ results }: { results: PlaylistAnalysis[] }) {
  const axes = [
    { key: "tempo" as const, label: "Tempo", max: 180 },
    { key: "energy" as const, label: "Energy", max: 1 },
    { key: "danceability" as const, label: "Danceability", max: 1 },
    { key: "brightness" as const, label: "Brightness", max: 6000 },
  ];

  const radarData = axes.map((axis) => {
    const point: Record<string, string | number> = { axis: axis.label };
    for (const playlist of results) {
      const value = playlist[axis.key].avg;
      point[playlist.name] = value === null ? 0 : Math.min(100, (value / axis.max) * 100);
    }
    return point;
  });

  return (
    <Panel
      title="Side by side"
      description="Averages normalised to a common scale, plus the raw numbers below."
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <ResponsiveContainer width="100%" height={280}>
          <RadarChart data={radarData} outerRadius="70%">
            <PolarGrid stroke="var(--color-border)" />
            <PolarAngleAxis
              dataKey="axis"
              tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
            />
            {results.map((playlist, index) => (
              <Radar
                key={playlist.id}
                name={playlist.name}
                dataKey={playlist.name}
                stroke={colorFor(index)}
                fill={colorFor(index)}
                fillOpacity={0.18}
              />
            ))}
            <Legend wrapperStyle={{ fontSize: 11 }} />
          </RadarChart>
        </ResponsiveContainer>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-widest text-muted-foreground">
                <th className="pb-2 pr-3 font-medium">Playlist</th>
                <th className="pb-2 pr-3 font-medium">Tracks</th>
                <th className="pb-2 pr-3 font-medium">Tempo</th>
                <th className="pb-2 pr-3 font-medium">Energy</th>
                <th className="pb-2 pr-3 font-medium">Dance</th>
                <th className="pb-2 font-medium">Loudness</th>
              </tr>
            </thead>
            <tbody>
              {results.map((playlist, index) => (
                <tr key={playlist.id} className="border-t border-border/70">
                  <td className="py-2 pr-3">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: colorFor(index) }}
                      />
                      <span className="max-w-[180px] truncate">{playlist.name}</span>
                    </span>
                  </td>
                  <td className="numeral py-2 pr-3">{formatNumber(playlist.totalTracks)}</td>
                  <td className="numeral py-2 pr-3">{fmt(playlist.tempo.avg, 0, "BPM")}</td>
                  <td className="numeral py-2 pr-3">{fmt(playlist.energy.avg, 2)}</td>
                  <td className="numeral py-2 pr-3">{fmt(playlist.danceability.avg, 2)}</td>
                  <td className="numeral py-2">{fmt(playlist.loudness.avg, 1, "dB")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}

function PlaylistReport({ playlist, index }: { playlist: PlaylistAnalysis; index: number }) {


  const coverage =
    playlist.totalTracks === 0
      ? 0
      : Math.round((playlist.measuredTempo / playlist.totalTracks) * 100);



  return (
    <Panel
      title={playlist.name}
      description={`${formatNumber(playlist.totalTracks)} tracks · ${formatNumber(
        playlist.measuredTempo,
      )} with tempo (${coverage}%) · median ${fmt(playlist.tempo.median, 0, "BPM")}`}
      action={
        playlist.image ? (
          <img src={playlist.image} alt="" className="h-10 w-10 rounded-lg object-cover" />
        ) : null
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Tempo spread
          </p>
          {playlist.tempoHistogram.length === 0 ? (
            <EmptyState
              title="No tempo readings yet"
              hint="Keep this tab open on the Data page to measure preview clips, or wait for the hourly lookup."
            />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={playlist.tempoHistogram}
                margin={{ top: 4, right: 4, left: -18, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="bucket"
                  tickLine={false}
                  axisLine={false}
                  stroke="var(--color-muted-foreground)"
                  fontSize={11}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  stroke="var(--color-muted-foreground)"
                  fontSize={11}
                />
                <Tooltip
                  cursor={{ fill: "var(--color-elevated)" }}
                  contentStyle={{
                    background: "var(--color-popover)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(value: number) => [formatNumber(value), "Tracks"]}
                  labelFormatter={(label: number) => `${label}–${label + 9} BPM`}
                />
                <Bar dataKey="tracks" fill={colorFor(index)} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Keys
          </p>
          <KeyDistribution
            data={playlist.keys.map((row) => ({
              songKey: row.songKey,
              plays: row.tracks,
              tracks: row.tracks,
            }))}
          />
        </div>
      </div>

      <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Tempo range</p>
          <p className="numeral mt-1 font-semibold">
            {fmt(playlist.tempo.min, 0)}–{fmt(playlist.tempo.max, 0, "BPM")}
          </p>
        </div>
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Fastest</p>
          <p className="mt-1 truncate font-medium">
            {playlist.extremes.fastest
              ? `${playlist.extremes.fastest.name} · ${fmt(playlist.extremes.fastest.tempo, 0, "BPM")}`
              : "—"}
          </p>
        </div>
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Slowest</p>
          <p className="mt-1 truncate font-medium">
            {playlist.extremes.slowest
              ? `${playlist.extremes.slowest.name} · ${fmt(playlist.extremes.slowest.tempo, 0, "BPM")}`
              : "—"}
          </p>
        </div>
        <div className="rounded-lg bg-elevated/50 p-3">
          <p className="text-xs text-muted-foreground">Top artists</p>
          <p className="mt-1 truncate font-medium">
            {playlist.topArtists
              .slice(0, 3)
              .map((artist) => artist.name)
              .join(", ") || "—"}
          </p>
        </div>
      </div>
    </Panel>
  );
}
