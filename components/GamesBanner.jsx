import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import { FaChevronLeft, FaChevronRight, FaRegCommentDots } from "react-icons/fa";
import { fetchReplyCounts } from "../lib/forum-api";
import { teamUrl } from "../lib/routes";
import { calendarDateString, DEFAULT_CALENDAR_TIMEZONE, rememberViewerTimeZone } from "../lib/format";

function formatDate(dateString) {
  const date = new Date(dateString + "T12:00:00");
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDateForDisplay(dateString) {
  const date = new Date(dateString + "T12:00:00");
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function getGameStatus(game) {
  const state = game.gameState;

  if (state === "FINAL" || state === "OFF") {
    const periodType = game.gameOutcome_lastPeriodType;
    if (periodType === "OT") return "FINAL/OT";
    if (periodType === "SO") return "FINAL/SO";
    return "FINAL";
  }

  if (state === "LIVE" || state === "CRIT") {
    return "LIVE";
  }

  if (state === "FUT" || state === "PRE") {
    const startTime = new Date(game.startTimeUTC);
    return startTime.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short"
    });
  }

  return state;
}

function GameCard({ game, showCommentMeta = false, commentCount = 0 }) {
  const router = useRouter();
  const gamePath = `/games/${game.id}`;
  const status = getGameStatus(game);
  const isLive = game.gameState === "LIVE" || game.gameState === "CRIT";
  const isScheduled = game.gameState === "FUT" || game.gameState === "PRE";

  const awayTeamLink = game.awayTeam_dbId ? teamUrl(game.awayTeam_abbrev, game.awayTeam_dbId) : null;
  const homeTeamLink = game.homeTeam_dbId ? teamUrl(game.homeTeam_abbrev, game.homeTeam_dbId) : null;

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={() => router.push(gamePath)}
      onFocus={() => router.prefetch(gamePath)}
      onMouseEnter={() => router.prefetch(gamePath)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          router.push(gamePath);
        }
      }}
      className="flex w-32 flex-shrink-0 cursor-pointer flex-col justify-center self-stretch border-r border-gray-200 bg-white px-2.5 py-1.5 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700 sm:w-40 sm:px-3"
    >
      <div className={`text-[10px] sm:text-xs font-semibold mb-1 ${isLive ? "text-red-500" : "text-gray-500 dark:text-gray-400"} ${showCommentMeta ? "flex items-center justify-between" : ""}`}>
        <span>{status}</span>
        {showCommentMeta && (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400"
            title="Open game thread"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              router.push(`${gamePath}#thread`);
            }}
          >
            <FaRegCommentDots className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
            {commentCount}
          </button>
        )}
      </div>

      {/* Away Team */}
      <div className="flex items-center justify-between mb-0.5">
        {awayTeamLink ? (
          <Link prefetch={false}
            href={awayTeamLink}
            className="flex items-center gap-1 sm:gap-2 hover:opacity-70"
            onClick={(event) => event.stopPropagation()}
          >
            <TeamLogo logo={game.awayTeam_darkLogo} abbrev={game.awayTeam_abbrev} />
            <span className="text-sm sm:text-base font-medium dark:text-white">{game.awayTeam_abbrev}</span>
          </Link>
        ) : (
          <span className="flex items-center gap-1 sm:gap-2">
            <TeamLogo logo={game.awayTeam_darkLogo} abbrev={game.awayTeam_abbrev} />
            <span className="text-sm sm:text-base font-medium dark:text-white">{game.awayTeam_abbrev}</span>
          </span>
        )}
        <span className={`font-bold text-sm sm:text-lg ${!isScheduled ? "dark:text-white" : "text-gray-400 dark:text-gray-500"}`}>
          {!isScheduled ? game.awayTeam_score : ""}
        </span>
      </div>

      {/* Home Team */}
      <div className="flex items-center justify-between">
        {homeTeamLink ? (
          <Link prefetch={false}
            href={homeTeamLink}
            className="flex items-center gap-1 sm:gap-2 hover:opacity-70"
            onClick={(event) => event.stopPropagation()}
          >
            <TeamLogo logo={game.homeTeam_darkLogo} abbrev={game.homeTeam_abbrev} />
            <span className="text-sm sm:text-base font-medium dark:text-white">{game.homeTeam_abbrev}</span>
          </Link>
        ) : (
          <span className="flex items-center gap-1 sm:gap-2">
            <TeamLogo logo={game.homeTeam_darkLogo} abbrev={game.homeTeam_abbrev} />
            <span className="text-sm sm:text-base font-medium dark:text-white">{game.homeTeam_abbrev}</span>
          </span>
        )}
        <span className={`font-bold text-sm sm:text-lg ${!isScheduled ? "dark:text-white" : "text-gray-400 dark:text-gray-500"}`}>
          {!isScheduled ? game.homeTeam_score : ""}
        </span>
      </div>
    </div>
  );
}

function TeamLogo({ logo, abbrev }) {
  return (
    <span className="w-5 h-5 sm:w-6 sm:h-6 relative">
      <Image
        src={logo || `https://assets.nhle.com/logos/nhl/svg/${abbrev}_dark.svg`}
        alt={abbrev}
        fill
        className="object-contain"
        unoptimized
      />
    </span>
  );
}

export default function GamesBanner() {
  const [games, setGames] = useState([]);
  const [selectedDate, setSelectedDate] = useState(() =>
    calendarDateString(new Date(), DEFAULT_CALENDAR_TIMEZONE)
  );
  const [loading, setLoading] = useState(true);
  const [commentCounts, setCommentCounts] = useState({});
  const [isBannerHovered, setIsBannerHovered] = useState(false);
  const [keepBannerExpanded, setKeepBannerExpanded] = useState(false);
  const [isDatePickerFocused, setIsDatePickerFocused] = useState(false);
  const scrollContainerRef = useRef(null);
  const dateInputRef = useRef(null);

  useEffect(() => {
    rememberViewerTimeZone();
    const localDate = calendarDateString();
    setSelectedDate((current) => (current === localDate ? current : localDate));
  }, []);

  useEffect(() => {
    async function fetchGames() {
      setLoading(true);
      setGames([]);
      try {
        const res = await fetch(`/api/games?date=${selectedDate}`);
        const data = await res.json();
        setGames(data.games || []);
      } catch (error) {
        console.error("Error fetching games:", error);
        setGames([]);
      }
      setLoading(false);
    }
    fetchGames();
  }, [selectedDate]);

  useEffect(() => {
    async function loadCounts() {
      if (!games.length) {
        setCommentCounts({});
        return;
      }

      try {
        const counts = await fetchReplyCounts(games.map((game) => game.id));
        setCommentCounts(counts);
      } catch (error) {
        console.error("Error fetching thread comment counts:", error);
        setCommentCounts({});
      }
    }

    loadCounts();
  }, [games]);

  useEffect(() => {
    if (games.length > 0) {
      setKeepBannerExpanded(true);
    }
  }, [games.length]);

  const scroll = (direction) => {
    if (scrollContainerRef.current) {
      const scrollAmount = 400;
      scrollContainerRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: "smooth",
      });
    }
  };

  const changeDate = (days) => {
    const date = new Date(selectedDate + "T12:00:00");
    date.setDate(date.getDate() + days);
    setSelectedDate(calendarDateString(date));
  };

  return (
    <div
      className="bg-gray-100 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 w-full max-w-none overflow-hidden"
      onMouseEnter={() => setIsBannerHovered(true)}
      onMouseLeave={() => {
        setIsBannerHovered(false);
        if (!isDatePickerFocused) {
          setKeepBannerExpanded(false);
        }
      }}
    >
      <div className={`flex items-stretch transition-[height] duration-150 ease-out ${games.length > 0 || (keepBannerExpanded && (isBannerHovered || isDatePickerFocused)) ? "h-[88px] min-h-[88px]" : "h-14 min-h-14"}`}>
        <div className="flex shrink-0 items-stretch border-r border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
          <button
            type="button"
            onClick={() => changeDate(-1)}
            className="flex w-10 items-center justify-center text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 sm:w-11"
            aria-label="Previous day"
          >
            <FaChevronLeft className="h-3.5 w-3.5" />
          </button>
          <label className="relative flex w-[4.5rem] flex-col items-center justify-center leading-none sm:w-20">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              {formatDateForDisplay(selectedDate).split(",")[0]}
            </span>
            <span className="mt-0.5 text-sm font-bold text-gray-950 dark:text-white">{formatDate(selectedDate)}</span>
            <input
              ref={dateInputRef}
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              onClick={(event) => event.currentTarget.showPicker?.()}
              onFocus={() => setIsDatePickerFocused(true)}
              onBlur={() => {
                setIsDatePickerFocused(false);
                setKeepBannerExpanded(false);
              }}
              aria-label="Select date"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <button
            type="button"
            onClick={() => changeDate(1)}
            className="flex w-10 items-center justify-center text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 sm:w-11"
            aria-label="Next day"
          >
            <FaChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Games scroll area */}
        {games.length > 0 ? (
          <div className="relative h-full min-w-0 flex-1 overflow-hidden">
            {/* Left scroll button */}
            <button
              onClick={() => scroll("left")}
              className="absolute bottom-0 left-0 top-0 z-10 flex w-8 items-center justify-center bg-gradient-to-r from-gray-100 to-transparent hover:from-gray-200 dark:from-gray-900 dark:hover:from-gray-800"
              aria-label="Scroll left"
            >
              <FaChevronLeft className="w-4 h-4 dark:text-white" />
            </button>

            {/* Scrollable games container */}
            <div
              ref={scrollContainerRef}
              className="flex h-full items-stretch overflow-x-scroll scroll-smooth pl-8"
              style={{ scrollbarWidth: "none", msOverflowStyle: "none", WebkitOverflowScrolling: "touch" }}
            >
              <style jsx>{`div::-webkit-scrollbar { display: none; }`}</style>
              {games.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  showCommentMeta
                  commentCount={commentCounts[String(game.id)] || 0}
                />
              ))}
            </div>

            {/* Right scroll button */}
            <button
              onClick={() => scroll("right")}
              className="absolute bottom-0 right-0 top-0 z-10 flex w-8 items-center justify-center bg-gradient-to-l from-gray-100 to-transparent hover:from-gray-200 dark:from-gray-900 dark:hover:from-gray-800"
              aria-label="Scroll right"
            >
              <FaChevronRight className="w-4 h-4 dark:text-white" />
            </button>
          </div>
        ) : (
          <div className="flex h-full flex-1 items-center justify-center text-xs text-gray-500 dark:text-gray-400" aria-label="No games scheduled">
            {loading ? "Loading..." : "No games scheduled"}
          </div>
        )}
      </div>
    </div>
  );
}
