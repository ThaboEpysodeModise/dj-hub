/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, MouseEvent } from "react";
import { Play, Pause, Download, Heart, Clock, Disc } from "lucide-react";
import { Mixtape } from "../types";
import { doc, updateDoc, increment } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";

interface MixtapeCardProps {
  key?: any;
  mixtape: Mixtape;
  activeMixtape: Mixtape | null;
  isPlaying: boolean;
  onPlaySelect: (mixtape: Mixtape) => void;
  onDownloadInit?: () => void;
}

export function MixtapeCard({
  mixtape,
  activeMixtape,
  isPlaying,
  onPlaySelect,
  onDownloadInit
}: MixtapeCardProps) {
  const isCurrent = activeMixtape?.id === mixtape.id;
  const isCurrentPlaying = isCurrent && isPlaying;
  const [likes, setLikes] = useState(mixtape.likes || 0);
  const [downloadCount, setDownloadCount] = useState(mixtape.downloadCount || 0);
  const [hasLiked, setHasLiked] = useState(false);

  // Keep state synchronized with real-time snapshot database updates
  React.useEffect(() => {
    setLikes(mixtape.likes || 0);
  }, [mixtape.likes]);

  React.useEffect(() => {
    setDownloadCount(mixtape.downloadCount || 0);
  }, [mixtape.downloadCount]);

  const handleLike = async (e: MouseEvent) => {
    e.stopPropagation();
    if (hasLiked) return;

    try {
      setHasLiked(true);
      setLikes(prev => prev + 1);

      // Save like in Firestore
      const mRef = doc(db, "mixtapes", mixtape.id);
      await updateDoc(mRef, { likes: increment(1) });
    } catch (err) {
      console.error("Error keeping like:", err);
      // rollback if failed
      setHasLiked(false);
      setLikes(prev => prev - 1);
      handleFirestoreError(err, OperationType.UPDATE, "mixtapes/" + mixtape.id);
    }
  };

  const handleDownloadClick = async (e: MouseEvent) => {
    // Optimistic increase on card click
    setDownloadCount(prev => prev + 1);

    if (onDownloadInit) {
      onDownloadInit();
    }
    try {
      const mRef = doc(db, "mixtapes", mixtape.id);
      await updateDoc(mRef, { downloadCount: increment(1) });
      const sRef = doc(db, "stats", "analytics");
      await updateDoc(sRef, { totalDownloads: increment(1) });
    } catch (err) {
      console.error("Error tracking direct download:", err);
      // rollback optimistic value on failure
      setDownloadCount(prev => Math.max(0, prev - 1));
      handleFirestoreError(err, OperationType.UPDATE, "mixtapes/" + mixtape.id);
    }
  };

  return (
    <div className="group bg-[#111111] border border-white/10 hover:border-[#FF3E00] flex flex-col h-full shadow-[6px_6px_0px_0px_rgba(240,240,240,0.05)] hover:shadow-[6px_6px_0px_0px_rgba(255,62,0,0.12)] transition-all duration-300 relative select-none rounded-none overflow-hidden">
      
      {/* Cover Image Wrapper with Overlay play */}
      <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
        <img
          src={mixtape.imageUrl}
          alt={mixtape.title}
          className="w-full h-full object-cover grayscale transition-transform duration-500 group-hover:scale-102 group-hover:grayscale-0"
        />
        <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center gap-3">
          <button
            onClick={() => onPlaySelect(mixtape)}
            className="w-12 h-12 bg-[#FF3E00] text-white flex items-center justify-center hover:bg-white hover:text-black transition-all cursor-pointer rounded-none"
            title={isCurrentPlaying ? "Pause Mix" : "Play Mix"}
          >
            {isCurrentPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>
        </div>

        {/* Floating duration tag */}
        <div className="absolute bottom-2.5 right-2.5 px-2 py-1 bg-black border border-white/20 text-[10px] font-mono text-zinc-300 flex items-center gap-1 uppercase">
          <Clock className="w-3 h-3 text-[#FF3E00]" />
          {mixtape.duration}
        </div>

        {/* Floating genre index tag */}
        <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-black border border-white/20 text-[9px] font-mono font-bold uppercase tracking-wider text-[#FF3E00]">
          {mixtape.genre.split('/')[0].trim()}
        </div>
      </div>

      {/* Content */}
      <div className="p-5 flex-grow flex flex-col">
        <div className="flex items-start justify-between gap-2.5 mb-2">
          <h4 className="text-base font-black text-white group-hover:text-[#FF3E00] transition-colors font-display line-clamp-1 uppercase tracking-tight">
            {mixtape.title}
          </h4>
          
          {isCurrent && (
            <span className="flex-shrink-0 flex items-center gap-1.5 px-2 py-0.5 bg-[#FF3E00]/10 border border-[#FF3E00]/30 text-[9px] font-mono text-[#FF3E00] font-extrabold tracking-widest uppercase">
              <Disc className="w-3 h-3 animate-spin" />
              {isCurrentPlaying ? "PLAYING" : "LOADED"}
            </span>
          )}
        </div>

        <p className="text-xs text-zinc-400 mb-4 line-clamp-2 md:line-clamp-3 leading-relaxed flex-grow uppercase font-mono text-[10px] tracking-wide opacity-80">
          {mixtape.description}
        </p>

        {/* Footer info & stats */}
        <div className="border-t border-white/10 pt-3.5 mt-auto flex items-center justify-between">
          <div className="flex items-center gap-3.5 text-[11px] text-zinc-500 font-mono uppercase">
            <span className="flex items-center gap-1" title={`${mixtape.playCount || 0} global play listeners`}>
              <Disc className="w-3.5 h-3.5 text-zinc-650 group-hover:text-[#FF3E00] transition-colors" />
              <span>{mixtape.playCount || 0}</span>
            </span>
            <span className="flex items-center gap-1" title={`${downloadCount} total file logs`}>
              <Download className="w-3.5 h-3.5 text-zinc-650" />
              <span>{downloadCount}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Like trigger */}
            <button
              onClick={handleLike}
              disabled={hasLiked}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono font-bold border transition-colors uppercase cursor-pointer ${
                hasLiked
                  ? "bg-[#FF3E00]/20 border-[#FF3E00]/50 text-[#FF3E00]"
                  : "bg-white/5 border-white/10 text-zinc-400 hover:border-[#FF3E00] hover:text-[#FF3E00]"
              }`}
              title="Add Love Reaction"
            >
              <Heart className={`w-3.5 h-3.5 ${hasLiked ? 'fill-current text-[#FF3E00]' : ''}`} />
              <span>{likes}</span>
            </button>

            {/* Direct download */}
            <a
              href={mixtape.audioUrl}
              download={`${mixtape.title}.mp3`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleDownloadClick}
              className="p-1 px-1.5 bg-white/5 border border-white/10 hover:border-[#FF3E00] hover:text-[#FF3E00] text-zinc-400 text-[11px] flex items-center justify-center cursor-pointer transition-colors"
              title="Quick Download MP3"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
