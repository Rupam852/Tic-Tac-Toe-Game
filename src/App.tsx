/// <reference types="vite/client" />
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from "react";
import { App as CapApp } from "@capacitor/app";
import { motion, AnimatePresence } from "motion/react";
import {
  Sliders,
  Play,
  Monitor,
  Users,
  Globe,
  BellRing,
  CheckCircle,
  XCircle,
  X,
  Plus,
  ArrowRight,
  Sparkles,
  Share2,
  Copy,
  Download,
  Sun,
  Moon,
  Home,
  Gamepad2
} from "lucide-react";
import { User, UserSettings, GameRoom } from "./types";
import { playSound } from "./utils/audio";
import SettingsMenu from "./components/SettingsMenu";
import GameArea from "./components/GameArea";
import { safeLocalStorage, safeSessionStorage } from "./utils/storage";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/ui/card";
import { Badge } from "./components/ui/badge";
import { Input } from "./components/ui/input";
import { Logo } from "./components/Logo";

export default function App() {
  // Navigation & Mode States
  const [activeView, setActiveView] = useState<"landing" | "menu">(
    () => (safeSessionStorage.getItem("active_view") as "landing" | "menu") || "landing"
  );
  const [activeGameMode, setActiveGameMode] = useState<"single" | "local" | "online" | null>(() => {
    const saved = safeSessionStorage.getItem("active_game_mode");
    if (saved === "single" || saved === "local") {
      return saved as "single" | "local";
    }
    return null;
  });

  // Bot Difficulty Settings
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">(
    () => (safeSessionStorage.getItem("bot_difficulty") as "easy" | "medium" | "hard") || "medium"
  );

  // Anonymous Guest Profile State
  const [user, setUser] = useState<User | null>(null);

  // Platform State: Detect synchronously if running inside a native mobile wrapper
  const [isNative] = useState(() => {
    if (typeof window === "undefined") return false;
    const cap = (window as any).Capacitor;
    const platform = cap ? (typeof cap.getPlatform === "function" ? cap.getPlatform() : cap.platform) : null;
    const isCapNative = !!platform && platform !== "web";
    return isCapNative || window.location.protocol === "file:";
  });

  // App Preference Settings
  const [settings, setSettings] = useState<UserSettings>({
    darkMode: true,
    soundVolume: 0.5,
    hapticFeedback: true,
  });
  const [showSettings, setShowSettings] = useState(false);

  // Toast Notifications State
  const [toasts, setToasts] = useState<{ id: string; type: "success" | "error" | "info"; text: string }[]>([]);

  // WebSocket & Online Room States
  const [socket, setSocket] = useState<WebSocket | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<GameRoom | null>(null);
  const [onlineSymbol, setOnlineSymbol] = useState<"X" | "O" | null>(null);
  const [joiningCode, setJoiningCode] = useState("");
  const [deepLinkRoomCode, setDeepLinkRoomCode] = useState("");
  const [lobbyOnlineCount, setLobbyOnlineCount] = useState(1);
  const [chatMessages, setChatMessages] = useState<{ sender: string; content: string; time: number }[]>([]);
  const [showPrivateRoomModal, setShowPrivateRoomModal] = useState(false);

  const socketReconnectTimer = useRef<NodeJS.Timeout | null>(null);
  const activeGameModeRef = useRef(activeGameMode);

  useEffect(() => {
    activeGameModeRef.current = activeGameMode;
  }, [activeGameMode]);

  // Toast helper function
  const addToast = (text: string, type: "success" | "error" | "info" = "info") => {
    const id = Date.now().toString() + Math.random().toString();
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  };

  // Sync Preferences to document
  useEffect(() => {
    const html = document.documentElement;
    if (settings.darkMode) {
      html.classList.add("dark");
    } else {
      html.classList.remove("dark");
    }
    safeLocalStorage.setItem("game_prefs", JSON.stringify(settings));
  }, [settings]);

  // Sync activeView to sessionStorage
  useEffect(() => {
    safeSessionStorage.setItem("active_view", activeView);
  }, [activeView]);

  // Sync activeGameMode to sessionStorage
  useEffect(() => {
    if (activeGameMode) {
      safeSessionStorage.setItem("active_game_mode", activeGameMode);
    } else {
      safeSessionStorage.removeItem("active_game_mode");
    }
  }, [activeGameMode]);

  // Sync difficulty to sessionStorage
  useEffect(() => {
    safeSessionStorage.setItem("bot_difficulty", difficulty);
  }, [difficulty]);

  // Synchronize history states for standard back button & popstate navigation
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      // Prevent browser default back logic so we can intercept it
      event.preventDefault();
      
      if (activeGameMode !== null) {
        // If in an active game match, exit the game back to the lobby
        if (activeGameMode === "online" && onlineRoom) {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({
              type: "leave_room",
              payload: { roomId: onlineRoom.roomId }
            }));
          }
        }
        setOnlineRoom(null);
        setActiveGameMode(null);
        window.history.pushState({ state: "menu" }, "");
      } else if (activeView === "menu") {
        // If in menu selection, go back to central landing
        setActiveView("landing");
        window.history.pushState({ state: "landing" }, "");
      } else {
        // If on landing page, allow browser navigation to escape
        window.history.go(-1);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [activeView, activeGameMode, onlineRoom, socket]);

  // Synchronize native Android / Capacitor back button gestures
  useEffect(() => {
    let appBackButtonListener: any = null;
    let isCleanedUp = false;
    
    const setupNativeBack = async () => {
      try {
        const listener = await CapApp.addListener("backButton", () => {
          if (activeGameMode !== null) {
            // Exit match back to lobby
            playSound("click", settings.soundVolume);
            if (activeGameMode === "online" && onlineRoom) {
              if (socket && socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({
                  type: "leave_room",
                  payload: { roomId: onlineRoom.roomId }
                }));
              }
            }
            setOnlineRoom(null);
            setActiveGameMode(null);
          } else if (activeView === "menu") {
            // Go back to landing page
            playSound("click", settings.soundVolume);
            setActiveView("landing");
          } else {
            // Minimize or exit the application
            CapApp.exitApp();
          }
        });

        if (isCleanedUp) {
          listener.remove();
        } else {
          appBackButtonListener = listener;
        }
      } catch (err) {
        console.log("Capacitor App plugin not loaded - fallback to popstate engine", err);
      }
    };
    
    setupNativeBack();
    
    return () => {
      isCleanedUp = true;
      if (appBackButtonListener) {
        appBackButtonListener.remove();
      }
    };
  }, [activeView, activeGameMode, onlineRoom, socket, settings.soundVolume]);

  // Sync navigation pushStates for history stack sizing
  useEffect(() => {
    if (activeView === "landing") {
      window.history.pushState({ state: "landing" }, "");
    } else if (activeView === "menu" && activeGameMode === null) {
      window.history.pushState({ state: "menu" }, "");
    } else if (activeGameMode !== null) {
      window.history.pushState({ state: "game" }, "");
    }
  }, [activeView, activeGameMode]);

  // Listen for native deep linking URL activations (Capacitor appUrlOpen event)
  useEffect(() => {
    let appUrlListener: any = null;
    let isCleanedUp = false;

    const handleIncomingDeepLinkUrl = (url: any) => {
      if (!url || typeof url !== "string") {
        console.log("[Deep Link] Warning: handleIncomingDeepLinkUrl received invalid URL:", url);
        return;
      }

      let roomCode: string | null = null;

      try {
        const parsedUrl = new URL(url);
        if (parsedUrl.searchParams.has("room")) {
          roomCode = parsedUrl.searchParams.get("room");
        } else {
          const pathParts = parsedUrl.pathname.split("/").filter(Boolean);
          if (pathParts.length > 0) {
            roomCode = pathParts[pathParts.length - 1];
          } else if (parsedUrl.host && parsedUrl.host !== "localhost") {
            roomCode = parsedUrl.host;
          }
        }
      } catch (e) {
        console.error("[Deep Link] Error parsing URL via new URL():", e);
      }

      // Fallback to regex matching if standard parsing didn't find roomCode
      if (!roomCode) {
        try {
          const match = url.match(/[?&]room=([^&]+)/) || url.match(/tictactoe:\/\/(?:room\/)?([A-Z0-9]{6})/i);
          if (match) {
            roomCode = match[1];
          }
        } catch (matchErr) {
          console.error("[Deep Link] Error parsing URL via regex fallback:", matchErr);
        }
      }

      if (roomCode) {
        const cleanCode = roomCode.trim().toUpperCase();
        console.log(`[Deep Link Auto-Join] Extracted room code: ${cleanCode}`);
        setDeepLinkRoomCode(cleanCode);
      }
    };

    const setupDeepLinks = async () => {
      try {
        // 1. Handle deep link clicked while app is already running/backgrounded
        const listener = await CapApp.addListener("appUrlOpen", (data: any) => {
          console.log("[Deep Link] App opened with URL:", data?.url);
          handleIncomingDeepLinkUrl(data?.url);
        });

        if (isCleanedUp) {
          listener.remove();
        } else {
          appUrlListener = listener;
        }

        // 2. Handle deep link that launched the app from a completely closed state
        const launchData = await CapApp.getLaunchUrl();
        if (launchData && launchData.url && !isCleanedUp) {
          console.log("[Deep Link] App launched with URL:", launchData.url);
          handleIncomingDeepLinkUrl(launchData.url);
        }
      } catch (err) {
        console.log("Capacitor App plugin not available for deep linking in browser", err);
      }
    };

    setupDeepLinks();

    return () => {
      isCleanedUp = true;
      if (appUrlListener) {
        appUrlListener.remove();
      }
    };
  }, []);

  // Dynamic Deep Link Join Handler once socket becomes open
  useEffect(() => {
    if (socket && socket.readyState === WebSocket.OPEN && deepLinkRoomCode.trim()) {
      const cleanCode = deepLinkRoomCode.trim().toUpperCase();
      console.log(`[Deep Link Auto-Join] Executing socket room join for: ${cleanCode}`);
      
      setDeepLinkRoomCode("");
      
      setTimeout(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({
            type: "join_room",
            payload: { code: cleanCode }
          }));
        }
      }, 200);
    }
  }, [socket, deepLinkRoomCode]);

  // Automatic native app redirect helper for mobile browser visitors
  useEffect(() => {
    if (!isNative && typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const queryRoomCode = params.get("room");
      if (queryRoomCode && queryRoomCode.trim()) {
        const cleanCode = queryRoomCode.trim().toUpperCase();
        
        // Detect if user is on a mobile device (Android/iOS)
        const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        
        if (isMobileDevice) {
          console.log(`[Web Redirect] Mobile browser visitor. Redirecting to native scheme: tictactoe://room/${cleanCode}`);
          
          addToast("Launching native Tic-Tac-Toe App...", "info");
          
          // Trigger custom scheme redirection
          window.location.href = `tictactoe://room/${cleanCode}`;
        }
      }
    }
  }, [isNative]);


  // Load Saved Preferences and Initialize Guest Profile on Mount
  useEffect(() => {
    const savedPrefs = safeLocalStorage.getItem("game_prefs");
    if (savedPrefs) {
      try {
        setSettings(JSON.parse(savedPrefs));
      } catch (e) {}
    }

    let savedUser = safeLocalStorage.getItem("game_user");
    if (!savedUser) {
      const guestNum = Math.floor(1000 + Math.random() * 9000);
      const randomId = "u_" + Math.random().toString(36).substring(2, 11);
      const initialGuest: User = {
        uid: randomId,
        username: `Gamer_${guestNum}`,
        email: "",
        rating: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
        twoFactorEnabled: false,
        createdAt: new Date().toISOString()
      };
      safeLocalStorage.setItem("game_user", JSON.stringify(initialGuest));
      setUser(initialGuest);
    } else {
      try {
        setUser(JSON.parse(savedUser));
      } catch (e) {
        const guestNum = Math.floor(1000 + Math.random() * 9000);
        const randomId = "u_" + Math.random().toString(36).substring(2, 11);
        const initialGuest = {
          uid: randomId,
          username: `Gamer_${guestNum}`,
          rating: 1200,
          wins: 0,
          losses: 0,
          draws: 0
        } as any;
        safeLocalStorage.setItem("game_user", JSON.stringify(initialGuest));
        setUser(initialGuest);
      }
    }
  }, []);

  // Sync / Establish connection with global WebSocket Server
  useEffect(() => {
    if (!user) return;

    const backendUrl = import.meta.env.VITE_BACKEND_URL || window.location.origin;
    const socketUrl = backendUrl.replace(/^http/, "ws") + "/ws";

    let ws: WebSocket;
    let isCleanedUp = false;

    const connectWS = () => {
      if (isCleanedUp) return;
      ws = new WebSocket(socketUrl);

      ws.onopen = () => {
        if (isCleanedUp) {
          ws.close();
          return;
        }
        setSocket(ws);
        console.log("WebSocket connection established with gaming backend");
        
        ws.send(JSON.stringify({
          type: "register_socket",
          payload: { user }
        }));

        // Auto-join room if room code parameter exists in URL
        const params = new URLSearchParams(window.location.search);
        const queryRoomCode = params.get("room");
        if (queryRoomCode && queryRoomCode.trim()) {
          const cleanCode = queryRoomCode.trim().toUpperCase();
          console.log(`[Auto-Join] Detected room code in URL: ${cleanCode}`);
          
          // Clear query params immediately so refreshes are clean
          window.history.replaceState({}, document.title, window.location.pathname);

          // Tiny buffer to let server finalize registration mapping
          setTimeout(() => {
            if (ws.readyState === WebSocket.OPEN && !isCleanedUp) {
              ws.send(JSON.stringify({
                type: "join_room",
                payload: { code: cleanCode }
              }));
            }
          }, 150);
        }
      };

      ws.onmessage = (event) => {
        if (isCleanedUp) return;
        try {
          const message = JSON.parse(event.data);
          const { type, payload } = message;

          switch (type) {
            case "lobby_info":
              setLobbyOnlineCount(payload.onlineCount);
              break;

            case "room_created":
              setOnlineRoom(payload.room);
              setOnlineSymbol(payload.symbol);
              setShowPrivateRoomModal(true);
              setChatMessages([]);
              addToast("Private Room Created! Share Code to invite.", "success");
              break;

            case "room_joined":
              playSound("win", settings.soundVolume);
              setOnlineRoom(payload.room);
              setShowPrivateRoomModal(false);
              setActiveGameMode("online");
              if (payload.room.state.playerO?.uid === user?.uid) {
                setOnlineSymbol("O");
              } else if (payload.room.state.playerX.uid === user?.uid) {
                setOnlineSymbol("X");
              }
              setChatMessages([]);
              addToast("Opponent Joined! Match Started.", "success");
              break;

            case "room_updated":
              setOnlineRoom(payload.room);
              break;

            case "chat_receive":
              playSound("place", settings.soundVolume);
              setChatMessages((prev) => [...prev, { sender: payload.sender, content: payload.content, time: Date.now() }]);
              break;

            case "opponent_disconnected":
              playSound("error", settings.soundVolume);
              addToast("Opponent disconnected. Room closed.", "error");
              setOnlineRoom(null);
              setActiveGameMode(null);
              break;

            case "room_expired":
              playSound("error", settings.soundVolume);
              addToast(payload.message || "This room has expired!", "error");
              setOnlineRoom(null);
              setActiveGameMode(null);
              break;

            case "rematch_request":
              playSound("challenge", settings.soundVolume);
              addToast(`${payload.requesterUsername} requested a Rematch!`, "info");
              break;

            case "user_updated":
              if (payload.user) {
                setUser(payload.user);
                safeLocalStorage.setItem("game_user", JSON.stringify(payload.user));
              }
              break;

            case "error":
              playSound("error", settings.soundVolume);
              addToast(payload.message || "An error occurred", "error");
              break;
          }
        } catch (e) {
          console.error("Error reading websocket frame:", e);
        }
      };

      ws.onclose = () => {
        setSocket(null);
        if (!isCleanedUp) {
          socketReconnectTimer.current = setTimeout(connectWS, 4000);
        }
      };

      ws.onerror = (e) => {
        console.error("WebSocket network socket crashed:", e);
      };
    };

    const handleBeforeUnload = () => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handleBeforeUnload);
    window.addEventListener("unload", handleBeforeUnload);

    const setupAppStateListener = async () => {
      try {
        const listener = await CapApp.addListener("appStateChange", ({ isActive }) => {
          console.log("[App State] Active status changed:", isActive);
          if (!isActive) {
            // App went to background: close socket cleanly ONLY if they are NOT in an active online match
            if (activeGameModeRef.current !== "online" && ws && ws.readyState === WebSocket.OPEN) {
              console.log("[App State] App backgrounded. Closing socket.");
              ws.close();
            }
          } else {
            // App came to foreground: reconnect immediately if disconnected
            if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
              console.log("[App State] App foregrounded. Reconnecting socket immediately.");
              if (socketReconnectTimer.current) clearTimeout(socketReconnectTimer.current);
              connectWS();
            }
          }
        });
        return listener;
      } catch (err) {
        console.log("Capacitor App state plugin not available in browser", err);
        return null;
      }
    };

    const appStateListenerPromise = setupAppStateListener();

    connectWS();

    return () => {
      isCleanedUp = true;
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handleBeforeUnload);
      window.removeEventListener("unload", handleBeforeUnload);
      appStateListenerPromise.then((l) => {
        if (l) l.remove();
      });
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
      if (socketReconnectTimer.current) clearTimeout(socketReconnectTimer.current);
    };
  }, [user?.uid]);

  // Private room creations
  const createPrivateRoom = () => {
    playSound("click", settings.soundVolume);
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "create_room" }));
    } else {
      addToast("Server unreachable right now", "error");
    }
  };

  // Join private room with code
  const joinPrivateRoomWithEnteredCode = () => {
    playSound("click", settings.soundVolume);
    if (!joiningCode.trim()) {
      addToast("Please enter a room code", "error");
      return;
    }

    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({
        type: "join_room",
        payload: { code: joiningCode.trim() }
      }));
    } else {
      addToast("Connection issues detected", "error");
    }
  };

  // Send moves to socket
  const sendMoveMessage = (cellIndex: number) => {
    if (socket && socket.readyState === WebSocket.OPEN && onlineRoom) {
      socket.send(JSON.stringify({
        type: "play_move",
        payload: { roomId: onlineRoom.roomId, cellIndex }
      }));
    }
  };

  // Rematch offer
  const sendRematchOffer = () => {
    if (socket && socket.readyState === WebSocket.OPEN && onlineRoom) {
      socket.send(JSON.stringify({
        type: "restart_game",
        payload: { roomId: onlineRoom.roomId }
      }));
    }
  };

  // Send chat taunt
  const sendChatBubble = (content: string) => {
    if (socket && socket.readyState === WebSocket.OPEN && onlineRoom) {
      socket.send(JSON.stringify({
        type: "chat_bubble",
        payload: { roomId: onlineRoom.roomId, content }
      }));
    }
  };

  // Copy code helper
  const handleCopyCode = async () => {
    playSound("click", settings.soundVolume);
    if (!onlineRoom) return;
    try {
      await navigator.clipboard.writeText(onlineRoom.code);
      addToast(`Code ${onlineRoom.code} copied successfully!`, "success");
    } catch (err) {
      addToast("Failed to copy room code", "error");
    }
  };

  // Share link helper
  const handleShareInvite = async () => {
    playSound("click", settings.soundVolume);
    if (!onlineRoom) return;

    const baseUrl = (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1")
      ? window.location.origin
      : "https://tic-tac-toe-game-whyj.onrender.com";

    const webUrl = `${baseUrl}?room=${onlineRoom.code}`;
    const appUrl = `tictactoe://room/${onlineRoom.code}`;
    
    const inviteText = `Play Tic-Tac-Toe Live with me! 🎮\n\nRoom Code: ${onlineRoom.code}\n\n👉 Open in Android App: ${appUrl}\n👉 Open in Web Browser: ${webUrl}`;
    
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Tic-Tac-Toe Live Match Invite",
          text: inviteText
        });
        addToast("Invitation shared successfully!", "success");
      } catch (err) {
        console.log("Web Share Error:", err);
      }
    } else {
      try {
        await navigator.clipboard.writeText(inviteText);
        addToast("Instant Join link copied to clipboard! Paste it to share.", "success");
      } catch (err) {
        addToast("Failed to copy invitation message", "error");
      }
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-background font-sans text-foreground antialiased selection:bg-primary/20">
      {/* Lightweight static radial background (zero GPU blur/animation lag) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.08),transparent_55%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(59,130,246,0.12),transparent_55%)]"
      />

      {/* Floating toasts container */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.15 }}
              className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-border bg-surface-elevated p-3.5 text-foreground shadow-lg"
            >
              {toast.type === "success" && <CheckCircle className="h-4 w-4 shrink-0 text-emerald-500" />}
              {toast.type === "error" && <XCircle className="h-4 w-4 shrink-0 text-rose-500" />}
              {toast.type === "info" && <BellRing className="h-4 w-4 shrink-0 text-primary" />}
              <span className="text-xs font-semibold leading-snug">{toast.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Sticky Header Navigation */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => {
              playSound("click", settings.soundVolume);
              setActiveGameMode(null);
              setActiveView("landing");
            }}
            className="group flex shrink-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo className="h-9 w-9 transition-transform duration-150 group-hover:scale-105 group-active:scale-95" />
            <div className="flex flex-col items-start">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold tracking-tight text-foreground sm:text-base">
                  Tic-Tac-Toe
                </span>
                <Badge variant="primary" className="rounded-md px-1.5 py-0 text-[10px] uppercase">
                  Live
                </Badge>
              </div>
              <span className="hidden text-[10px] font-medium text-muted-foreground sm:block">
                Real-Time Arena
              </span>
            </div>
          </button>

          {/* Center Segmented Navigation (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-2xl border border-border bg-muted/70 p-1 md:flex"
          >
            <button
              type="button"
              onClick={() => {
                playSound("click", settings.soundVolume);
                setActiveGameMode(null);
                setActiveView("landing");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                !activeGameMode && activeView === "landing"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                playSound("click", settings.soundVolume);
                setActiveGameMode(null);
                setActiveView("menu");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                !activeGameMode && activeView === "menu"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Lobby
            </button>
            <button
              type="button"
              onClick={() => {
                playSound("click", settings.soundVolume);
                setDifficulty("medium");
                setOnlineRoom(null);
                setActiveGameMode("single");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeGameMode === "single"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Vs Bot
            </button>
            <button
              type="button"
              onClick={() => {
                playSound("click", settings.soundVolume);
                setOnlineRoom(null);
                setActiveGameMode("local");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeGameMode === "local"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Local
            </button>
          </nav>

          {/* Right Controls & User Pill */}
          <div className="flex shrink-0 items-center gap-2">
            {/* Live Online Count Pill */}
            <div
              className="hidden items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground lg:flex"
              title="Players currently connected"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  socket?.readyState === WebSocket.OPEN ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className="font-mono text-foreground">{lobbyOnlineCount}</span>
              <span>Online</span>
            </div>

            {/* Quick Theme Toggle */}
            <Button
              variant="outline"
              size="icon"
              aria-label="Toggle color theme"
              onClick={() => {
                playSound("click", settings.soundVolume);
                setSettings({ ...settings, darkMode: !settings.darkMode });
              }}
              title={settings.darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="h-9 w-9"
            >
              {settings.darkMode ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" />
              )}
            </Button>

            {/* Preferences Button */}
            <Button
              id="open-settings-overlay"
              variant="outline"
              size="icon"
              aria-label="Open preferences"
              onClick={() => {
                playSound("click", settings.soundVolume);
                setShowSettings(true);
              }}
              title="Preferences"
              className="h-9 w-9"
            >
              <Sliders className="h-4 w-4" />
            </Button>

            {/* User Profile & Rating Chip */}
            {user && (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-semibold shadow-xs">
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-accent-x">
                  {user.username.charAt(0).toUpperCase()}
                </div>
                <span className="hidden max-w-[85px] truncate text-foreground sm:inline">
                  {user.username}
                </span>
                <span className="rounded-md bg-blue-500/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-accent-x">
                  {user.rating}
                </span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Container Views */}
      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-72px)] max-w-5xl flex-col justify-center px-4 py-8">
        {/* Private Room Waiting Code Modal */}
        <AnimatePresence>
          {showPrivateRoomModal && onlineRoom && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="private-room-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                transition={{ duration: 0.15 }}
                className="relative w-full max-w-md space-y-5 rounded-2xl border border-border bg-surface-elevated p-6 text-foreground shadow-xl"
              >
                <Button
                  id="close-private-room-modal"
                  variant="ghost"
                  size="icon"
                  aria-label="Close room modal"
                  onClick={() => {
                    playSound("click", settings.soundVolume);
                    if (onlineRoom && socket && socket.readyState === WebSocket.OPEN) {
                      socket.send(
                        JSON.stringify({
                          type: "leave_room",
                          payload: { roomId: onlineRoom.roomId },
                        })
                      );
                    }
                    setShowPrivateRoomModal(false);
                    setOnlineRoom(null);
                  }}
                  className="absolute top-4 right-4 h-8 w-8"
                >
                  <X className="h-4 w-4" />
                </Button>

                <div className="space-y-2 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-blue-500/20 bg-blue-500/10 text-accent-x">
                    <Users className="h-5 w-5" />
                  </div>
                  <h3 id="private-room-title" className="text-base font-bold">
                    Invite Your Friend
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Share this 6-digit room code. Rooms remain active for 10 minutes.
                  </p>
                </div>

                {/* Room Code Display */}
                <div className="flex flex-col items-center justify-center space-y-2.5 rounded-2xl border border-border bg-background p-5">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    Room Join Code
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-3xl font-black tracking-wider text-accent-x">
                      {onlineRoom.code}
                    </span>
                    <Button
                      id="copy-room-code-btn"
                      variant="secondary"
                      size="icon"
                      aria-label="Copy room code"
                      onClick={handleCopyCode}
                      title="Copy Code"
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Sharing and Status */}
                <div className="space-y-3">
                  <Button
                    id="share-invite-btn"
                    variant="primary"
                    size="lg"
                    onClick={handleShareInvite}
                    className="w-full"
                  >
                    <Share2 className="h-4 w-4" />
                    Share Invitation Link
                  </Button>

                  <div className="space-y-2 rounded-xl border border-border bg-background p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-muted-foreground">Player 1 (Host)</span>
                      <span className="font-bold text-accent-x">{user?.username}</span>
                    </div>
                    <div className="border-t border-border"></div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-medium text-muted-foreground">
                        <span className="h-2 w-2 rounded-full bg-amber-500"></span>
                        Player 2 (Guest)
                      </span>
                      <span className="italic text-muted-foreground">Waiting to join...</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {activeGameMode ? (
          /* Active Gameplay Area Screen */
          <GameArea
            mode={activeGameMode}
            user={user}
            soundVolume={settings.soundVolume}
            onlineRoom={onlineRoom}
            onlineSymbol={onlineSymbol}
            onSendMove={sendMoveMessage}
            onSendRestart={sendRematchOffer}
            onSendChat={sendChatBubble}
            onExit={() => {
              playSound("click", settings.soundVolume);
              if (activeGameMode === "online" && onlineRoom) {
                if (socket && socket.readyState === WebSocket.OPEN) {
                  socket.send(
                    JSON.stringify({
                      type: "leave_room",
                      payload: { roomId: onlineRoom.roomId },
                    })
                  );
                }
              }
              setOnlineRoom(null);
              setActiveGameMode(null);
            }}
            chatMessages={chatMessages}
            difficulty={difficulty}
          />
        ) : (
          /* Main Views */
          <div>
            {activeView === "landing" && (
              <div className="mx-auto flex max-w-xl flex-col items-center justify-center space-y-8 py-8 text-center">
                <div className="space-y-4">
                  <Badge variant="primary" className="px-3 py-1 text-xs">
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                    Fast, Clean & Real-Time
                  </Badge>

                  <h1 className="text-4xl font-black tracking-tight text-foreground sm:text-6xl">
                    Tic-Tac-Toe{" "}
                    <span className="text-accent-x">Arena</span>
                  </h1>

                  <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
                    Play offline against our smart AI bot, challenge a friend locally, or host instant 10-minute WebSocket rooms.
                  </p>
                </div>

                <div className="flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
                  <Button
                    size="lg"
                    variant="primary"
                    onClick={() => {
                      playSound("click", settings.soundVolume);
                      setActiveView("menu");
                    }}
                    className="w-full px-8 sm:w-auto"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Play Arena
                  </Button>

                  {!isNative && (
                    <a
                      href="https://neo-files-transfer.pages.dev/download/3e6e69a635ae"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-2xl border border-border bg-surface px-7 text-sm font-semibold text-foreground shadow-xs transition-all duration-150 hover:bg-muted active:scale-[0.98] sm:w-auto"
                    >
                      <Download className="h-4 w-4 text-accent-x" />
                      Download APK
                    </a>
                  )}
                </div>
              </div>
            )}

            {activeView === "menu" && (
              <div className="mx-auto max-w-4xl space-y-6">
                <div className="border-b border-border pb-4">
                  <h2 className="text-xl font-extrabold tracking-tight text-foreground">
                    Game Modes
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Choose a mode to start playing immediately. No sign-up required.
                  </p>
                </div>

                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                  {/* Local / Bot Options Cards */}
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-7">
                    {/* Bot Mode Card */}
                    <Card className="group flex flex-col justify-between transition-colors hover:border-blue-500/50">
                      <CardHeader>
                        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-accent-x">
                          <Monitor className="h-5 w-5" />
                        </div>
                        <div className="flex items-center gap-2">
                          <CardTitle>Practice vs Bot</CardTitle>
                          <Badge variant="primary">AI</Badge>
                        </div>
                        <CardDescription>
                          Train offline against our adaptive Minimax AI opponent.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            playSound("click", settings.soundVolume);
                            setDifficulty("medium");
                            setActiveGameMode("single");
                          }}
                          className="w-full"
                        >
                          Start Match
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </CardContent>
                    </Card>

                    {/* Local Mode Card */}
                    <Card className="group flex flex-col justify-between transition-colors hover:border-rose-500/50">
                      <CardHeader>
                        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-accent-o">
                          <Users className="h-5 w-5" />
                        </div>
                        <div className="flex items-center gap-2">
                          <CardTitle>Play Local</CardTitle>
                          <Badge variant="rose">Pass & Play</Badge>
                        </div>
                        <CardDescription>
                          Play with a friend on the same device with live session score tracking.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            playSound("click", settings.soundVolume);
                            setActiveGameMode("local");
                          }}
                          className="w-full"
                        >
                          Launch Match
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Online Rooms & Lobby Info */}
                  <div className="space-y-5 lg:col-span-5">
                    <Card>
                      <CardHeader className="pb-4">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            10-Min Online Room
                          </span>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <Button
                          variant="primary"
                          onClick={createPrivateRoom}
                          className="w-full"
                        >
                          <Plus className="h-4 w-4" />
                          Host New Room
                        </Button>

                        <div className="relative flex items-center">
                          <div className="flex-grow border-t border-border"></div>
                          <span className="mx-3 shrink text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Or Enter Code
                          </span>
                          <div className="flex-grow border-t border-border"></div>
                        </div>

                        <div className="flex gap-2">
                          <Input
                            type="text"
                            maxLength={6}
                            aria-label="6-letter room code"
                            placeholder="6-LETTER CODE"
                            value={joiningCode}
                            onChange={(e) => setJoiningCode(e.target.value.toUpperCase())}
                            className="flex-1 text-center font-mono font-bold tracking-wider"
                          />
                          <Button
                            variant="primary"
                            onClick={joinPrivateRoomWithEnteredCode}
                            className="px-5"
                          >
                            Join
                          </Button>
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="p-5 text-center">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Online Lobby
                      </p>
                      <p className="mt-1 font-mono text-2xl font-black text-accent-x">
                        {lobbyOnlineCount} Connected
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Players active right now
                      </p>
                    </Card>

                    {!isNative && (
                      <Card className="flex flex-col items-center justify-center space-y-3 p-5 text-center">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Play on Android Mobile
                        </span>
                        <a
                          href="https://neo-files-transfer.pages.dev/download/3e6e69a635ae"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                        >
                          <Download className="h-4 w-4 text-accent-x" />
                          Download APK
                        </a>
                      </Card>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Preferences modal overlay */}
      <AnimatePresence>
        {showSettings && (
          <SettingsMenu
            settings={settings}
            setSettings={setSettings}
            onClose={() => setShowSettings(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
