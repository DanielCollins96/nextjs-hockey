import { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ClickableImage } from "./ImageModal";
import PlayerSearchPicker from "./PlayerSearchPicker";
import { useSimilarPlayers } from "./SimilarPlayers";
import { formatCurrency, toNumber } from "../lib/format";
import {
  awardCounts,
  compareWinners,
  formatCompareSeason,
  isNhlSeasonInProgress,
  majorityPosition,
  MAX_COMPARE_PLAYERS,
  mergeNhlSeasons,
  mergeNhlSeasonsByAge,
  playerHeadshotUrl,
  playersMissingAge,
  playoffCareerCompareRows,
  regularCareerCompareRows,
  seasonCellValue,
  seasonCompareColumns,
  teamAbbrevFromName,
} from "../lib/player-compare";
import {
  currentTeamFromStats,
  formatHeight,
  formatStatValue,
  formatToi,
  formatWeight,
  hasDraftData,
  isGoaliePosition,
} from "../lib/player-stats";
import { playerUrl, teamUrl } from "../lib/routes";

const SIMILAR_PLAYER_LIMIT = 5;

function formatCompareStat(value, row) {
  if (value === null || value === undefined || value === "") return "-";
  if (row?.format === "toi") return formatToi(value);
  if (row?.signed) {
    const number = toNumber(value);
    if (number === null) return "-";
    return number > 0 ? `+${number}` : String(number);
  }
  return formatStatValue(value, row?.digits || 0);
}

function winnerClass(isWinner, emphasize = false) {
  if (isWinner) return "font-bold text-emerald-600 dark:text-emerald-300";
  if (emphasize) return "font-bold text-slate-950 dark:text-white";
  return "text-slate-800 dark:text-slate-100";
}

function formatBirthdate(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value || "-";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatShoots(value) {
  const code = String(value || "").toUpperCase();
  if (code === "R") return "Right";
  if (code === "L") return "Left";
  return value || "-";
}

function formatReasonLabel(player) {
  const reasons = Array.isArray(player?.reasons) ? player.reasons.filter(Boolean) : [];
  const text = reasons.length > 0 ? reasons.join(", ") : "profile match";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function currentTeamMeta(side) {
  const fromStats = currentTeamFromStats(side?.stats);
  const name = fromStats?.["team.name"] || side?.person?.fullTeamName || "";
  const id = fromStats?.["team.id"] || side?.person?.currentTeamId || null;
  return {
    name,
    id,
    abbrev: teamAbbrevFromName(name) || name,
  };
}

function compareGridStyle(count) {
  return {
    gridTemplateColumns: `minmax(6.75rem, 9.25rem) repeat(${Math.max(count, 1)}, minmax(10.5rem, 1fr))`,
  };
}

function Headshot({ id, name, sizeClassName, clickable = false }) {
  const src = playerHeadshotUrl(id);
  const frame = `relative block shrink-0 overflow-hidden rounded-full border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 ${sizeClassName}`;

  if (clickable) {
    return (
      <ClickableImage
        src={src}
        alt={`${name} headshot`}
        containerClassName={frame}
        className="object-cover"
      />
    );
  }

  return (
    <span className={frame}>
      <Image src={src} alt={`${name} headshot`} fill className="object-cover" unoptimized />
    </span>
  );
}

function AlignToggle({ align, onAlignChange }) {
  return (
    <div className="inline-flex rounded-md border border-slate-300 p-0.5 dark:border-slate-600" role="group" aria-label="Compare seasons by">
      {[
        { id: "season", label: "By season" },
        { id: "age", label: "By age" },
      ].map((option) => {
        const active = align === option.id;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onAlignChange?.(option.id)}
            className={`rounded px-2.5 py-1 text-xs font-semibold ${
              active
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
            aria-pressed={active}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function SectionHeader({ title, meta, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
      <h2 className="text-sm font-bold text-slate-950 dark:text-white">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {meta ? <span className="text-xs text-slate-500 dark:text-slate-400">{meta}</span> : null}
        {children}
      </div>
    </div>
  );
}

function CompareRow({ count, label, hint, children, emphasize = false }) {
  return (
    <div
      className="grid items-start gap-x-3 border-t border-slate-200 px-3 py-2 dark:border-slate-700"
      style={compareGridStyle(count)}
    >
      <div className="sticky left-0 z-10 bg-white pr-2 dark:bg-slate-950">
        <p className={`text-sm leading-snug ${emphasize ? "font-bold text-slate-950 dark:text-white" : "text-slate-600 dark:text-slate-300"}`}>
          {label}
        </p>
        {hint ? <p className="text-[11px] text-slate-400 dark:text-slate-500">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function seasonCompareStats(isGoalie) {
  if (isGoalie) {
    return [
      { key: "games", label: "GP" },
      { key: "wins", label: "W", emphasize: true },
      { key: "losses", label: "L", lowerIsBetter: true },
      { key: "gaa", label: "GAA", digits: 2, lowerIsBetter: true },
      { key: "savePct", label: "SV%", digits: 3 },
    ];
  }

  return [
    { key: "games", label: "GP" },
    { key: "goals", label: "G" },
    { key: "assists", label: "A" },
    { key: "points", label: "P", emphasize: true },
  ];
}

function seasonStatWinners(rows, selected, mixedPositions, loading) {
  if (mixedPositions || loading || selected.length === 0) {
    return selected.map(() => ({}));
  }

  const stats = seasonCompareStats(isGoaliePosition(selected[0].person.position));
  const flagsByKey = Object.fromEntries(
    stats.map((stat) => [
      stat.key,
      compareWinners(
        rows.map((row, index) => {
          if (!row) return null;
          const columns = seasonCompareColumns(isGoaliePosition(selected[index].person.position));
          return seasonCellValue(row, columns.find((column) => column.key === stat.key));
        }),
        { lowerIsBetter: stat.lowerIsBetter }
      ),
    ])
  );

  return selected.map((_, index) => (
    Object.fromEntries(stats.map((stat) => [stat.key, flagsByKey[stat.key][index]]))
  ));
}

function SeasonSummary({ row, isGoalie, loading, winners = {} }) {
  if (loading) return <span className="text-slate-400">—</span>;
  if (!row) return <span className="text-slate-400">—</span>;

  const columns = seasonCompareColumns(isGoalie);
  const stats = seasonCompareStats(isGoalie);

  return (
    <p className="text-sm tabular-nums leading-snug text-slate-700 dark:text-slate-200">
      {stats.map((stat, index) => {
        const column = columns.find((item) => item.key === stat.key);
        const value = formatStatValue(seasonCellValue(row, column), stat.digits || 0);
        return (
          <span key={stat.key}>
            {index > 0 ? " · " : ""}
            <span className={winnerClass(winners[stat.key], stat.emphasize)}>
              {value} {stat.label}
            </span>
          </span>
        );
      })}
    </p>
  );
}

function SimilarPlayerList({
  playerId,
  excludeIds,
  canAdd,
  onSelect,
}) {
  const { loading, players } = useSimilarPlayers(playerId, {
    limit: SIMILAR_PLAYER_LIMIT,
    excludeIds,
  });
  const visible = players.slice(0, SIMILAR_PLAYER_LIMIT);

  if (loading && visible.length === 0) {
    return <p className="text-xs text-slate-500 dark:text-slate-400">Finding similar players...</p>;
  }

  if (visible.length === 0) {
    return <p className="text-xs text-slate-400">No similar players found.</p>;
  }

  return (
    <ul className="space-y-1.5">
      {visible.map((player) => {
        const content = (
          <>
            <Headshot id={player.id} name={player.name} sizeClassName="h-7 w-7" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-blue-700 dark:text-blue-300">
                {player.name}
              </span>
              <span className="flex items-baseline justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate">{formatReasonLabel(player)}</span>
                <span className="shrink-0 tabular-nums">{player.similarity}%</span>
              </span>
            </span>
          </>
        );

        return (
          <li key={player.id}>
            {canAdd ? (
              <button
                type="button"
                onClick={() => onSelect?.(player)}
                className="flex w-full items-center gap-2 rounded-md px-0.5 py-0.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900"
              >
                {content}
              </button>
            ) : (
              <Link
                prefetch={false}
                href={player.href || playerUrl(player.name, player.id)}
                className="flex w-full items-center gap-2 rounded-md px-0.5 py-0.5 hover:bg-slate-50 dark:hover:bg-slate-900"
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function DraftValue({ person }) {
  if (!person) return "-";
  if (!hasDraftData(person.draft_seasons)) return "Undrafted";

  const year = Array.isArray(person.draft_seasons)
    ? person.draft_seasons.filter(Boolean).join(", ")
    : person.draft_seasons;
  const team = person.displayAbbrev ? ` ${person.displayAbbrev}` : "";
  const pick = person.ordinalPick ? ` · ${person.ordinalPick} overall` : "";

  return (
    <span className="leading-snug">
      <Link
        prefetch={false}
        href={`/drafts/${year}`}
        className="text-blue-700 hover:underline dark:text-blue-300"
      >
        {year}
      </Link>
      {`${team}${pick}`}
    </span>
  );
}

function AwardsList({ awards, loading }) {
  if (loading) return "—";
  const rows = awardCounts(awards);
  if (rows.length === 0) return "None";
  return rows.map((award) => `${award.name}${award.count > 1 ? ` (${award.count})` : ""}`).join(", ");
}

function EmptyCompareState({ excludeIds, preferPosition, onAddPlayer }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-950">
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
        Search two to four NHL players to compare season results, career totals, and profiles.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <PlayerSearchPicker
          onSelect={onAddPlayer}
          excludeIds={excludeIds}
          preferPosition={preferPosition}
          placeholder="Add first player..."
          autoFocus
        />
        <PlayerSearchPicker
          onSelect={onAddPlayer}
          excludeIds={excludeIds}
          preferPosition={preferPosition}
          placeholder="Add second player..."
        />
      </div>
    </div>
  );
}

export default function PlayerCompareView({
  players = [],
  align = "season",
  onAlignChange,
  onChangePlayer,
  onAddPlayer,
  onRemovePlayer,
  onReverseOrder,
}) {
  const selected = players.filter((side) => side?.person);
  const excludeIds = selected.map((side) => side.person.playerId);
  const preferPosition = majorityPosition(selected);
  const canAdd = selected.length < MAX_COMPARE_PLAYERS;
  const goalieFlags = selected.map((side) => isGoaliePosition(side.person.position));
  const mixedPositions = selected.length >= 2 && goalieFlags.some(Boolean) !== goalieFlags.every(Boolean);
  const sameType = selected.length >= 1 && !mixedPositions;
  const allGoalies = sameType && goalieFlags[0];
  const seasonRows = selected.length > 0 ? mergeNhlSeasons(selected.map((side) => side.stats)) : [];
  const ageRows = selected.length > 0
    ? mergeNhlSeasonsByAge(
      selected.map((side) => side.stats),
      selected.map((side) => side.person?.birthdate || side.person?.birthDate)
    )
    : [];
  const alignedRows = align === "age" ? ageRows : seasonRows;
  const missingAgePlayers = align === "age" ? playersMissingAge(selected, ageRows) : [];
  const loading = selected.some((side) => side.loading);
  const [adding, setAdding] = useState(selected.length === 1);
  const [changingIndex, setChangingIndex] = useState(null);
  const headerScrollRef = useRef(null);
  const bodyScrollRef = useRef(null);
  const syncingScrollRef = useRef(false);
  const count = selected.length;
  const matchupLabel = mixedPositions ? "NHL players" : allGoalies ? "NHL goalies" : "NHL skaters";
  const legend = allGoalies
    ? "GP Games played · W Wins · L Losses · GAA Goals against average · SV% Save percentage"
    : mixedPositions
      ? "Skater and goalie stats stay in each player's own columns."
      : "GP Games played · G Goals · A Assists · P Points";

  const syncHorizontalScroll = (source, target) => {
    if (!source || !target || syncingScrollRef.current) return;
    syncingScrollRef.current = true;
    target.scrollLeft = source.scrollLeft;
    syncingScrollRef.current = false;
  };

  const addPlayer = (player) => {
    onAddPlayer?.(player);
    setAdding(false);
    setChangingIndex(null);
  };

  const changePlayer = (index, player) => {
    onChangePlayer?.(index, player);
    setChangingIndex(null);
  };

  if (selected.length === 0) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 dark:text-white">Compare NHL players</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            0 of {MAX_COMPARE_PLAYERS} players · Compare season results, career totals and player profiles.
          </p>
        </div>
        <EmptyCompareState excludeIds={excludeIds} preferPosition={preferPosition} onAddPlayer={addPlayer} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 dark:text-white">Compare NHL players</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {selected.length} of {MAX_COMPARE_PLAYERS} players · Compare season results, career totals and player profiles.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selected.length >= 2 && (
            <button
              type="button"
              onClick={() => onReverseOrder?.()}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reverse order
            </button>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={() => {
                setAdding((open) => !open);
                setChangingIndex(null);
              }}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              + Add player
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Source: hocke.ca · {legend}
      </p>

      {(adding || selected.length === 1) && canAdd && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
          <PlayerSearchPicker
            onSelect={addPlayer}
            excludeIds={excludeIds}
            preferPosition={preferPosition}
            placeholder="Search a player to add..."
            autoFocus={adding}
          />
        </div>
      )}

      {changingIndex !== null && selected[changingIndex] && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
          <p className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Change {selected[changingIndex].person.player_name}
          </p>
          <PlayerSearchPicker
            onSelect={(player) => changePlayer(changingIndex, player)}
            excludeIds={excludeIds.filter((id) => String(id) !== String(selected[changingIndex].person.playerId))}
            preferPosition={selected[changingIndex].person.position}
            placeholder="Search another player..."
            autoFocus
          />
        </div>
      )}

      {mixedPositions && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          These players play different positions. Career numbers stay in each player&apos;s own stat set.
        </p>
      )}

      {/* Header and body scroll sideways separately so the names can stay pinned. */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950">
        <div
          ref={headerScrollRef}
          className="sticky top-0 z-20 overflow-x-auto rounded-t-xl border-b border-slate-200 bg-slate-50 shadow-sm dark:border-slate-700 dark:bg-slate-900"
          onScroll={(event) => syncHorizontalScroll(event.currentTarget, bodyScrollRef.current)}
        >
          <div
            className={`grid items-start gap-x-3 px-3 py-3 ${count >= 3 ? "min-w-[52rem]" : "min-w-0"}`}
            style={compareGridStyle(count)}
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Matchup</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{matchupLabel}</p>
            </div>
            {selected.map((side, index) => {
              const person = side.person;
              const name = person.player_name || "Player";
              const team = currentTeamMeta(side);
              return (
                <div key={person.playerId} className="min-w-0">
                  <div className="flex items-start gap-2">
                    <Headshot id={person.playerId} name={name} sizeClassName="h-11 w-11" clickable />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
                        <Link
                          prefetch={false}
                          href={playerUrl(name, person.playerId)}
                          className="min-w-0 text-base font-bold leading-tight break-words text-slate-950 hover:underline dark:text-white"
                        >
                          {name}
                        </Link>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setChangingIndex(index);
                              setAdding(false);
                            }}
                            className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300"
                          >
                            Change
                          </button>
                          {selected.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onRemovePlayer?.(index)}
                              aria-label={`Remove ${name}`}
                              className="text-sm text-slate-400 hover:text-slate-800 dark:hover:text-white"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {team.name && team.id ? (
                          <Link prefetch={false} href={teamUrl(team.name, team.id)} className="hover:underline">
                            {team.abbrev || team.name}
                          </Link>
                        ) : (
                          team.abbrev || (side.loading ? "Loading" : "-")
                        )}
                        {` · ${person.position || "-"} · ${person.sweaterNumber ? `#${person.sweaterNumber}` : "#-"}`}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          ref={bodyScrollRef}
          className="overflow-x-auto rounded-b-xl"
          onScroll={(event) => syncHorizontalScroll(event.currentTarget, headerScrollRef.current)}
        >
          <div className={count >= 3 ? "min-w-[52rem]" : "min-w-0"}>
            <div
              className="grid items-start gap-x-3 px-3 py-3"
              style={compareGridStyle(count)}
            >
              <div className="sticky left-0 z-10 bg-white pr-2 dark:bg-slate-950">
                <p className="text-sm font-bold text-slate-950 dark:text-white">Similar players</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">Career profile match</p>
              </div>
              {selected.map((side) => (
                <SimilarPlayerList
                  key={`similar-${side.person.playerId}`}
                  playerId={side.person.playerId}
                  excludeIds={excludeIds}
                  canAdd={canAdd}
                  onSelect={addPlayer}
                />
              ))}
            </div>

            <SectionHeader title={align === "age" ? "Season by age" : "Season by season"} meta="Regular season">
              <AlignToggle align={align} onAlignChange={onAlignChange} />
            </SectionHeader>

            {align === "age" && missingAgePlayers.length > 0 && (
              <p className="border-t border-slate-200 px-3 py-2 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Age is unavailable for {missingAgePlayers.map((side) => side.person.player_name).join(", ")}; their columns stay blank in this view.
              </p>
            )}

            {loading ? (
              <p className="border-t border-slate-200 px-3 py-3 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Loading season stats...
              </p>
            ) : alignedRows.length === 0 ? (
              <p className="border-t border-slate-200 px-3 py-3 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                {align === "age"
                  ? "No age-aligned NHL seasons to compare. Birthdate or season age is missing."
                  : "No NHL seasons to compare."}
              </p>
            ) : (
              alignedRows.map((entry) => {
                const winners = seasonStatWinners(entry.rows, selected, mixedPositions, loading);
                const seasonLabel = align === "age" ? entry.label : formatCompareSeason(entry.season);
                const inProgress = align !== "age" && isNhlSeasonInProgress(entry.season);

                return (
                  <CompareRow
                    key={align === "age" ? `age-${entry.age}` : entry.season}
                    count={count}
                    label={inProgress ? `${seasonLabel} · in progress` : seasonLabel}
                  >
                    {entry.rows.map((row, index) => (
                      <div key={`${seasonLabel}-${selected[index].person.playerId}`} className="min-w-0">
                        {align === "age" && row ? (
                          <p className="mb-0.5 text-[11px] text-slate-400">{formatCompareSeason(row.season)}</p>
                        ) : null}
                        <SeasonSummary
                          row={row}
                          isGoalie={isGoaliePosition(selected[index].person.position)}
                          loading={loading}
                          winners={winners[index]}
                        />
                      </div>
                    ))}
                  </CompareRow>
                );
              })
            )}

            {sameType && (
              <>
                <SectionHeader title="NHL career totals" meta="Regular season" />
                {regularCareerCompareRows(allGoalies).map((row) => {
                  const values = selected.map((side) => side.totals?.[row.key]);
                  const winners = loading
                    ? selected.map(() => false)
                    : compareWinners(values, { lowerIsBetter: row.lowerIsBetter });
                  return (
                    <CompareRow key={row.key} count={count} label={row.label} emphasize={row.emphasize}>
                      {values.map((value, index) => (
                        <p
                          key={`${row.key}-${selected[index].person.playerId}`}
                          className={`text-sm tabular-nums ${winnerClass(winners[index], row.emphasize)}`}
                        >
                          {loading ? "—" : formatCompareStat(value, row)}
                        </p>
                      ))}
                    </CompareRow>
                  );
                })}

                <SectionHeader title="NHL playoffs" meta="Career totals" />
                {playoffCareerCompareRows(allGoalies).map((row) => {
                  const values = selected.map((side) => side.totals?.[row.key]);
                  const winners = loading
                    ? selected.map(() => false)
                    : compareWinners(values, { lowerIsBetter: row.lowerIsBetter });
                  return (
                    <CompareRow key={row.key} count={count} label={row.label} emphasize={row.emphasize}>
                      {values.map((value, index) => (
                        <p
                          key={`${row.key}-${selected[index].person.playerId}`}
                          className={`text-sm tabular-nums ${winnerClass(winners[index], row.emphasize)}`}
                        >
                          {loading ? "—" : formatCompareStat(value, row)}
                        </p>
                      ))}
                    </CompareRow>
                  );
                })}
              </>
            )}

            {mixedPositions && (
              <>
                <SectionHeader title="NHL career totals" meta="Regular season" />
                {selected.map((side) => (
                  <div key={`mixed-career-${side.person.playerId}`} className="border-t border-slate-200 px-3 py-2 dark:border-slate-700">
                    <p className="mb-1 text-sm font-bold text-slate-950 dark:text-white">{side.person.player_name}</p>
                    {regularCareerCompareRows(isGoaliePosition(side.person.position)).map((row) => (
                      <div key={row.key} className="flex items-center justify-between py-0.5 text-sm">
                        <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                        <span className="tabular-nums text-slate-900 dark:text-white">
                          {side.loading ? "—" : formatCompareStat(side.totals?.[row.key], row)}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </>
            )}

            <SectionHeader title="Bio, contract & awards" />
            <CompareRow count={count} label="Born / nationality">
              {selected.map((side) => (
                <p key={`born-${side.person.playerId}`} className="text-sm text-slate-800 dark:text-slate-100">
                  {`${formatBirthdate(side.person.birthdate || side.person.birthDate)} · ${side.person.birthCountry || "-"}`}
                </p>
              ))}
            </CompareRow>
            <CompareRow count={count} label="Height / weight">
              {selected.map((side) => (
                <p key={`size-${side.person.playerId}`} className="text-sm text-slate-800 dark:text-slate-100">
                  {`${formatHeight(side.person)} · ${formatWeight(side.person)}`}
                </p>
              ))}
            </CompareRow>
            <CompareRow count={count} label={allGoalies ? "Catches" : mixedPositions ? "Shoots / catches" : "Shoots"}>
              {selected.map((side) => (
                <p key={`shoots-${side.person.playerId}`} className="text-sm text-slate-800 dark:text-slate-100">
                  {formatShoots(side.person.shootsCatches)}
                </p>
              ))}
            </CompareRow>
            <CompareRow count={count} label="Draft">
              {selected.map((side) => (
                <p key={`draft-${side.person.playerId}`} className="text-sm text-slate-800 dark:text-slate-100">
                  <DraftValue person={side.person} />
                </p>
              ))}
            </CompareRow>
            <CompareRow count={count} label="Cap hit">
              {selected.map((side) => (
                <p key={`cap-${side.person.playerId}`} className="text-sm text-slate-800 dark:text-slate-100">
                  {side.currentContract ? formatCurrency(side.currentContract.cap_hit) : "-"}
                </p>
              ))}
            </CompareRow>
            <CompareRow count={count} label="Awards">
              {selected.map((side) => (
                <p key={`awards-${side.person.playerId}`} className="text-sm leading-snug text-slate-800 dark:text-slate-100">
                  <AwardsList awards={side.awards} loading={side.loading} />
                </p>
              ))}
            </CompareRow>
          </div>
        </div>
      </div>
    </div>
  );
}
