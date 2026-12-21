import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import PlayerCompareView from "../../../components/PlayerCompareView";
import SEO from "../../../components/SEO";
import { PAGE_CACHE, setPageCache } from "../../../lib/http-cache";
import {
  canonicalComparePath,
  compareQueryIds,
  normalizeCompareSlugs,
  samePlayerRedirect,
  uniquePlayerIds,
} from "../../../lib/player-compare";
import { loadPlayerProfile } from "../../../lib/player-data";
import { careerTotals, isGoaliePosition } from "../../../lib/player-stats";
import { compareHref } from "../../../lib/routes";
import { usePlayerDetails } from "../../../lib/usePlayerDetails";

function buildSide(person, details) {
  const resolved = details.person || person;
  if (!resolved) return null;
  const isGoalie = isGoaliePosition(resolved.position);
  return {
    person: resolved,
    stats: details.stats,
    awards: details.awards,
    contracts: details.contracts,
    currentContract: details.currentContract,
    loading: details.loading,
    totals: careerTotals(details.stats, isGoalie),
  };
}

function toPlayerRef(player) {
  if (!player) return null;
  const source = player.person || player;
  return {
    name: source.name || source.player_name,
    id: source.id || source.playerId,
  };
}

export default function PlayerComparePage({ people = [], ids = [], canonicalPath, initialAlign }) {
  const router = useRouter();
  const align = (router.isReady ? router.query.align : initialAlign) === "age" ? "age" : "season";
  const slot0 = usePlayerDetails(ids[0] || null, people[0] || null);
  const slot1 = usePlayerDetails(ids[1] || null, people[1] || null);
  const slot2 = usePlayerDetails(ids[2] || null, people[2] || null);
  const slot3 = usePlayerDetails(ids[3] || null, people[3] || null);

  const players = useMemo(
    () => [slot0, slot1, slot2, slot3]
      .map((details, index) => buildSide(people[index] || null, details))
      .filter(Boolean),
    [people, slot0, slot1, slot2, slot3]
  );

  const names = players.map((side) => side.person.player_name || "Player");
  const titleNames = names.join(" vs ");
  const hasMatchup = players.length >= 2;

  const goToPlayers = (nextPlayers, nextAlign = align) => {
    const refs = nextPlayers.map(toPlayerRef).filter(Boolean);
    const samePlayers = refs.length === players.length && refs.every((ref, index) => (
      String(ref.id) === String(players[index]?.person?.playerId)
    ));
    router.push(compareHref(refs, nextAlign), undefined, { shallow: samePlayers });
  };

  return (
    <div className="bg-white text-slate-950 dark:bg-gray-900 dark:text-slate-100">
      <SEO
        title={
          hasMatchup
            ? `${titleNames} Comparison`
            : players[0]
              ? `Compare ${names[0]}`
              : "Compare NHL Players"
        }
        description={
          hasMatchup
            ? `Side-by-side NHL comparison of ${titleNames}, including bio, career totals, and season stats.`
            : "Search two to four NHL players and compare bio, career totals, and season statistics."
        }
        path={canonicalPath}
      />

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
          <Link prefetch={false} href="/players" className="hover:underline">
            Players
          </Link>
          <span className="px-1.5">/</span>
          Compare
        </p>

        <PlayerCompareView
          players={players}
          align={align}
          onAlignChange={(nextAlign) => goToPlayers(players.map((side) => side.person), nextAlign)}
          onChangePlayer={(index, player) => {
            const next = players.map((side) => side.person);
            next[index] = player;
            goToPlayers(next);
          }}
          onAddPlayer={(player) => goToPlayers([...players.map((side) => side.person), player])}
          onRemovePlayer={(index) => {
            goToPlayers(players.filter((_, playerIndex) => playerIndex !== index).map((side) => side.person));
          }}
          onReverseOrder={() => goToPlayers(players.map((side) => side.person).reverse())}
        />
      </main>
    </div>
  );
}

async function loadComparePerson(id) {
  if (!id) return null;
  const payload = await loadPlayerProfile(id);
  if (payload?.notFound) return null;
  return payload?.player?.[0] || null;
}

export async function getServerSideProps({ params, query, res }) {
  const slugs = normalizeCompareSlugs(params.slugs);
  const ids = uniquePlayerIds([
    ...slugs.map((item) => item.id),
    ...compareQueryIds(query),
  ]);

  if (slugs.length >= 2 && ids.length === 1) {
    const person = await loadComparePerson(ids[0]);
    if (!person) return { notFound: true };
    return {
      redirect: {
        destination: samePlayerRedirect(person),
        permanent: false,
      },
    };
  }

  const people = await Promise.all(ids.map((id) => loadComparePerson(id)));
  if (ids.some((id, index) => id && !people[index])) {
    return { notFound: true };
  }

  const validPeople = people.filter(Boolean);
  const align = query.align === "age" ? "age" : "season";
  const canonicalPath = canonicalComparePath(validPeople);
  const incomingPath =
    slugs.length === 0
      ? "/players/compare"
      : `/players/compare/${slugs.map((item) => item.slug).join("/")}`;

  if (
    validPeople.length > 0 &&
    decodeURIComponent(incomingPath) !== decodeURIComponent(canonicalPath)
  ) {
    return {
      redirect: {
        destination: align === "age" ? `${canonicalPath}?align=age` : canonicalPath,
        permanent: false,
      },
    };
  }

  setPageCache(res, PAGE_CACHE.hourly);
  return {
    props: {
      people: validPeople,
      ids: validPeople.map((person) => String(person.playerId)),
      canonicalPath,
      initialAlign: align,
    },
  };
}
