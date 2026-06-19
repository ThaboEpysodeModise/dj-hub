/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import { Play, Pause, Volume2, VolumeX, Download, Disc, SkipForward, SkipBack } from "lucide-react";
import { Mixtape } from "../types";
import { doc, updateDoc, increment } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";

interface AudioPlayerProps {
  currentMixtape: Mixtape | null;
  isPlaying: boolean;
  onPlayPauseToggle: (playing: boolean) => void;
  onNextMixtape?: () => void;
  onPrevMixtape?: () => void;
}

export function AudioPlayer({
  currentMixtape,
  isPlaying,
  onPlayPauseToggle,
  onNextMixtape,
  onPrevMixtape
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [duration, setDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0.8);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [hasTrackedPlay, setHasTrackedPlay] = useState<string | null>(null);

  // Sync state with parent play state
  useEffect(() => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.play().catch(() => {
        onPlayPauseToggle(false);
      });
    } else {
      audioRef.current.pause();
    }
  }, [isPlaying, currentMixtape]);

  // Track plays in Firebase once per track session
  useEffect(() => {
    if (currentMixtape && isPlaying && hasTrackedPlay !== currentMixtape.id) {
      setHasTrackedPlay(currentMixtape.id);
      // Increment play count asynchronously in Firebase
      const mRef = doc(db, "mixtapes", currentMixtape.id);
      updateDoc(mRef, { playCount: increment(1) }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, "mixtapes/" + currentMixtape.id);
      });
      const sRef = doc(db, "stats", "analytics");
      updateDoc(sRef, { totalPlays: increment(1) }).catch((err) => {
        handleFirestoreError(err, OperationType.UPDATE, "stats/analytics");
      });
    }
  }, [currentMixtape, isPlaying]);

  // Reset progress when track changes
  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
  }, [currentMixtape]);

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseFloat(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = value;
      setCurrentTime(value);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseFloat(e.target.value);
    setVolume(value);
    setIsMuted(value === 0);
    if (audioRef.current) {
      audioRef.current.volume = value;
      audioRef.current.muted = value === 0;
    }
  };

  const toggleMute = () => {
    const newMuteState = !isMuted;
    setIsMuted(newMuteState);
    if (audioRef.current) {
      audioRef.current.muted = newMuteState;
      audioRef.current.volume = newMuteState ? 0 : volume;
    }
  };

  const handleDownload = async (e: React.MouseEvent) => {
    if (!currentMixtape) return;
    
    // Prevent default block of download if standard link
    const mixtapeId = currentMixtape.id;
    // Track download in Firebase
    const mRef = doc(db, "mixtapes", mixtapeId);
    updateDoc(mRef, { downloadCount: increment(1) }).catch((err) => {
      handleFirestoreError(err, OperationType.UPDATE, "mixtapes/" + mixtapeId);
    });
    const sRef = doc(db, "stats", "analytics");
    updateDoc(sRef, { totalDownloads: increment(1) }).catch((err) => {
      handleFirestoreError(err, OperationType.UPDATE, "stats/analytics");
    });
  };

  const formatTime = (timeInSeconds: number) => {
    if (isNaN(timeInSeconds)) return "0:00";
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
  };

  if (!currentMixtape) {
    return (
      <div className="fixed bottom-0 left-0 right-0 h-16 bg-[#0E0E0E] border-t-2 border-[#F0F0F0] flex items-center justify-center text-xs font-mono uppercase tracking-widest text-[#FF3E00] z-50">
        <Disc className="w-4 h-4 animate-spin mr-2 text-[#FF3E00]" />
        Select a mixtape from the vault matrix to initiate playback circuit.
      </div>
    );
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 h-24 bg-[#0A0A0A] border-t-2 border-[#F0F0F0] flex flex-col justify-center px-4 md:px-8 z-50 transition-all duration-300">
      <audio
        ref={audioRef}
        src={currentMixtape.audioUrl}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={onNextMixtape}
      />

      {/* Progress Bar */}
      <div className="absolute top-0 left-0 right-0 flex items-center group">
        <input
          type="range"
          min="0"
          max={duration || 100}
          value={currentTime}
          onChange={handleSeek}
          className="w-full h-1 bg-zinc-900 accent-[#FF3E00] rounded-none cursor-pointer transition-all duration-150"
          style={{
            background: `linear-gradient(to right, #FF3E00 0%, #FF3E00 ${(currentTime / (duration || 1)) * 100}%, #222222 ${(currentTime / (duration || 1)) * 100}%, #222222 100%)`
          }}
        />
      </div>

      <div className="flex items-center justify-between mt-2 select-none">
        {/* Core Info (Left Side) */}
        <div className="flex items-center gap-3 w-1/3 md:w-1/4">
          <img
            src={currentMixtape.imageUrl}
            alt={currentMixtape.title}
            className={`w-12 h-12 rounded-none object-cover border border-white/10 flex-shrink-0 duration-300 ${isPlaying ? 'brightness-125' : 'grayscale'}`}
          />
          <div className="min-w-0 pr-2">
            <h4 className="text-sm font-black text-white truncate font-display uppercase tracking-tight">{currentMixtape.title}</h4>
            <p className="text-[10px] text-zinc-400 font-mono uppercase truncate">{currentMixtape.genre}</p>
          </div>
        </div>

        {/* Audio controls (Center) */}
        <div className="flex flex-col items-center gap-1 w-1/3 md:w-2/4">
          <div className="flex items-center gap-3 md:gap-5">
            <button
              onClick={onPrevMixtape}
              className="text-zinc-400 hover:text-[#FF3E00] transition-colors p-1 cursor-pointer"
              title="Previous"
            >
              <SkipBack className="w-4 h-4 md:w-5 md:h-5" />
            </button>

            <button
              onClick={() => onPlayPauseToggle(!isPlaying)}
              className="w-10 h-10 md:w-11 md:h-11 bg-[#FF3E00] text-white flex items-center justify-center hover:bg-white hover:text-black transition-colors rounded-none cursor-pointer"
              title={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
            </button>

            <button
              onClick={onNextMixtape}
              className="text-zinc-400 hover:text-[#FF3E00] transition-colors p-1 cursor-pointer"
              title="Next"
            >
              <SkipForward className="w-4 h-4 md:w-5 md:h-5" />
            </button>
          </div>

          <div className="flex items-center gap-2 text-[10px] md:text-xs text-zinc-500 font-mono uppercase">
            <span>{formatTime(currentTime)}</span>
            <span>/</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Actions & Volume (Right side) */}
        <div className="flex items-center justify-end gap-3 md:gap-4 w-1/3 md:w-1/4">
          <a
            href={currentMixtape.audioUrl}
            download={`${currentMixtape.title}.mp3`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleDownload}
            className="flex items-center gap-1.5 px-2.5 py-1.5 md:px-3 md:py-2 bg-white/5 border border-white/10 hover:bg-[#FF3E00] hover:text-white hover:border-[#FF3E00] text-xs font-mono font-bold uppercase tracking-wider text-white transition-colors cursor-pointer"
            title="Download Mixtape Audio"
          >
            <Download className="w-3.5 h-3.5 md:w-4 md:h-4" />
            <span className="hidden md:inline">Download</span>
          </a>

          <div className="hidden md:flex items-center gap-2">
            <button onClick={toggleMute} className="text-zinc-400 hover:text-white transition-colors cursor-pointer">
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              className="w-16 h-1 bg-zinc-900 accent-[#FF3E00] rounded-none cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
