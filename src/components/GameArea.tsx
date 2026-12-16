/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, RotateCcw, Monitor, Users, Globe, Send, MessageCircleCode, Smile } from "lucide-react";
import { BoardState, GameState, User } from "../types";
import { playSound } from "../utils/audio";
import { safeSessionStorage } from "../utils/storage";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";

interface GameAreaProps {
  mode: "single" | "local" | "online";
  user: User | null;
  soundVolume: number;
  onlineRoom: any | null; // From websocket matching
  onlineSymbol: "X" | "O" | null;
  onSendMove: (cellIndex: number) => void;
  onSendRestart: () => void;
  onSendChat: (content: string) => void;
  onExit: () => void;
  chatMessages: { sender: string; content: string; time: number }[];
  difficulty?: "easy" | "medium" | "hard";
}

const WINNING_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

function getOutcome(board: BoardState): { winner: string | null; line: number[] | null } {
  for (const combo of WINNING_LINES) {
    const [a, b, c] = combo;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: combo };
    }
  }
  const isFull = board.every((cell) => cell !== null);
  return { winner: isFull ? "draw" : null, line: null };
}

function minimax(board: BoardState, depth: number, isMaximizing: boolean): { score: number; index?: number } {
  const check = getOutcome(board);
  if (check.winner === "O") return { score: 10 - depth };
  if (check.winner === "X") return { score: depth - 10 };
  if (check.winner === "draw") return { score: 0 };

  const available = board.map((val, idx) => val === null ? idx : null).filter((v) => v !== null) as number[];

  if (isMaximizing) {
    let bestScore = -Infinity;
    let bestIndex = -1;
    for (const idx of available) {
      board[idx] = "O";
      const { score } = minimax(board, depth + 1, false);
      board[idx] = null;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = idx;
      }
    }
    return { score: bestScore, index: bestIndex };
  } else {
    let bestScore = Infinity;
    let bestIndex = -1;
    for (const idx of available) {
      board[idx] = "X";
      const { score } = minimax(board, depth + 1, true);
      board[idx] = null;
      if (score < bestScore) {
        bestScore = score;
        bestIndex = idx;
      }
    }
    return { score: bestScore, index: bestIndex };
  }
}

function getMediumMove(board: BoardState): number {
  // 1. Can bot "O" win immediately?
  for (let i = 0; i < 9; i++) {
    if (board[i] === null) {
      const tempBoard = [...board];
      tempBoard[i] = "O";
      if (getOutcome(tempBoard).winner === "O") {
        return i;
      }
    }
  }

  // 2. Can player "X" win immediately? If so, block it!
  for (let i = 0; i < 9; i++) {
    if (board[i] === null) {
      const tempBoard = [...board];
      tempBoard[i] = "X";
      if (getOutcome(tempBoard).winner === "X") {
        return i;
      }
    }
  }

  // 3. Play center if open
  if (board[4] === null) return 4;

  // 4. Play any open corner
  const corners = [0, 2, 6, 8];
  const openCorners = corners.filter((c) => board[c] === null);
  if (openCorners.length > 0) {
    return openCorners[Math.floor(Math.random() * openCorners.length)];
  }

  // 5. Play any random open cell
  const openCells = board.map((v, i) => v === null ? i : null).filter((v) => v !== null) as number[];
  return openCells[Math.floor(Math.random() * openCells.length)];
}

function getBlunderMove(board: BoardState): number {
  // Deliberately ignore winning/blocking. Just try to play standard positional moves:
  // 1. Play center if open (50% chance to take it, to keep it human-like)
  if (board[4] === null && Math.random() < 0.5) return 4;

  // 2. Play any open corner
  const corners = [0, 2, 6, 8];
  const openCorners = corners.filter((c) => board[c] === null);
  if (openCorners.length > 0 && Math.random() < 0.7) {
    return openCorners[Math.floor(Math.random() * openCorners.length)];
  }

  // 3. Play any open edge/side
  const edges = [1, 3, 5, 7];
  const openEdges = edges.filter((e) => board[e] === null);
  if (openEdges.length > 0) {
    return openEdges[Math.floor(Math.random() * openEdges.length)];
  }

  // 4. Fallback to any random open cell
  const openCells = board.map((v, i) => v === null ? i : null).filter((v) => v !== null) as number[];
  return openCells[Math.floor(Math.random() * openCells.length)];
}

export default function GameArea({
  mode,
  user,
  soundVolume,
  onlineRoom,
  onlineSymbol,
  onSendMove,
  onSendRestart,
  onSendChat,
  onExit,
  chatMessages,
  difficulty = "medium",
}: GameAreaProps) {
  // Local (and Robot) Game State
  const [localBoard, setLocalBoard] = useState<BoardState>(() => {
    const saved = safeSessionStorage.getItem("local_board");
    return saved ? JSON.parse(saved) : Array(9).fill(null);
  });
  const [localTurn, setLocalTurn] = useState<"X" | "O">(
    () => (safeSessionStorage.getItem("local_turn") as "X" | "O") || "X"
  );
  const [localWinner, setLocalWinner] = useState<string | null>(
    () => safeSessionStorage.getItem("local_winner") || null
  ); // "X", "O", "draw", or null
  const [localWinningLine, setLocalWinningLine] = useState<number[] | null>(() => {
    const saved = safeSessionStorage.getItem("local_winning_line");
    return saved ? JSON.parse(saved) : null;
  });
  
  // Scoreboard tracking for current session
  const [sessionWinsX, setSessionWinsX] = useState(() => {
    const saved = safeSessionStorage.getItem("session_wins_x");
    return saved ? parseInt(saved, 10) : 0;
  });
  const [sessionWinsO, setSessionWinsO] = useState(() => {
    const saved = safeSessionStorage.getItem("session_wins_o");
    return saved ? parseInt(saved, 10) : 0;
  });
  const [sessionDraws, setSessionDraws] = useState(() => {
    const saved = safeSessionStorage.getItem("session_draws");
    return saved ? parseInt(saved, 10) : 0;
  });

  // Chat/Emoji drawer parameters
  const [chatInput, setChatInput] = useState("");
  const [isEmojiTrayOpen, setIsEmojiTrayOpen] = useState(false);

  const [timeLeft, setTimeLeft] = useState<string>("");
  const [isExpired, setIsExpired] = useState<boolean>(false);

  // Dynamic bot difficulty state
  const [currentDifficulty, setCurrentDifficulty] = useState<"easy" | "medium" | "hard">(
    "medium"
  );

  // Chat auto-scroll reference and listener
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages]);

  const clearSessionStorage = () => {
    safeSessionStorage.removeItem("local_board");
    safeSessionStorage.removeItem("local_turn");
    safeSessionStorage.removeItem("local_winner");
    safeSessionStorage.removeItem("local_winning_line");
  };

  // Sync board state & scores to sessionStorage
  useEffect(() => {
    safeSessionStorage.setItem("local_board", JSON.stringify(localBoard));
    safeSessionStorage.setItem("local_turn", localTurn);
    if (localWinner) {
      safeSessionStorage.setItem("local_winner", localWinner);
    } else {
      safeSessionStorage.removeItem("local_winner");
    }
    if (localWinningLine) {
      safeSessionStorage.setItem("local_winning_line", JSON.stringify(localWinningLine));
    } else {
      safeSessionStorage.removeItem("local_winning_line");
    }
    safeSessionStorage.setItem("session_wins_x", sessionWinsX.toString());
    safeSessionStorage.setItem("session_wins_o", sessionWinsO.toString());
    safeSessionStorage.setItem("session_draws", sessionDraws.toString());
  }, [localBoard, localTurn, localWinner, localWinningLine, sessionWinsX, sessionWinsO, sessionDraws]);

  // 10-Minute Countdown Timer for Online Rooms
  useEffect(() => {
    if (mode !== "online" || !onlineRoom || !onlineRoom.expiresAt) {
      setTimeLeft("");
      setIsExpired(false);
      return;
    }

    const updateTimer = () => {
      const diff = onlineRoom.expiresAt - Date.now();
      if (diff <= 0) {
        setTimeLeft("00:00");
        setIsExpired(true);
        return;
      }

      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      const formatted = `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
      setTimeLeft(formatted);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [mode, onlineRoom]);

  const EMOJI_PRESETS = ["🎯", "🔥", "😂", "👑", "🤝", "😭", "😮", "🤖"];

  // Reset internal local match
  const handleLocalReset = () => {
    playSound("click", soundVolume);
    setLocalBoard(Array(9).fill(null));
    setLocalTurn("X");
    setLocalWinner(null);
    setLocalWinningLine(null);
    clearSessionStorage();

    // Set difficulty to medium for single player rematch
    if (mode === "single") {
      setCurrentDifficulty("medium");
    }
  };

  // Play a move
  const handleCellClick = (idx: number) => {
    if (mode === "online") {
      // In online mode, moves are sent to the WebSocket server for validation & broadcast
      if (!onlineRoom || onlineRoom.state.status !== "playing") return;
      if (onlineRoom.state.turn !== (user?.uid || "")) return; // Not your turn
      if (onlineRoom.state.board[idx] !== null) return; // Occupied

      playSound("place", soundVolume);
      onSendMove(idx);
      return;
    }

    // Local / Single match handling
    if (localBoard[idx] !== null || localWinner) return;

    const currentSymbol = localTurn;
    const newBoard = [...localBoard];
    newBoard[idx] = currentSymbol;
    playSound("place", soundVolume);
    setLocalBoard(newBoard);

    const check = getOutcome(newBoard);
    if (check.winner) {
      setLocalWinner(check.winner);
      setLocalWinningLine(check.line);
      if (check.winner === "draw") {
        setSessionDraws((d) => d + 1);
        setTimeout(() => {
          playSound("draw", soundVolume);
        }, 300);
      } else {
        if (check.winner === "X") {
          setSessionWinsX((w) => w + 1);
          setTimeout(() => {
            playSound("win", soundVolume);
          }, 300);
        } else {
          setSessionWinsO((w) => w + 1);
          setTimeout(() => {
            if (mode === "single") {
              playSound("lose", soundVolume);
            } else {
              playSound("win", soundVolume);
            }
          }, 300);
        }
      }
    } else {
      setLocalTurn(currentSymbol === "X" ? "O" : "X");
    }
  };

  // Robot Algorithm turn logic
  useEffect(() => {
    if (mode !== "single" || localTurn !== "O" || localWinner) return;

    // Simulate Robot choosing moves using easy, medium, or hard algorithms
    const timer = setTimeout(() => {
      const availableCells = localBoard
        .map((val, idx) => (val === null ? idx : null))
        .filter((val) => val !== null) as number[];

      if (availableCells.length === 0) return;

      let chosenIndex = -1;
      if (currentDifficulty === "easy") {
        const randomIdx = Math.floor(Math.random() * availableCells.length);
        chosenIndex = availableCells[randomIdx];
      } else if (currentDifficulty === "medium") {
        // Adaptive mistake rate (Dynamic rubber-banding) based on session wins/losses
        let mistakeRate = 0.45; // base mistake rate
        const scoreDifference = sessionWinsO - sessionWinsX; // positive means bot is leading
        
        if (scoreDifference > 0) {
          // Bot is winning/leading, make it easier (increase mistake rate)
          mistakeRate = Math.min(0.85, 0.45 + scoreDifference * 0.15);
        } else if (scoreDifference < 0) {
          // Bot is losing, make it more challenging (decrease mistake rate)
          mistakeRate = Math.max(0.25, 0.45 + scoreDifference * 0.10); // scoreDifference is negative
        }

        const makeMistake = Math.random() < mistakeRate;
        if (makeMistake) {
          // NATURAL BLUNDER: play standard positional moves but deliberately skip checks for wins/blocks
          chosenIndex = getBlunderMove(localBoard);
        } else {
          chosenIndex = getMediumMove(localBoard);
        }
      } else {
        const best = minimax(localBoard, 0, true);
        chosenIndex = best.index !== undefined ? best.index : availableCells[0];
      }

      // Execute AI Move
      const newBoard = [...localBoard];
      newBoard[chosenIndex] = "O";
      playSound("place", soundVolume);
      setLocalBoard(newBoard);

      const check = getOutcome(newBoard);
      if (check.winner) {
        setLocalWinner(check.winner);
        setLocalWinningLine(check.line);
        if (check.winner === "draw") {
          setSessionDraws((d) => d + 1);
          setTimeout(() => {
            playSound("draw", soundVolume);
          }, 300);
        } else {
          setSessionWinsO((w) => w + 1);
          setTimeout(() => {
            playSound("lose", soundVolume);
          }, 300);
        }
      } else {
        setLocalTurn("X");
      }
    }, 600); // realistic slight response lag for AI

    return () => clearTimeout(timer);
  }, [localTurn, localWinner, mode, localBoard, currentDifficulty, sessionWinsO, sessionWinsX, soundVolume]);

  // Online Mode outcome transition listener
  const lastOnlineStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== "online" || !onlineRoom) {
      lastOnlineStatusRef.current = null;
      return;
    }

    const currentStatus = onlineRoom.state.status;
    const prevStatus = lastOnlineStatusRef.current;
    
    if (currentStatus === "ended" && prevStatus && prevStatus !== "ended") {
      const winner = onlineRoom.state.winner;
      setTimeout(() => {
        if (winner === "draw") {
          playSound("draw", soundVolume);
        } else if (winner === user?.uid) {
          playSound("win", soundVolume);
        } else {
          playSound("lose", soundVolume);
        }
      }, 300);
    }

    lastOnlineStatusRef.current = currentStatus;
  }, [mode, onlineRoom, soundVolume, user?.uid]);

  // Online game status mappings
  const isOnlineWin = mode === "online" && onlineRoom?.state.status === "ended";
  const onlineWinnerUID = mode === "online" && onlineRoom?.state.winner;
  const onlineWinnerLine = mode === "online" && onlineRoom?.state.winningLine;

  const currentBoard = mode === "online" ? (onlineRoom?.state.board || Array(9).fill(null)) : localBoard;
  const currentWinner = mode === "online" ? onlineRoom?.state.winner : localWinner;
  const currentWinningStreak = mode === "online" ? onlineWinnerLine : localWinningLine;

  // Compute status lines
  let statusMessage = "";
  let highlightTurn = false;

  const isXActive = mode === "online"
    ? (onlineRoom?.state.status === "playing" && onlineRoom?.state.turn === onlineRoom?.state.playerX.uid)
    : (!localWinner && localTurn === "X");
  const isOActive = mode === "online"
    ? (onlineRoom?.state.status === "playing" && onlineRoom?.state.turn === onlineRoom?.state.playerO?.uid)
    : (!localWinner && localTurn === "O");

  if (mode === "online" && onlineRoom) {
    const state = onlineRoom.state;
    if (state.status === "waiting") {
      statusMessage = "Inviting Friend... Match code: " + onlineRoom.code;
    } else if (state.status === "playing") {
      const isMyTurn = state.turn === (user?.uid || "");
      const activeLabel = state.turn === state.playerX.uid ? "Player 1 (X)" : "Player 2 (O)";
      statusMessage = isMyTurn ? `Your Turn (${onlineSymbol})` : `${activeLabel} Turn`;
      highlightTurn = isMyTurn;
    } else if (state.status === "ended") {
      if (state.winner === "draw") {
        statusMessage = "Game ends in a Draw!";
      } else {
        const isMeWinner = state.winner === (user?.uid || "");
        if (isMeWinner) {
          statusMessage = "🏆 Victory! You won the match";
        } else {
          const winnerLabel = state.winner === state.playerX.uid ? "Player 1 (X)" : "Player 2 (O)";
          statusMessage = `${winnerLabel} won the match`;
        }
      }
    }
  } else {
    // Single / Local match
    if (localWinner) {
      if (localWinner === "draw") {
        statusMessage = "It's a Draw!";
      } else {
        statusMessage = mode === "single" 
          ? (localWinner === "X" ? "🏆 You Won!" : "🤖 Robot Won!")
          : `Player ${localWinner === "X" ? "1 (X)" : "2 (O)"} Won!`;
      }
    } else {
      statusMessage = mode === "single"
        ? (localTurn === "X" ? "Your Turn" : "Robot Turn...")
        : `Turn: Player ${localTurn === "X" ? "1 (X)" : "2 (O)"}`;
      highlightTurn = localTurn === "X";
    }
  }

  const handleSendChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput.trim());
    setChatInput("");
  };

  const getSenderDisplayName = (sender: string) => {
    if (mode === "online" && onlineRoom) {
      if (sender === onlineRoom.state.playerX.username) {
        return onlineRoom.state.playerX.uid === user?.uid ? "Player 1 (You)" : "Player 1";
      }
      if (onlineRoom.state.playerO && sender === onlineRoom.state.playerO.username) {
        return onlineRoom.state.playerO.uid === user?.uid ? "Player 2 (You)" : "Player 2";
      }
    }
    return sender;
  };

  const handleEmojiClick = (emoji: string) => {
    playSound("click", soundVolume);
    onSendChat(emoji);
    setIsEmojiTrayOpen(false);
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-2 py-2 sm:py-4">
      {/* Navigation and Title Row */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <Button
          id="exit-game-area-btn"
          variant="outline"
          size="sm"
          onClick={() => {
            playSound("click", soundVolume);
            clearSessionStorage();
            safeSessionStorage.removeItem("session_wins_x");
            safeSessionStorage.removeItem("session_wins_o");
            safeSessionStorage.removeItem("session_draws");
            onExit();
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Leave Match</span>
        </Button>

        <div className="flex items-center gap-2 sm:gap-3">
          {mode === "online" && timeLeft && (
            <Badge variant="rose" className="font-mono">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500"></span>
              <span className="hidden sm:inline">Expires in {timeLeft}</span>
              <span className="inline sm:hidden">{timeLeft}</span>
            </Badge>
          )}

          <Badge variant="default" className="px-3 py-1">
            {mode === "single" && <Monitor className="h-3.5 w-3.5 text-accent-x" />}
            {mode === "local" && <Users className="h-3.5 w-3.5 text-accent-o" />}
            {mode === "online" && <Globe className="h-3.5 w-3.5 text-accent-x" />}
            <span>
              {mode === "single"
                ? "Vs Robot"
                : mode === "local"
                ? "Pass & Play"
                : "10-Min Room"}
            </span>
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-12">
        {/* Playable Arena Column */}
        <div className={`flex flex-col items-center ${mode === "online" ? "md:col-span-7" : "md:col-span-12"}`}>
          {/* Player Matchup Card */}
          <div className="mb-4 flex w-full max-w-sm items-center justify-between rounded-2xl border border-border bg-surface p-3 shadow-xs">
            {/* Player X Info */}
            <div
              className={`flex min-w-0 flex-1 flex-col items-start rounded-xl border p-2 transition-colors duration-150 ${
                isXActive
                  ? "border-blue-500/40 bg-blue-500/10"
                  : "border-transparent"
              }`}
            >
              <div className="flex max-w-full items-center gap-1.5">
                <span className="shrink-0 rounded-md border border-blue-500/20 bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-bold text-accent-x">
                  X
                </span>
                <span className="truncate text-xs font-bold text-foreground">
                  {mode === "online"
                    ? onlineRoom?.state.playerX.uid === user?.uid
                      ? "P1 (You)"
                      : "Player 1"
                    : "Player 1"}
                </span>
              </div>
              <span className="mt-0.5 max-w-[90px] truncate font-mono text-[10px] text-muted-foreground">
                {mode === "online"
                  ? onlineRoom?.state.playerX.username
                  : mode === "single"
                  ? user?.username
                  : "Local Play"}
              </span>
              {mode === "online" && (
                <span className="mt-0.5 text-[10px] font-semibold text-accent-x">
                  Elo {onlineRoom?.state.playerX.rating}
                </span>
              )}
            </div>

            {/* VS Divider with central scores */}
            <div className="flex shrink-0 flex-col items-center px-2 sm:px-3">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                VS
              </span>
              {mode === "online" ? (
                <div
                  className="mt-1 flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 font-mono text-xs font-bold text-foreground"
                  title={`Draws: ${onlineRoom?.state.draws || 0}`}
                >
                  <span>{onlineRoom?.state.scoreX || 0}</span>
                  <span className="text-muted-foreground">:</span>
                  <span>{onlineRoom?.state.scoreO || 0}</span>
                </div>
              ) : (
                <div className="mt-1 flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 font-mono text-xs font-bold text-foreground">
                  <span>{sessionWinsX}</span>
                  <span className="text-muted-foreground">:</span>
                  <span>{sessionWinsO}</span>
                </div>
              )}
            </div>

            {/* Player O Info */}
            <div
              className={`flex min-w-0 flex-1 flex-col items-end rounded-xl border p-2 transition-colors duration-150 ${
                isOActive
                  ? "border-rose-500/40 bg-rose-500/10"
                  : "border-transparent"
              }`}
            >
              <div className="flex max-w-full items-center gap-1.5">
                <span className="truncate text-xs font-bold text-foreground">
                  {mode === "online"
                    ? onlineRoom?.state.playerO
                      ? onlineRoom.state.playerO.uid === user?.uid
                        ? "P2 (You)"
                        : "Player 2"
                      : "Waiting..."
                    : mode === "single"
                    ? "Robot"
                    : "Player 2"}
                </span>
                <span className="shrink-0 rounded-md border border-rose-500/20 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold text-accent-o">
                  O
                </span>
              </div>
              <span className="mt-0.5 max-w-[90px] truncate font-mono text-[10px] text-muted-foreground">
                {mode === "online"
                  ? onlineRoom?.state.playerO?.username || "Connecting..."
                  : mode === "single"
                  ? "AI (Medium)"
                  : "Local Play"}
              </span>
              {mode === "online" && onlineRoom?.state.playerO && (
                <span className="mt-0.5 text-[10px] font-semibold text-accent-o">
                  Elo {onlineRoom.state.playerO.rating}
                </span>
              )}
            </div>
          </div>

          {/* Active status Banner */}
          <div className="mb-4 text-center">
            <div
              role="status"
              aria-live="polite"
              className={`inline-flex items-center rounded-full border px-4 py-1.5 text-xs font-bold tracking-tight transition-colors ${
                highlightTurn
                  ? "border-blue-500/30 bg-blue-500/10 text-accent-x"
                  : "border-border bg-surface text-foreground"
              }`}
            >
              {statusMessage}
            </div>
          </div>

          {/* Core Interactive Board Grid */}
          <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-muted/60 p-3.5 shadow-sm">
            {/* Expiry overlay */}
            {isExpired && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center space-y-4 bg-surface/95 p-6 text-center">
                <h3 className="text-lg font-extrabold uppercase tracking-wide text-rose-500">
                  Room Expired
                </h3>
                <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                  This room reached its 10-minute lifetime limit and has been closed.
                </p>
                <Button onClick={onExit} variant="primary" size="md">
                  Return to Lobby
                </Button>
              </div>
            )}

            <div className="grid h-full w-full grid-cols-3 gap-3">
              {currentBoard.map((cellValue, idx) => {
                const isSelectedCellInWinLine = currentWinningStreak?.includes(idx);
                const isDisabled =
                  (mode === "online" && onlineRoom?.state.status !== "playing") ||
                  (mode === "online" && onlineRoom?.state.turn !== user?.uid);
                return (
                  <button
                    key={idx}
                    id={`grid-cell-${idx}`}
                    type="button"
                    aria-label={`Cell ${idx + 1}: ${cellValue ? cellValue : "empty"}`}
                    onClick={() => handleCellClick(idx)}
                    className={`relative flex min-h-[84px] touch-manipulation items-center justify-center rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isSelectedCellInWinLine
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : "border-border bg-surface text-foreground hover:bg-surface-elevated active:scale-[0.97]"
                    }`}
                    disabled={isDisabled}
                  >
                    {cellValue && (
                      <motion.span
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.12, ease: "easeOut" }}
                        className={`select-none font-sans text-4xl font-black ${
                          isSelectedCellInWinLine
                            ? "text-primary-foreground"
                            : cellValue === "X"
                            ? "text-accent-x"
                            : "text-accent-o"
                        }`}
                      >
                        {cellValue}
                      </motion.span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Score Counter summary */}
          {mode !== "online" && (
            <div className="mt-5 flex w-full max-w-sm justify-around rounded-2xl border border-border bg-surface p-3.5 text-center shadow-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Wins (X)
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-accent-x">
                  {sessionWinsX}
                </p>
              </div>
              <div className="border-r border-border"></div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Draws
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-foreground">
                  {sessionDraws}
                </p>
              </div>
              <div className="border-r border-border"></div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Wins (O)
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-accent-o">
                  {sessionWinsO}
                </p>
              </div>
            </div>
          )}

          {/* Interactive Actions Overlay */}
          {currentWinner && (
            <div className="mt-5 w-full max-w-sm space-y-2.5">
              {mode === "online" ? (
                <div className="rounded-2xl border border-border bg-surface p-4 text-center shadow-xs">
                  {onlineRoom.state.rematchRequestedBy ? (
                    onlineRoom.state.rematchRequestedBy === user?.uid ? (
                      <p className="text-xs font-medium text-accent-x">
                        Waiting for opponent to accept rematch...
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-foreground">
                          {onlineRoom.state.rematchRequestedBy === onlineRoom.state.playerX.uid
                            ? "Player 1"
                            : "Player 2"}{" "}
                          requested a rematch!
                        </p>
                        <Button
                          id="accept-online-rematch-btn"
                          onClick={() => {
                            playSound("click", soundVolume);
                            onSendRestart();
                          }}
                          className="w-full"
                        >
                          Accept Rematch
                        </Button>
                      </div>
                    )
                  ) : (
                    <Button
                      id="request-online-rematch-btn"
                      onClick={() => {
                        playSound("click", soundVolume);
                        onSendRestart();
                      }}
                      className="w-full"
                    >
                      Request Rematch
                    </Button>
                  )}
                </div>
              ) : (
                <Button
                  id="local-rematch-btn"
                  onClick={handleLocalReset}
                  className="w-full"
                >
                  <RotateCcw className="h-4 w-4" />
                  Play Again
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Live Chat Drawer (Online matches only) */}
        {mode === "online" && (
          <div className="flex h-96 w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-xs md:col-span-5 md:h-[432px]">
            <h5 className="mb-3 flex items-center gap-2 border-b border-border pb-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <MessageCircleCode className="h-4 w-4 text-accent-x" />
              Room Chat
            </h5>

            {/* Chat Messages */}
            <div className="flex-1 space-y-2.5 overflow-y-auto pr-1 text-xs">
              {chatMessages.length === 0 ? (
                <div className="flex h-full items-center justify-center text-muted-foreground">
                  No messages yet. Say hello!
                </div>
              ) : (
                chatMessages.map((msg, i) => {
                  const isMine = msg.sender === (user?.username || "Guest");
                  return (
                    <div
                      key={i}
                      className={`max-w-[85%] rounded-xl px-3 py-2 ${
                        isMine
                          ? "ml-auto bg-primary text-primary-foreground"
                          : "bg-muted text-foreground"
                      }`}
                    >
                      <p
                        className={`text-[10px] font-semibold ${
                          isMine ? "text-primary-foreground/80" : "text-muted-foreground"
                        }`}
                      >
                        {getSenderDisplayName(msg.sender)}
                      </p>
                      <p className="mt-0.5 break-words text-xs font-medium leading-relaxed">
                        {msg.content}
                      </p>
                    </div>
                  );
                })
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Emoji and input row */}
            <div className="relative mt-3">
              <AnimatePresence>
                {isEmojiTrayOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.12 }}
                    className="absolute bottom-12 left-0 right-0 grid grid-cols-4 gap-2 rounded-xl border border-border bg-surface-elevated p-2 shadow-lg"
                  >
                    {EMOJI_PRESETS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleEmojiClick(emoji)}
                        className="rounded-lg py-1.5 text-lg transition-transform hover:bg-muted active:scale-95"
                      >
                        {emoji}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              <form onSubmit={handleSendChatSubmit} className="flex gap-2">
                <Button
                  id="emoji-tray-btn"
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label="Toggle emoji tray"
                  onClick={() => {
                    playSound("click", soundVolume);
                    setIsEmojiTrayOpen(!isEmojiTrayOpen);
                  }}
                >
                  <Smile className="h-4 w-4" />
                </Button>
                <Input
                  id="chat-input-text"
                  type="text"
                  placeholder="Type a message..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  className="flex-1"
                />
                <Button
                  id="send-chat-payload-btn"
                  type="submit"
                  variant="primary"
                  size="icon"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
