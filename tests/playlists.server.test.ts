import { describe, expect, test } from "bun:test";

import {
  isPlayablePlaylistSummary,
  metricStats,
  playlistEntryTrack,
  playlistTrackTotal,
  unavailablePlaylist,
} from "../src/lib/playlists.server";
import { matchesAudioProfile } from "../src/lib/playlists.functions";

describe("Spotify playlist response compatibility", () => {
  test("reads the current items total", () => {
    expect(playlistTrackTotal({ items: { total: 42 } })).toBe(42);
  });

  test("falls back to the legacy tracks total", () => {
    expect(playlistTrackTotal({ tracks: { total: 17 } })).toBe(17);
  });

  test("prefers the current item payload", () => {
    expect(
      playlistEntryTrack({
        item: { id: "current", name: "Current track" },
        track: { id: "legacy", name: "Legacy track" },
      }),
    ).toEqual({ id: "current", name: "Current track" });
  });

  test("accepts the legacy track payload", () => {
    expect(playlistEntryTrack({ track: { id: "legacy" } })).toEqual({ id: "legacy" });
  });

  test("keeps an empty playlist distinct from an unavailable playlist", () => {
    expect(playlistTrackTotal({ items: { total: 0 } })).toBe(0);
    expect(unavailablePlaylist("blocked", "Not available").unavailable).toBe("Not available");
  });

  test("hides Spotify-generated algorithmic and editorial playlists", () => {
    expect(isPlayablePlaylistSummary({ id: "spotify-generated", owner: { id: "spotify" } })).toBe(false);
    expect(isPlayablePlaylistSummary({ id: "user-playlist", owner: { id: "user-123" } })).toBe(true);
    expect(isPlayablePlaylistSummary({ id: "followed", owner: { id: "other-user" } }, "user-123")).toBe(true);
  });
});

describe("playlist metric stats", () => {
  test("calculates even and odd medians without unsafe array access", () => {
    expect(metricStats([80, 100, 120]).median).toBe(100);
    expect(metricStats([80, 100, 120, 140]).median).toBe(110);
  });
});

describe("focused playlist matching", () => {
  test("matches songs inside the requested tempo, energy, danceability and key ranges", () => {
    expect(
      matchesAudioProfile(
        {
          tempo: 118,
          energy: 0.74,
          danceability: 0.65,
          songKey: "C",
        },
        {
          tempoMin: 100,
          tempoMax: 130,
          energyMin: 0.6,
          energyMax: 0.9,
          danceabilityMin: 0.5,
          danceabilityMax: 0.8,
          key: "C",
        },
      ),
    ).toBe(true);

    expect(
      matchesAudioProfile(
        {
          tempo: 152,
          energy: 0.2,
          danceability: 0.3,
          songKey: "A",
        },
        {
          tempoMin: 100,
          tempoMax: 130,
          energyMin: 0.6,
          energyMax: 0.9,
          danceabilityMin: 0.5,
          danceabilityMax: 0.8,
          key: "C",
        },
      ),
    ).toBe(false);
  });

  test("matches root-key labels even when mode text or enharmonic spellings are present", () => {
    expect(
      matchesAudioProfile(
        {
          tempo: 118,
          energy: 0.74,
          danceability: 0.65,
          songKey: "C# major",
        },
        {
          tempoMin: 100,
          tempoMax: 130,
          energyMin: 0.6,
          energyMax: 0.9,
          danceabilityMin: 0.5,
          danceabilityMax: 0.8,
          key: "C#",
        },
      ),
    ).toBe(true);

    expect(
      matchesAudioProfile(
        {
          tempo: 118,
          energy: 0.74,
          danceability: 0.65,
          songKey: "Eb minor",
        },
        {
          tempoMin: 100,
          tempoMax: 130,
          energyMin: 0.6,
          energyMax: 0.9,
          danceabilityMin: 0.5,
          danceabilityMax: 0.8,
          key: "D#",
        },
      ),
    ).toBe(true);
  });

  test("keeps tracks visible when filters are wide open and some metrics are missing", () => {
    expect(
      matchesAudioProfile(
        {
          tempo: 118,
          energy: null,
          danceability: 0.65,
          songKey: null,
        },
        {
          tempoMin: 0,
          tempoMax: 300,
          energyMin: 0,
          energyMax: 1,
          danceabilityMin: 0,
          danceabilityMax: 1,
          key: null,
        },
      ),
    ).toBe(true);
  });

  test("matches tracks against loudness and brightness ranges", () => {
    expect(
      matchesAudioProfile(
        {
          tempo: 118,
          energy: 0.74,
          danceability: 0.65,
          loudness: -12,
          brightness: 4200,
          songKey: "C",
        } as any,
        {
          tempoMin: 100,
          tempoMax: 130,
          energyMin: 0.6,
          energyMax: 0.9,
          danceabilityMin: 0.5,
          danceabilityMax: 0.8,
          loudnessMin: -20,
          loudnessMax: -5,
          brightnessMin: 3000,
          brightnessMax: 5000,
          key: "C",
        } as any,
      ),
    ).toBe(true);

    expect(
      matchesAudioProfile(
        {
          tempo: 118,
          energy: 0.74,
          danceability: 0.65,
          loudness: -1,
          brightness: 9000,
          songKey: "C",
        } as any,
        {
          tempoMin: 100,
          tempoMax: 130,
          energyMin: 0.6,
          energyMax: 0.9,
          danceabilityMin: 0.5,
          danceabilityMax: 0.8,
          loudnessMin: -20,
          loudnessMax: -5,
          brightnessMin: 3000,
          brightnessMax: 5000,
          key: "C",
        } as any,
      ),
    ).toBe(false);
  });
});
