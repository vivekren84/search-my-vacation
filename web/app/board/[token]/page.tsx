"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import Container from "@/components/layout/Container";
import type { BoardDestinationItem } from "@/lib/customer-journeys/types";

interface PublicBoardVoteRow {
  id: string;
  destination_slug: string;
  voter_name: string;
  reaction: "love" | "maybe";
  comment: string;
  created_at: string;
}

interface PublicBoardPayload {
  id: string;
  shareToken: string;
  title: string;
  items: BoardDestinationItem[];
  createdAt: string;
}

export default function FamilyDecisionBoardPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";

  const [board, setBoard] = useState<PublicBoardPayload | null>(null);
  const [votes, setVotes] = useState<PublicBoardVoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [voterName, setVoterName] = useState("");
  const [sessionKey, setSessionKey] = useState("");
  const [commentsBySlug, setCommentsBySlug] = useState<Record<string, string>>({});
  const [submittingSlug, setSubmittingSlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      let key = localStorage.getItem("smv_board_voter_key");
      if (!key) {
        key = crypto.randomUUID ? crypto.randomUUID() : `voter-${Date.now()}`;
        localStorage.setItem("smv_board_voter_key", key);
      }
      setSessionKey(key);
      const savedName = localStorage.getItem("smv_board_voter_name");
      if (savedName) setVoterName(savedName);
    } catch {}
  }, []);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/public/board/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!data.ok || !data.board) {
          setNotFound(true);
        } else {
          setBoard(data.board);
          setVotes(Array.isArray(data.votes) ? data.votes : []);
        }
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleVote(slug: string, reaction: "love" | "maybe") {
    if (!voterName.trim()) {
      setFeedback("Please enter your name above before voting.");
      return;
    }
    setFeedback(null);
    setSubmittingSlug(slug);
    try {
      localStorage.setItem("smv_board_voter_name", voterName.trim());
    } catch {}
    try {
      const res = await fetch(`/api/public/board/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinationSlug: slug,
          voterName: voterName.trim(),
          voterSessionKey: sessionKey || "guest",
          reaction,
          comment: commentsBySlug[slug] || "",
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setVotes(Array.isArray(data.votes) ? data.votes : []);
        setFeedback("Your vote has been recorded!");
      }
    } finally {
      setSubmittingSlug(null);
    }
  }

  return (
    <>
      <Header />
      <main className="min-h-[75vh] bg-[#FFFDFC] py-10 text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <Container variant="wide" className="px-4">
          {loading ? (
            <div className="rounded-2xl border border-[#e4d2b5] p-12 text-center text-sm dark:border-white/10">
              Loading Family Decision Board...
            </div>
          ) : notFound || !board ? (
            <div className="mx-auto max-w-lg rounded-2xl border border-[#e4d2b5] bg-white p-10 text-center shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <h1 className="font-[family-name:var(--font-editorial)] text-2xl font-bold">
                Board Not Found
              </h1>
              <p className="mt-2 text-sm text-[#5B3712] dark:text-white/70">
                This Family Decision Board may have been closed or the link is incorrect.
              </p>
              <Link
                href="/"
                className="mt-6 inline-flex rounded-full bg-[#F5951C] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0E0D0C]"
              >
                Explore Search My Vacation
              </Link>
            </div>
          ) : (
            <div className="space-y-8">
              <div className="rounded-2xl border border-[#e4d2b5] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412]">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F36523]">
                  Family Decision Board
                </p>
                <h1 className="mt-1 font-[family-name:var(--font-editorial)] text-3xl font-bold">
                  {board.title}
                </h1>
                <p className="mt-1 text-sm text-[#5B3712] dark:text-white/75">
                  Vote on your favorite destinations below to help shape the next family trip.
                </p>

                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <label className="text-xs font-semibold uppercase tracking-wider">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    value={voterName}
                    onChange={(e) => setVoterName(e.target.value)}
                    placeholder="e.g. Amma, Karthik, Ananya"
                    className="w-full max-w-xs rounded-xl border border-[#e4d2b5] bg-[#FFFDFC] px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                  />
                  {feedback && (
                    <span className="text-xs font-semibold text-[#F36523]">{feedback}</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {board.items.map((item) => {
                  const itemVotes = votes.filter((v) => v.destination_slug === item.slug);
                  const loveCount = itemVotes.filter((v) => v.reaction === "love").length;
                  const maybeCount = itemVotes.filter((v) => v.reaction === "maybe").length;

                  return (
                    <article
                      key={item.slug}
                      className="flex flex-col overflow-hidden rounded-2xl border border-[#e4d2b5] bg-white shadow-sm dark:border-white/10 dark:bg-[#161412]"
                    >
                      {item.imageUrl ? (
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#2A211C]">
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : null}

                      <div className="flex flex-1 flex-col p-6">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5951C]">
                          {item.regionLabel || "Destination"}
                        </p>
                        <h2 className="mt-1 font-[family-name:var(--font-editorial)] text-2xl font-bold">
                          {item.name}
                        </h2>

                        <div className="mt-3 flex gap-3 text-xs font-semibold">
                          <span className="rounded-full bg-[#F36523]/15 px-3 py-1 text-[#F36523]">
                            ♥ {loveCount} Love
                          </span>
                          <span className="rounded-full bg-[#2A211C]/10 px-3 py-1 dark:bg-white/10">
                            ★ {maybeCount} Maybe
                          </span>
                        </div>

                        <input
                          type="text"
                          value={commentsBySlug[item.slug] || ""}
                          onChange={(e) =>
                            setCommentsBySlug((prev) => ({ ...prev, [item.slug]: e.target.value }))
                          }
                          placeholder="Optional note (e.g. love the pacing)"
                          className="mt-4 w-full rounded-lg border border-[#e4d2b5] bg-[#FFFDFC] px-3 py-2 text-xs dark:border-white/15 dark:bg-white/5"
                        />

                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={submittingSlug === item.slug}
                            onClick={() => handleVote(item.slug, "love")}
                            className="rounded-xl bg-[#F36523] py-2 text-xs font-bold text-white transition hover:bg-[#B72027] disabled:opacity-50"
                          >
                            ♥ Love This
                          </button>
                          <button
                            type="button"
                            disabled={submittingSlug === item.slug}
                            onClick={() => handleVote(item.slug, "maybe")}
                            className="rounded-xl border border-[#e4d2b5] py-2 text-xs font-semibold transition hover:border-[#F5951C] dark:border-white/15"
                          >
                            ★ Maybe
                          </button>
                        </div>

                        {itemVotes.length > 0 && (
                          <div className="mt-4 space-y-2 border-t border-[#e4d2b5]/60 pt-3 dark:border-white/10">
                            {itemVotes.map((v) => (
                              <div key={v.id} className="text-xs">
                                <span className="font-semibold">{v.voter_name}</span>{" "}
                                <span className="text-[#F5951C]">
                                  ({v.reaction === "love" ? "Love" : "Maybe"})
                                </span>
                                {v.comment ? (
                                  <p className="text-[#5B3712] dark:text-white/70">
                                    &ldquo;{v.comment}&rdquo;
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </Container>
      </main>
      <PublicFooter />
    </>
  );
}
