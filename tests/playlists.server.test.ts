import { describe, expect, test } from "bun:test";

import {
  isPlayablePlaylistSummary,
  metricStats,
  playlistEntryTrack,
  playlistTrackTotal,
  unavailablePlaylist,
} from "../src/lib/playlists.server";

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
