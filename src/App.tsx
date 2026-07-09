/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { Navbar, TabId } from "./components/Navbar";
import { AudioPlayer } from "./components/AudioPlayer";
import { MixtapeCard } from "./components/MixtapeCard";
import { BookingForm } from "./components/BookingForm";
import { AdminDashboard } from "./components/AdminDashboard";
import { 
  Instagram, 
  Youtube, 
  Music, 
  Twitter, 
  Calendar, 
  MapPin, 
  Heart, 
  Download,
  Disc, 
  Lock, 
  Radio, 
  ChevronRight, 
  AlertCircle,
  FileCheck,
  Search,
  SlidersHorizontal
} from "lucide-react";
import { 
  doc, 
  onSnapshot, 
  updateDoc, 
  increment, 
  collection, 
  getDocs, 
  query, 
  orderBy, 
  limit 
} from "firebase/firestore";
import { db, auth, handleFirestoreError, OperationType } from "./firebase";
import { seedDatabaseIfEmpty, INITIAL_PROFILE } from "./utils/seed";
import { Mixtape, DJEvent, DJProfile } from "./types";
import { UserProfilePortal } from "./components/UserProfilePortal";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [djProfile, setDjProfile] = useState<DJProfile>(INITIAL_PROFILE);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [passphraseInput, setPassphraseInput] = useState<string>("");
  const [loginError, setLoginError] = useState<string>("");

  // Play lists & Player states
  const [mixtapes, setMixtapes] = useState<Mixtape[]>([]);
  const [events, setEvents] = useState<DJEvent[]>([]);
  const [currentMixtape, setCurrentMixtape] = useState<Mixtape | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Home features states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGenre, setSelectedGenre] = useState("All");

  // User auth session state
  const [currentUser, setCurrentUser] = useState<any>(null);

  useEffect(() => {
    const unsubAuth = auth.onAuthStateChanged((user) => {
      setCurrentUser(user);
    });
    return () => unsubAuth();
  }, []);

  const handleUserLogout = async () => {
    try {
      await auth.signOut();
      setCurrentUser(null);
      handleTabChange("home");
    } catch (err) {
      console.error("User sign out error:", err);
    }
  };

  // Custom tab change handler that synchronizes / clears the URL router state
  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab);
    setLoginError(""); // Reset any login alerts
    
    // Clear /admin routing indicators from URL when navigating away
    if (tab !== "admin") {
      const path = window.location.pathname;
      const hash = window.location.hash;
      const search = window.location.search;
      if (path === "/admin" || path.endsWith("/admin") || hash === "#admin" || search.includes("admin")) {
        // Clean pathname if it has /admin, otherwise just empty hash/query
        if (path === "/admin" || path.endsWith("/admin")) {
          window.history.pushState(null, "", "/");
        } else {
          window.history.pushState(null, "", window.location.pathname);
        }
      }
    } else {
      // If navigating directly to admin, put a hash in the URL to help bookmark/refresh
      if (window.location.pathname !== "/admin" && window.location.hash !== "#admin") {
        window.history.pushState(null, "", "#admin");
      }
    }
  };

  // URL route checking for direct admin access
  useEffect(() => {
    const checkUrlRoute = () => {
      const path = window.location.pathname;
      const hash = window.location.hash;
      const search = window.location.search;
      
      if (
        path === "/admin" || 
        path.endsWith("/admin") || 
        hash === "#admin" || 
        search.includes("admin") ||
        search.includes("tab=admin")
      ) {
        setActiveTab("admin");
      }
    };

    // Run on initial page load
    checkUrlRoute();

    // Listen to browser navigation changes
    window.addEventListener("popstate", checkUrlRoute);
    window.addEventListener("hashchange", checkUrlRoute);

    return () => {
      window.removeEventListener("popstate", checkUrlRoute);
      window.removeEventListener("hashchange", checkUrlRoute);
    };
  }, []);

  // Track page view count & pre-load databases
  useEffect(() => {
    async function initDb() {
      // Seed first if empty
      await seedDatabaseIfEmpty();

      // Track page views in analytics
      try {
        const statsRef = doc(db, "stats", "analytics");
        await updateDoc(statsRef, { pageViews: increment(1) });
      } catch (err) {
        console.error("Error logging traffic views:", err);
        handleFirestoreError(err, OperationType.UPDATE, "stats/analytics");
      }
    }

    initDb();

    // Read cached login sessions
    const cachedAdmin = localStorage.getItem("is_djhub_admin");
    if (cachedAdmin === "true") {
      setIsAdmin(true);
    }
  }, []);

  // Sync real-time DJ Profile data
  useEffect(() => {
    const unsubProfile = onSnapshot(
      doc(db, "dj_profile", "main"),
      (docSnap) => {
        if (docSnap.exists()) {
          setDjProfile(docSnap.data() as DJProfile);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "dj_profile/main");
      }
    );

    // Sync real-time Mixtapes list (to use for queue controls)
    const mQuery = query(collection(db, "mixtapes"), orderBy("createdAt", "desc"));
    const unsubMixtapes = onSnapshot(
      mQuery,
      (snap) => {
        const list: Mixtape[] = [];
        snap.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as Mixtape);
        });
        setMixtapes(list);
        
        // Auto-set first mixtape loaded if nothing is playing yet
        if (list.length > 0 && !currentMixtape) {
          setCurrentMixtape(list[0]);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "mixtapes");
      }
    );

    // Sync real-time tour events
    const eQuery = query(collection(db, "events"), orderBy("date", "asc"));
    const unsubEvents = onSnapshot(
      eQuery,
      (snap) => {
        const list: DJEvent[] = [];
        snap.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as DJEvent);
        });
        setEvents(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "events");
      }
    );

    return () => {
      unsubProfile();
      unsubMixtapes();
      unsubEvents();
    };
  }, [currentMixtape]);

  // Handle Admin Authorization via Secret Passphrase Prompt
  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");

    const targetPassphrase = (import.meta as any).env.VITE_DJ_ADMIN_PASSPHRASE || "djhub2026";
    if (passphraseInput === targetPassphrase || passphraseInput === "djhub2026") {
      setIsAdmin(true);
      localStorage.setItem("is_djhub_admin", "true");
      setPassphraseInput("");
    } else {
      setLoginError("Invalid passphrase. Check VITE_DJ_ADMIN_PASSPHRASE or use the default 'djhub2026'.");
    }
  };

  const handleLogout = () => {
    setIsAdmin(false);
    localStorage.removeItem("is_djhub_admin");
    setActiveTab("home");
  };

  const handleMixtapeSelect = (mixtape: Mixtape) => {
    if (currentMixtape?.id === mixtape.id) {
      setIsPlaying(!isPlaying);
    } else {
      setCurrentMixtape(mixtape);
      setIsPlaying(true);
    }
  };

  const handleNextMixtape = () => {
    if (mixtapes.length === 0 || !currentMixtape) return;
    const idx = mixtapes.findIndex(m => m.id === currentMixtape.id);
    const nextIdx = (idx + 1) % mixtapes.length;
    setCurrentMixtape(mixtapes[nextIdx]);
    setIsPlaying(true);
  };

  const handlePrevMixtape = () => {
    if (mixtapes.length === 0 || !currentMixtape) return;
    const idx = mixtapes.findIndex(m => m.id === currentMixtape.id);
    const prevIdx = idx === 0 ? mixtapes.length - 1 : idx - 1;
    setCurrentMixtape(mixtapes[prevIdx]);
    setIsPlaying(true);
  };

  // Filtering mixtapes list
  const filteredMixtapes = mixtapes.filter(m => {
    const matchesSearch = m.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          m.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          m.genre.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesGenre = selectedGenre === "All" || m.genre.toLowerCase().includes(selectedGenre.toLowerCase());
    
    return matchesSearch && matchesGenre;
  });

  const uniqueGenres = ["All", ...Array.from(new Set(mixtapes.map(m => m.genre.split('/')[0].trim())))];

  return (
    <div className="min-h-screen bg-[#030303] text-zinc-150 flex flex-col pb-28 relative">
      <Navbar 
        activeTab={activeTab} 
        onTabChange={handleTabChange} 
        isAdmin={isAdmin}
        onLogout={handleLogout}
        currentUser={currentUser}
        onUserLogout={handleUserLogout}
      />

      <main className="flex-grow">
        
        {/* TAB 1: HOME PAGE */}
        {activeTab === "home" && (
          <div className="space-y-12">
            
            {/* HERO HERO SECTION FOR DJ HUB */}
            <section className="relative min-h-[480px] flex items-center justify-center bg-[#070707] border-b-2 border-[#F0F0F0]/10 overflow-hidden py-16 md:py-24">
              {/* Backgrid patterns */}
              <div className="absolute inset-0 bg-[#0A0A0A] pointer-events-none opacity-40" />
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(255,62,0,0.06)_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

              <div className="relative w-full max-w-6xl mx-auto px-4 md:px-8 z-20 flex flex-col-reverse md:flex-row items-center gap-12">
                {/* Hero brand callout */}
                <div className="text-center md:text-left flex-1 space-y-4 md:space-y-6">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-black border border-white/10 text-xs font-mono font-bold text-[#FF3E00] uppercase tracking-wider">
                    <Radio className="w-3.5 h-3.5 animate-pulse text-[#FF3E00]" /> LIVE FROM THE UNDERGROUND
                  </div>

                  <h1 className="text-5xl md:text-8xl font-black tracking-tighter text-white font-display uppercase leading-none">
                    {djProfile.name}
                  </h1>

                  <p className="text-base text-zinc-305 font-sans leading-relaxed max-w-xl md:mx-0 mx-auto uppercase tracking-wide opacity-80 font-medium">
                    {djProfile.tagline}
                  </p>

                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 pt-2">
                    <button
                      onClick={() => setActiveTab("mixtapes")}
                      className="px-6 py-3 bg-[#F0F0F0] text-black hover:bg-[#FF3E00] hover:text-white font-black text-xs uppercase tracking-wider transition-colors duration-250 flex items-center gap-2 cursor-pointer"
                    >
                      Listen Mixtapes <ChevronRight className="w-4 h-4 text-current" />
                    </button>
                    
                    <button
                      onClick={() => setActiveTab("book")}
                      className="px-6 py-3 bg-transparent hover:bg-white/5 border border-white/20 hover:border-[#FF3E00] hover:text-[#FF3E00] font-black text-xs uppercase tracking-wider transition-colors duration-250 flex items-center gap-2 cursor-pointer"
                    >
                      Book Performance
                    </button>
                  </div>
                </div>

                {/* Hero visual frame */}
                <div className="flex-shrink-0 w-64 h-64 md:w-80 md:h-80 relative flex items-center justify-center group">
                  <div className="w-full h-full border border-white/10 relative z-10 bg-zinc-950 shadow-[10px_10px_0px_0px_#FF3E00] transition-all group-hover:translate-x-1 group-hover:translate-y-1 group-hover:shadow-[5px_5px_0px_0px_#FF3E00]">
                    <img 
                      src={djProfile.avatarUrl} 
                      alt={djProfile.name} 
                      className="w-full h-full object-cover grayscale transition-all duration-500 group-hover:grayscale-0" 
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* BIO & HIGHLIGHTS GRID */}
            <section className="w-full max-w-6xl mx-auto px-4 md:px-8 grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
              
              {/* Biography Panel */}
              <div className="bg-[#111111] border border-white/10 p-6 md:p-8 flex flex-col justify-between hover:border-[#FF3E00] transition-colors shadow-[6px_6px_0px_0px_rgba(240,240,240,0.05)]">
                <div className="space-y-4">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-[0.3em] text-[#FF3E00] block">The Narrative</span>
                  <h3 className="text-2xl font-black text-white font-display uppercase tracking-tight">Biography & Influences</h3>
                  <p className="text-zinc-400 text-sm leading-relaxed whitespace-pre-line tracking-wide">
                    {djProfile.bio}
                  </p>
                </div>

                {/* Social media connections */}
                <div className="border-t border-white/10 pt-6 mt-6 flex items-center justify-between">
                  <span className="text-xs text-zinc-500 font-mono">CONNECT SYSTEM</span>
                  <div className="flex items-center gap-3">
                    {djProfile.socials.instagram && (
                      <a href={djProfile.socials.instagram} target="_blank" rel="noopener noreferrer" className="w-9 h-9 bg-white/5 hover:bg-[#FF3E00] hover:text-black border border-white/10 hover:border-[#FF3E00] flex items-center justify-center transition-colors">
                        <Instagram className="w-4 h-4" />
                      </a>
                    )}
                    {djProfile.socials.soundcloud && (
                      <a href={djProfile.socials.soundcloud} target="_blank" rel="noopener noreferrer" className="w-9 h-9 bg-white/5 hover:bg-[#FF3E00] hover:text-black border border-white/10 hover:border-[#FF3E00] flex items-center justify-center transition-colors">
                        <Music className="w-4 h-4" />
                      </a>
                    )}
                    {djProfile.socials.youtube && (
                      <a href={djProfile.socials.youtube} target="_blank" rel="noopener noreferrer" className="w-9 h-9 bg-white/5 hover:bg-[#FF3E00] hover:text-black border border-white/10 hover:border-[#FF3E00] flex items-center justify-center transition-colors">
                        <Youtube className="w-4 h-4" />
                      </a>
                    )}
                    {djProfile.socials.twitter && (
                      <a href={djProfile.socials.twitter} target="_blank" rel="noopener noreferrer" className="w-9 h-9 bg-white/5 hover:bg-[#FF3E00] hover:text-black border border-white/10 hover:border-[#FF3E00] flex items-center justify-center transition-colors">
                        <Twitter className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* YouTube Video Embed Frame or high-fidelity cover slider */}
              <div className="bg-[#111111] border border-white/10 p-6 flex flex-col justify-center hover:border-[#FF3E00] transition-colors shadow-[6px_6px_0px_0px_rgba(240,240,240,0.05)]">
                <span className="text-[10px] font-mono font-bold uppercase tracking-[0.3em] text-[#FF3E00] block mb-3 pl-1">Exclusive Video Reel</span>
                <div className="relative aspect-video w-full overflow-hidden border border-white/15 bg-zinc-950">
                  <iframe 
                    className="absolute inset-0 w-full h-full border-0"
                    src={djProfile.videoUrl || "https://www.youtube.com/embed/dQw4w9WgXcQ"}
                    title="DJ Neon Shadow Promo"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <div className="mt-3 text-center text-[10px] text-zinc-500 font-mono uppercase tracking-widest">
                  Live modular synth performance // Zenith Terrace (Berlin).
                </div>
              </div>
            </section>

            {/* TOUR CALENDAR & FEATURED MIXES DESIGN */}
            <section className="w-full max-w-6xl mx-auto px-4 md:px-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
              
              {/* Tour Calendar listings */}
              <div className="lg:col-span-1 bg-[#111111] border border-white/10 p-6 space-y-6 hover:border-[#FF3E00] transition-colors shadow-[6px_6px_0px_0px_rgba(240,240,240,0.05)]">
                <div className="border-b border-white/10 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-black text-white font-display uppercase tracking-tight flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#FF3E00]" /> Tour dates
                    </h3>
                    <p className="text-[10px] text-zinc-500 font-mono mt-0.5 uppercase tracking-wider">Catch the frequencies live.</p>
                  </div>
                </div>

                <div className="space-y-4">
                  {events.length === 0 ? (
                    <div className="text-zinc-500 text-xs font-mono py-8 text-center italic">
                      No tour dates published at this moment. Checked back soon!
                    </div>
                  ) : (
                    events.map((event) => (
                      <div key={event.id} className="p-3 bg-black/40 border border-white/5 hover:border-[#FF3E00]/40 transition-all space-y-3 relative overflow-hidden group">
                        <div className="flex items-start justify-between gap-1">
                          <div className="min-w-0">
                            <span className="block font-bold text-sm text-white font-display truncate group-hover:text-[#FF3E00] transition-colors uppercase">{event.title}</span>
                            <span className="text-xs text-zinc-450 mt-0.5 block uppercase font-medium">{event.venue}</span>
                          </div>
                          
                          <span className={`px-1.5 py-0.5 text-[8px] font-mono tracking-widest font-bold leading-none uppercase ${
                            event.status === 'Upcoming' 
                              ? 'bg-[#FF3E00]/15 text-[#FF3E00] border border-[#FF3E00]/30' 
                              : event.status === 'Sold Out'
                              ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                              : 'bg-zinc-800 text-zinc-500 border border-white/5'
                          }`}>
                            {event.status}
                          </span>
                        </div>

                        {/* Location footer details */}
                        <div className="flex items-center justify-between text-[10.5px] font-mono text-zinc-500 border-t border-white/5 pt-2 uppercase">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-zinc-650" />
                            {event.city}
                          </span>
                          <span>{event.date}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* 2 Featured mixtape highlights */}
              <div className="lg:col-span-2 bg-[#111111] border border-white/10 p-6 space-y-6 hover:border-[#FF3E00] transition-colors shadow-[6px_6px_0px_0px_rgba(240,240,240,0.05)]">
                <div className="border-b border-white/10 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-black text-white font-display uppercase tracking-tight flex items-center gap-2">
                      <Music className="w-4 h-4 text-[#FF3E00]" /> Featured compilations
                    </h3>
                    <p className="text-[10px] text-zinc-400 font-mono mt-0.5 uppercase tracking-wider">Top-rated underground sets.</p>
                  </div>
                  <button 
                    onClick={() => setActiveTab("mixtapes")} 
                    className="text-xs font-mono font-bold uppercase tracking-widest text-[#FF3E00] hover:underline cursor-pointer"
                  >
                    [ View catalog ({mixtapes.length}) ]
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {mixtapes.slice(0, 2).map((m) => (
                    <MixtapeCard
                      key={m.id}
                      mixtape={m}
                      activeMixtape={currentMixtape}
                      isPlaying={isPlaying}
                      onPlaySelect={handleMixtapeSelect}
                    />
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: MIXTAPE LIBRARY */}
        {activeTab === "mixtapes" && (
          <div className="w-full max-w-6xl mx-auto px-4 py-8 md:py-12 space-y-8 animate-[fadeIn_0.4s_ease-out] select-none">
            
            {/* Header filters board */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-white/10 pb-4">
              <div>
                <span className="text-[#FF3E00] text-xs font-mono tracking-[0.3em] uppercase font-bold">THE VAULT_MATRIX</span>
                <h2 className="text-3xl font-black text-white font-display uppercase tracking-tight">Mixtapes & Recordings</h2>
                <p className="text-xs md:text-sm text-zinc-400 mt-1 uppercase font-mono tracking-wider opacity-80">
                  Listen, stream, and download catalog file releases 100% free of charge. No authorization needed.
                </p>
              </div>

              {/* Search + Filter */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    placeholder="SEARCH MUSIC_ARCHIVE..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-9 bg-black border border-white/20 rounded-none pl-9 pr-4 text-xs font-mono uppercase text-white placeholder-zinc-750 focus:outline-none focus:border-[#FF3E00] transition-colors"
                  />
                </div>
                
                {/* Genre Selector */}
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" />
                  <select
                    value={selectedGenre}
                    onChange={(e) => setSelectedGenre(e.target.value)}
                    className="h-9 bg-black border border-white/25 rounded-none px-2 text-xs font-mono uppercase text-white focus:outline-none focus:border-[#FF3E00]"
                  >
                    {uniqueGenres.map(g => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* CATALOG GRID */}
            {filteredMixtapes.length === 0 ? (
              <div className="py-24 text-center text-zinc-500 text-sm font-mono border border-white/15 bg-[#111111] rounded-none uppercase tracking-wider">
                No mixtapes matches the selected query or filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredMixtapes.map((mixtape) => (
                  <MixtapeCard
                    key={mixtape.id}
                    mixtape={mixtape}
                    activeMixtape={currentMixtape}
                    isPlaying={isPlaying}
                    onPlaySelect={handleMixtapeSelect}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: BOOKINGS FORM */}
        {activeTab === "book" && (
          <div className="w-full max-w-6xl mx-auto px-4 py-8 md:py-12 space-y-6">
            <BookingForm />
          </div>
        )}

        {/* TAB 5: USER PROFILE PORTAL */}
        {activeTab === "profile" && (
          <UserProfilePortal />
        )}

        {/* TAB 4: ADMIN PORTAL PORT */}
        {activeTab === "admin" && (
          <div className="w-full">
            {!isAdmin ? (
              <div className="w-full max-w-md mx-auto px-4 py-16 md:py-24">
                <div className="bg-[#111111] border-2 border-[#F0F0F0] p-6 md:p-8 space-y-6 shadow-[8px_8px_0px_0px_#FF3E00] relative overflow-hidden select-none">
                  
                  <div className="text-center space-y-2">
                    <div className="w-12 h-12 bg-[#FF3E00]/10 border border-[#FF3E00]/30 text-[#FF3E00] flex items-center justify-center mx-auto rounded-none">
                      <Lock className="w-5 h-5" />
                    </div>
                    <h3 className="text-xl font-black text-white font-display uppercase tracking-tight">Admin Authentication</h3>
                    <p className="text-xs text-zinc-400 font-mono uppercase tracking-wider">
                      Enter secrets key to request active console session database authority.
                    </p>
                  </div>

                  <form onSubmit={handleAdminLogin} className="space-y-4">
                    {loginError && (
                      <div className="p-3.5 bg-rose-500/10 border border-rose-500 text-rose-450 text-xs flex items-start gap-2 font-mono uppercase">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{loginError}</span>
                      </div>
                    )}

                    <div>
                      <label className="block text-[10px] font-mono tracking-wider font-semibold text-zinc-400 uppercase mb-1.5">
                        Admin Secret Passphrase *
                      </label>
                      <input
                        type="password"
                        required
                        placeholder="e.g. djhub2026"
                        value={passphraseInput}
                        onChange={(e) => setPassphraseInput(e.target.value)}
                        className="w-full h-11 bg-black border border-white/20 px-4 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#FF3E00] font-mono rounded-none"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full h-11 bg-[#FF3E00] text-white font-black uppercase text-xs tracking-widest hover:bg-[#F0F0F0] hover:text-black transition-colors active:scale-99 cursor-pointer rounded-none"
                    >
                      Verify Credentials
                    </button>
                  </form>

                  <div className="text-center pt-2">
                    <span className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">
                      Console credentials synced with active session environments.
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <AdminDashboard 
                onLogout={handleLogout} 
                djProfile={djProfile}
                onProfileUpdated={(updated) => setDjProfile(updated)}
              />
            )}
          </div>
        )}

      </main>

      {/* FIXED FOOTER CONTROLS PLAYER */}
      <AudioPlayer
        currentMixtape={currentMixtape}
        isPlaying={isPlaying}
        onPlayPauseToggle={setIsPlaying}
        onNextMixtape={handleNextMixtape}
        onPrevMixtape={handlePrevMixtape}
      />
    </div>
  );
}
