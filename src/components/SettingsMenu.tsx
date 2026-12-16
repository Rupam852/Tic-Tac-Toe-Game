/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from "react";
import { motion } from "motion/react";
import { X, Volume2, Moon, Sun, ShieldCheck, Sliders } from "lucide-react";
import { UserSettings } from "../types";
import { playSound } from "../utils/audio";
import { Button } from "./ui/button";

interface SettingsMenuProps {
  settings: UserSettings;
  setSettings: (settings: UserSettings) => void;
  onClose: () => void;
}

export default function SettingsMenu({ settings, setSettings, onClose }: SettingsMenuProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    const updated = { ...settings, soundVolume: val };
    setSettings(updated);
    playSound("click", val);
  };

  const toggleDarkMode = () => {
    const updated = { ...settings, darkMode: !settings.darkMode };
    setSettings(updated);
    playSound("click", settings.soundVolume);
  };

  const handleReset = () => {
    const defaults: UserSettings = {
      darkMode: false,
      soundVolume: 0.5,
      hapticFeedback: true,
    };
    setSettings(defaults);
    playSound("click", 0.5);
  };

  return (
    <div
      id="settings-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface-elevated p-6 text-foreground shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Sliders className="h-4 w-4" />
            </div>
            <h2 id="settings-title" className="text-base font-bold tracking-tight">
              Preferences
            </h2>
          </div>
          <Button
            id="close-settings-btn"
            variant="ghost"
            size="icon"
            aria-label="Close preferences"
            onClick={() => {
              playSound("click", settings.soundVolume);
              onClose();
            }}
            className="h-8 w-8"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Settings Entries */}
        <div className="mt-5 space-y-5">
          {/* Theme Row */}
          <div className="flex items-center justify-between rounded-xl border border-border bg-background p-3.5">
            <div className="flex flex-col">
              <span className="text-sm font-semibold">Appearance</span>
              <span className="text-xs text-muted-foreground">
                {settings.darkMode ? "Dark theme active" : "Light theme active"}
              </span>
            </div>
            <Button
              id="theme-toggle"
              variant="outline"
              size="icon"
              aria-label="Toggle color theme"
              onClick={toggleDarkMode}
            >
              {settings.darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>

          {/* Sound FX Row */}
          <div className="space-y-3 rounded-xl border border-border bg-background p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-sm font-semibold">Sound Effects</span>
                <span className="text-xs text-muted-foreground">
                  Adjust audio feedback volume
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-lg bg-muted px-2 py-1 text-muted-foreground">
                <Volume2 className="h-3.5 w-3.5" />
                <span className="text-xs font-mono font-semibold text-foreground">
                  {Math.round(settings.soundVolume * 100)}%
                </span>
              </div>
            </div>
            <input
              id="volume-slider"
              type="range"
              aria-label="Sound volume"
              min="0"
              max="1"
              step="0.05"
              value={settings.soundVolume}
              onChange={handleVolumeChange}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-muted accent-primary"
            />
          </div>

          {/* Accessibility Info Card */}
          <div className="rounded-xl border border-border bg-muted/50 p-3.5">
            <div className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <div className="space-y-0.5">
                <h4 className="text-xs font-semibold">Touch & Keyboard Ready</h4>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Board cells meet 44px+ touch targets with keyboard focus support and zero-lag rendering.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-6 flex gap-3 border-t border-border pt-4">
          <Button
            id="reset-preferences-btn"
            variant="secondary"
            onClick={handleReset}
            className="flex-1"
          >
            Reset Defaults
          </Button>
          <Button
            id="save-preferences-btn"
            variant="primary"
            onClick={() => {
              playSound("click", settings.soundVolume);
              onClose();
            }}
            className="flex-1"
          >
            Done
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
