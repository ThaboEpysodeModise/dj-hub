/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { 
  BarChart2, 
  Download, 
  Music, 
  Calendar, 
  Check, 
  X, 
  Trash2, 
  Plus, 
  Save, 
  TrendingUp, 
  Users, 
  CheckCircle,
  FilePlus,
  RefreshCw,
  Video,
  Upload,
  Image as ImageIcon
} from "lucide-react";
import { 
  collection, 
  getDocs, 
  doc, 
  getDoc,
  setDoc,
  addDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy,
  serverTimestamp 
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType, storage } from "../firebase";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { Mixtape, Booking, DJEvent, DJProfile, Analytics } from "../types";

// Helper function to compress and resize cover photo client-side
const compressImage = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 450;
        const MAX_HEIGHT = 450;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          resolve(dataUrl);
        } else {
          resolve(event.target?.result as string);
        }
      };
      img.onerror = (err) => reject(err);
      img.src = event.target?.result as string;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
};

interface AdminDashboardProps {
  onLogout: () => void;
  djProfile: DJProfile;
  onProfileUpdated: (profile: DJProfile) => void;
}

export function AdminDashboard({ onLogout, djProfile, onProfileUpdated }: AdminDashboardProps) {
  // Real-time states
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [mixtapes, setMixtapes] = useState<Mixtape[]>([]);
  const [events, setEvents] = useState<DJEvent[]>([]);
  const [stats, setStats] = useState<Analytics>({
    totalDownloads: 0,
    totalPlays: 0,
    totalBookings: 0,
    pageViews: 0
  });

  const [activeSubTab, setActiveSubTab] = useState<'bookings' | 'mixtapes' | 'events' | 'profile'>('bookings');
  const [loading, setLoading] = useState(true);

  // New Mixtape form state
  const [mixTitle, setMixTitle] = useState("");
  const [mixDesc, setMixDesc] = useState("");
  const [mixGenre, setMixGenre] = useState("");
  const [mixDuration, setMixDuration] = useState("");
  const [mixAudioUrl, setMixAudioUrl] = useState("");
  const [mixImgUrl, setMixImgUrl] = useState("");
  const [mixDragActive, setMixDragActive] = useState(false);
  const [mixUploadError, setMixUploadError] = useState("");

  const [mixAudioSource, setMixAudioSource] = useState<'link' | 'upload'>('upload');
  const [mixAudioDragActive, setMixAudioDragActive] = useState(false);
  const [mixAudioUploadError, setMixAudioUploadError] = useState("");
  const [mixAudioFileName, setMixAudioFileName] = useState("");
  const [mixAudioUploading, setMixAudioUploading] = useState(false);
  const [mixAudioUploadProgress, setMixAudioUploadProgress] = useState(0);
  const [mixImgUploading, setMixImgUploading] = useState(false);

  const handleMixAudioFile = async (file: File) => {
    if (!file.type.startsWith('audio/') && !file.name.endsWith('.mp3') && !file.name.endsWith('.wav') && !file.name.endsWith('.m4a')) {
      setMixAudioUploadError("Please upload a valid audio file (such as MP3, WAV, or M4A).");
      return;
    }
    
    setMixAudioUploadError("");
    setMixAudioFileName(file.name);
    setMixAudioUploading(true);
    setMixAudioUploadProgress(0);

    let uploadedUrl = "";

    try {
      // 1. Try fully serverless direct upload to Firebase Storage
      try {
        const uniqueName = `${Date.now()}-${file.name}`;
        const storageRef = ref(storage, `mixtapes/${uniqueName}`);
        const uploadTask = uploadBytesResumable(storageRef, file);

        uploadedUrl = await new Promise<string>((resolve, reject) => {
          uploadTask.on(
            "state_changed",
            (snapshot) => {
              const progress = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
              setMixAudioUploadProgress(progress);
            },
            (error) => {
              // Direct Firebase Storage upload failed (e.g. security rules or not set up), reject to fallback to server
              console.warn("Direct Firebase Storage upload failed, falling back to server:", error);
              reject(error);
            },
            async () => {
              try {
                const url = await getDownloadURL(uploadTask.snapshot.ref);
                resolve(url);
              } catch (err) {
                reject(err);
              }
            }
          );
        });
      } catch (storageErr) {
        // 2. Fallback to Server Upload if serverless is not configured/permitted
        console.log("Using server upload fallback for audio file...");
        const formData = new FormData();
        formData.append("audio", file);

        const xhr = new XMLHttpRequest();
        
        const uploadPromise = new Promise<{url: string, filename: string}>((resolve, reject) => {
          xhr.upload.addEventListener("progress", (e) => {
            if (e.lengthComputable) {
              const percentComplete = Math.round((e.loaded / e.total) * 100);
              setMixAudioUploadProgress(percentComplete);
            }
          });

          xhr.addEventListener("load", () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                const data = JSON.parse(xhr.responseText);
                resolve(data);
              } catch (err) {
                reject(new Error("Failed to parse response from server."));
              }
            } else {
              try {
                const errData = JSON.parse(xhr.responseText);
                reject(new Error(errData.error || "Audio upload failed at server."));
              } catch (e) {
                reject(new Error(`Server returned status code ${xhr.status}`));
              }
            }
          });

          xhr.addEventListener("error", () => {
            reject(new Error("Network connection error during audio upload."));
          });

          xhr.addEventListener("abort", () => {
            reject(new Error("Upload aborted."));
          });

          xhr.open("POST", "/api/upload-audio");
          xhr.send(formData);
        });

        const data = await uploadPromise;
        uploadedUrl = data.url;
      }

      setMixAudioUrl(uploadedUrl);

      // Auto-calculate audio duration client-side
      try {
        const audio = new Audio();
        const objUrl = URL.createObjectURL(file);
        audio.src = objUrl;
        audio.addEventListener("loadedmetadata", () => {
          const minutes = Math.floor(audio.duration / 60);
          const seconds = Math.floor(audio.duration % 60);
          const durationStr = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
          if (!mixDuration) {
            setMixDuration(durationStr);
          }
          URL.revokeObjectURL(objUrl);
        });
      } catch (err) {
        console.error("Could not parse audio duration metadata:", err);
      }
    } catch (err: any) {
      console.error("Error uploading audio file:", err);
      setMixAudioUploadError(err.message || "Failed to upload audio file. Try again.");
    } finally {
      setMixAudioUploading(false);
    }
  };

  const handleMixAudioDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setMixAudioDragActive(true);
    } else if (e.type === "dragleave") {
      setMixAudioDragActive(false);
    }
  };

  const handleMixAudioDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMixAudioDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      await handleMixAudioFile(e.dataTransfer.files[0]);
    }
  };

  const handleMixImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setMixUploadError("Please upload a valid image file (JPEG, PNG, WEBP, etc.).");
      return;
    }
    setMixUploadError("");
    setMixImgUploading(true);

    try {
      let uploadedUrl = "";
      try {
        // Try fully serverless direct upload to Firebase Storage
        const uniqueName = `${Date.now()}-${file.name}`;
        const storageRef = ref(storage, `images/${uniqueName}`);
        const uploadTask = uploadBytesResumable(storageRef, file);

        uploadedUrl = await new Promise<string>((resolve, reject) => {
          uploadTask.on(
            "state_changed",
            null,
            (error) => {
              reject(error);
            },
            async () => {
              try {
                const url = await getDownloadURL(uploadTask.snapshot.ref);
                resolve(url);
              } catch (err) {
                reject(err);
              }
            }
          );
        });
      } catch (storageErr) {
        console.log("Using server upload fallback for image file...");
        const formData = new FormData();
        formData.append("image", file);

        const response = await fetch("/api/upload-image", {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || "Image upload failed at server.");
        }

        const data = await response.json();
        uploadedUrl = data.url;
      }

      setMixImgUrl(uploadedUrl);
    } catch (err) {
      console.error("Error processing cover photo upload:", err);
      setMixUploadError("Failed to upload cover photo. Try a different image file.");
    } finally {
      setMixImgUploading(false);
    }
  };

  const handleMixDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setMixDragActive(true);
    } else if (e.type === "dragleave") {
      setMixDragActive(false);
    }
  };

  const handleMixDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMixDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      await handleMixImageFile(e.dataTransfer.files[0]);
    }
  };
  
  // New Tour Event form state
  const [evTitle, setEvTitle] = useState("");
  const [evVenue, setEvVenue] = useState("");
  const [evCity, setEvCity] = useState("");
  const [evDate, setEvDate] = useState("");
  const [evTime, setEvTime] = useState("");
  const [evStatus, setEvStatus] = useState<'Upcoming' | 'Sold Out' | 'Completed'>('Upcoming');

  // Edit DJ Profile form state
  const [profName, setProfName] = useState(djProfile.name);
  const [profTagline, setProfTagline] = useState(djProfile.tagline);
  const [profBio, setProfBio] = useState(djProfile.bio);
  const [profAvatar, setProfAvatar] = useState(djProfile.avatarUrl);
  const [profVideo, setProfVideo] = useState(djProfile.videoUrl || "");
  const [profInsta, setProfInsta] = useState(djProfile.socials.instagram || "");
  const [profSound, setProfSound] = useState(djProfile.socials.soundcloud || "");
  const [profYoutube, setProfYoutube] = useState(djProfile.socials.youtube || "");
  const [profTwitter, setProfTwitter] = useState(djProfile.socials.twitter || "");

  // Notification banners
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    // Real-time synchronization of bookings
    const bookingsQuery = query(collection(db, "bookings"), orderBy("createdAt", "desc"));
    const unsubBookings = onSnapshot(
      bookingsQuery,
      (snapshot) => {
        const liveBookings: Booking[] = [];
        snapshot.forEach((doc) => {
          liveBookings.push({ id: doc.id, ...doc.data() } as Booking);
        });
        setBookings(liveBookings);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "bookings");
      }
    );

    // Real-time synchronization of mixtapes
    const mixtapesQuery = query(collection(db, "mixtapes"), orderBy("createdAt", "desc"));
    const unsubMixtapes = onSnapshot(
      mixtapesQuery,
      (snapshot) => {
        const liveMixtapes: Mixtape[] = [];
        snapshot.forEach((doc) => {
          liveMixtapes.push({ id: doc.id, ...doc.data() } as Mixtape);
        });
        setMixtapes(liveMixtapes);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "mixtapes");
      }
    );

    // Real-time synchronization of tour events
    const eventsQuery = query(collection(db, "events"), orderBy("date", "asc"));
    const unsubEvents = onSnapshot(
      eventsQuery,
      (snapshot) => {
        const liveEvents: DJEvent[] = [];
        snapshot.forEach((doc) => {
          liveEvents.push({ id: doc.id, ...doc.data() } as DJEvent);
        });
        setEvents(liveEvents);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "events");
      }
    );

    // Real-time analytics sync
    const unsubStats = onSnapshot(
      doc(db, "stats", "analytics"),
      (docSnap) => {
        if (docSnap.exists()) {
          setStats(docSnap.data() as Analytics);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "stats/analytics");
      }
    );

    setLoading(false);

    return () => {
      unsubBookings();
      unsubMixtapes();
      unsubEvents();
      unsubStats();
    };
  }, []);

  const triggerAlert = (text: string, type: 'success' | 'error' = 'success') => {
    setActionMessage({ text, type });
    setTimeout(() => setActionMessage(null), 4000);
  };

  // Booking status managers
  const handleBookingStatus = async (bookingId: string, status: 'confirmed' | 'declined') => {
    try {
      const bRef = doc(db, "bookings", bookingId);
      await updateDoc(bRef, { status });
      triggerAlert(`Booking status updated to ${status}.`, 'success');
    } catch (err: any) {
      triggerAlert(err.message || 'Error updating status', 'error');
      handleFirestoreError(err, OperationType.UPDATE, "bookings/" + bookingId);
    }
  };

  const handleBookingDelete = async (bookingId: string) => {
    if (!window.confirm("Are you sure you want to delete this booking record?")) return;
    try {
      await deleteDoc(doc(db, "bookings", bookingId));
      triggerAlert('Booking record removed.', 'success');
    } catch (err: any) {
      triggerAlert(err.message || 'Error deleting booking', 'error');
      handleFirestoreError(err, OperationType.DELETE, "bookings/" + bookingId);
    }
  };

  // Add Mixtape handler
  const handleCreateMixtape = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mixTitle || !mixAudioUrl || !mixImgUrl) {
      triggerAlert("Please enter a Title, Audio URL, and Image Cover URL.", 'error');
      return;
    }

    try {
      const mCol = collection(db, "mixtapes");
      const docRef = await addDoc(mCol, {
        title: mixTitle,
        description: mixDesc || "High-intensity performance mix curated by DJ Neon Shadow.",
        genre: mixGenre || "Electronic",
        duration: mixDuration || "45:00",
        audioUrl: mixAudioUrl,
        imageUrl: mixImgUrl,
        downloadCount: 0,
        playCount: 0,
        likes: 0,
        createdAt: new Date()
      });

      await updateDoc(docRef, { id: docRef.id });
      triggerAlert("New mixtape added to live library!", 'success');

      // reset form
      setMixTitle("");
      setMixDesc("");
      setMixGenre("");
      setMixDuration("");
      setMixAudioUrl("");
      setMixImgUrl("");
      setMixAudioFileName("");
      setMixAudioUploadError("");
    } catch (err: any) {
      triggerAlert(err.message || "Failed to create mixtape", 'error');
      handleFirestoreError(err, OperationType.CREATE, "mixtapes");
    }
  };

  const handleDeleteMixtape = async (mixId: string) => {
    if (!window.confirm("Uniquely erase this mixtape from public catalog?")) return;
    try {
      await deleteDoc(doc(db, "mixtapes", mixId));
      triggerAlert("Mixtape removed successfully.", 'success');
    } catch (err: any) {
      triggerAlert(err.message || "Error deleting mixtape", 'error');
      handleFirestoreError(err, OperationType.DELETE, "mixtapes/" + mixId);
    }
  };

  // Add Tour Event handler
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle || !evVenue || !evCity || !evDate) {
      triggerAlert("Please complete all required Tour details.", 'error');
      return;
    }

    try {
      const eCol = collection(db, "events");
      const docRef = await addDoc(eCol, {
        title: evTitle,
        venue: evVenue,
        city: evCity,
        date: evDate,
        time: evTime || "21:00",
        status: evStatus,
        createdAt: new Date()
      });

      await updateDoc(docRef, { id: docRef.id });
      triggerAlert("Upcoming event published!", 'success');

      // reset form
      setEvTitle("");
      setEvVenue("");
      setEvCity("");
      setEvDate("");
      setEvTime("");
      setEvStatus("Upcoming");
    } catch (err: any) {
      triggerAlert(err.message || "Failed to publish event", 'error');
      handleFirestoreError(err, OperationType.CREATE, "events");
    }
  };

  const handleDeleteEvent = async (evId: string) => {
    if (!window.confirm("Delete this gig from current tour calendar?")) return;
    try {
      await deleteDoc(doc(db, "events", evId));
      triggerAlert("Tour gig deleted.", 'success');
    } catch (err: any) {
      triggerAlert(err.message || "Error deleting event", 'error');
      handleFirestoreError(err, OperationType.DELETE, "events/" + evId);
    }
  };

  // Update Profile handler
  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profName) return;

    try {
      const updated: DJProfile = {
        name: profName,
        tagline: profTagline,
        bio: profBio,
        avatarUrl: profAvatar,
        videoUrl: profVideo,
        socials: {
          instagram: profInsta,
          soundcloud: profSound,
          youtube: profYoutube,
          twitter: profTwitter
        }
      };

      await setDoc(doc(db, "dj_profile", "main"), updated);
      onProfileUpdated(updated);
      triggerAlert("DJ Profile successfully synced and published!", 'success');
    } catch (err: any) {
      triggerAlert(err.message || "Error updating DJ Profile", 'error');
      handleFirestoreError(err, OperationType.UPDATE, "dj_profile/main");
    }
  };

  // Custom high-contrast responsive stats line nodes
  // Render analytical data dynamically using SVG
  const maxMetric = Math.max(stats.pageViews, stats.totalPlays, stats.totalDownloads, 1);
  const viewsHeight = (stats.pageViews / maxMetric) * 80;
  const playsHeight = (stats.totalPlays / maxMetric) * 80;
  const downloadsHeight = (stats.totalDownloads / maxMetric) * 80;
  const bookingsHeight = ((stats.totalBookings * 100) / maxMetric) * 80; // Scaled bookings for visual balance

  return (
    <div className="w-full max-w-7xl mx-auto px-4 py-8 space-y-6 md:space-y-8 animate-[fadeIn_0.5s_ease-out] select-none">
      
      {/* Alert Header Banner */}
      {actionMessage && (
        <div className={`fixed top-4 right-4 z-50 p-4 border-2 shadow-xl backdrop-blur-md transition-all flex items-center gap-2 max-w-sm rounded-none font-mono uppercase text-xs ${
          actionMessage.type === 'success' 
            ? 'bg-black border-emerald-500 text-emerald-400' 
            : 'bg-black border-rose-500 text-rose-450'
        }`}>
          <CheckCircle className="w-5 h-5 flex-shrink-0 text-[#FF3E00]" />
          <span className="font-bold tracking-wide">{actionMessage.text}</span>
        </div>
      )}

      {/* Admin Title Board */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-white/10 pb-4">
        <div>
          <h2 className="text-3xl font-black tracking-tight text-white font-display uppercase">
            Admin Command Center
          </h2>
          <p className="text-xs text-zinc-400 font-mono mt-1 uppercase tracking-widest">
            Secure Database Console Session • Synchronized Firestore Node
          </p>
        </div>

        <button
          onClick={onLogout}
          className="px-4 py-2 bg-black border border-white/20 text-white hover:bg-[#FF3E00] hover:border-[#FF3E00] text-xs font-mono font-black uppercase tracking-wider transition-colors self-start md:self-auto rounded-none cursor-pointer"
        >
          Close Session
        </button>
      </div>

      {/* METRIC ROW */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1 */}
        <div className="bg-[#111111] border border-white/10 p-4 flex items-center gap-4 relative overflow-hidden group rounded-none shadow-[4px_4px_0px_0px_rgba(255,62,0,0.12)] transition-all hover:border-[#FF3E00]">
          <div className="w-10 h-10 bg-white/5 border border-white/10 flex items-center justify-center text-[#FF3E00] rounded-none">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest leading-none">Page Views</span>
            <span className="block text-xl md:text-2xl font-black text-white font-display mt-1 tracking-tight">{stats.pageViews || 0}</span>
          </div>
          <div className="absolute top-0 right-0 h-1 w-full bg-[#FF3E00]" />
        </div>

        {/* Metric 2 */}
        <div className="bg-[#111111] border border-white/10 p-4 flex items-center gap-4 relative overflow-hidden group rounded-none shadow-[4px_4px_0px_0px_rgba(255,62,0,0.12)] transition-all hover:border-[#FF3E00]">
          <div className="w-10 h-10 bg-white/5 border border-white/10 flex items-center justify-center text-white rounded-none">
            <Music className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest leading-none">Mixtape Plays</span>
            <span className="block text-xl md:text-2xl font-black text-white font-display mt-1 tracking-tight">{stats.totalPlays || 0}</span>
          </div>
          <div className="absolute top-0 right-0 h-1 w-full bg-white" />
        </div>

        {/* Metric 3 */}
        <div className="bg-[#111111] border border-white/10 p-4 flex items-center gap-4 relative overflow-hidden group rounded-none shadow-[4px_4px_0px_0px_rgba(255,62,0,0.12)] transition-all hover:border-[#FF3E00]">
          <div className="w-10 h-10 bg-white/5 border border-white/10 flex items-center justify-center text-zinc-400 rounded-none">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest leading-none">Downloads</span>
            <span className="block text-xl md:text-2xl font-black text-white font-display mt-1 tracking-tight">{stats.totalDownloads || 0}</span>
          </div>
          <div className="absolute top-0 right-0 h-1 w-full bg-zinc-500" />
        </div>

        {/* Metric 4 */}
        <div className="bg-[#111111] border border-white/10 p-4 flex items-center gap-4 relative overflow-hidden group rounded-none shadow-[4px_4px_0px_0px_rgba(255,62,0,0.12)] transition-all hover:border-[#FF3E00]">
          <div className="w-10 h-10 bg-white/5 border border-white/10 flex items-center justify-center text-[#FF3E00] rounded-none">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest leading-none">Bookings Rec.</span>
            <span className="block text-xl md:text-2xl font-black text-white font-display mt-1 tracking-tight">{stats.totalBookings || 0}</span>
          </div>
          <div className="absolute top-0 right-0 h-1 w-full bg-[#FF3E00]" />
        </div>
      </div>

      {/* ANALYTICS CHART & SUB Nav */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Side Stat Visualizer Grid */}
        <div className="glass-panel rounded-xl p-5 lg:col-span-1 flex flex-col justify-between relative">
          <div>
            <h3 className="text-sm font-semibold text-white font-display flex items-center gap-1.5 mb-1">
              <TrendingUp className="w-4 h-4 text-brand-teal" /> Metric Ratios
            </h3>
            <p className="text-[11px] text-zinc-500 font-mono">Dynamic representation of activity weight.</p>
          </div>

          {/* Simple custom responsive beautiful bento-inspired bar heights layout */}
          <div className="flex items-end justify-between gap-4 h-44 mt-4 px-2 select-none border-b border-white/5 pb-2">
            {/* views */}
            <div className="flex flex-col items-center flex-1 gap-1 group">
              <div 
                className="w-full bg-brand-teal rounded-t-sm relative transition-all duration-500 group-hover:brightness-110" 
                style={{ height: `${Math.max(viewsHeight, 6)}px` }}
              >
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-zinc-950 border border-brand-teal/40 text-[9px] font-mono text-brand-teal px-1 rounded-sm opacity-0 group-hover:opacity-100 transition-opacity">
                  {stats.pageViews}
                </div>
              </div>
              <span className="text-[9px] font-mono text-zinc-400 mt-1 uppercase">Views</span>
            </div>

            {/* plays */}
            <div className="flex flex-col items-center flex-1 gap-1 group">
              <div 
                className="w-full bg-brand-purple rounded-t-sm relative transition-all duration-500 group-hover:brightness-110" 
                style={{ height: `${Math.max(playsHeight, 6)}px` }}
              >
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-zinc-950 border border-brand-purple/40 text-[9px] font-mono text-brand-purple px-1 rounded-sm opacity-0 group-hover:opacity-100 transition-opacity">
                  {stats.totalPlays}
                </div>
              </div>
              <span className="text-[9px] font-mono text-zinc-400 mt-1 uppercase">Plays</span>
            </div>

            {/* downloads */}
            <div className="flex flex-col items-center flex-1 gap-1 group">
              <div 
                className="w-full bg-indigo-500 rounded-t-sm relative transition-all duration-500 group-hover:brightness-110" 
                style={{ height: `${Math.max(downloadsHeight, 6)}px` }}
              >
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-zinc-950 border border-indigo-500/40 text-[9px] font-mono text-indigo-400 px-1 rounded-sm opacity-0 group-hover:opacity-100 transition-opacity">
                  {stats.totalDownloads}
                </div>
              </div>
              <span className="text-[9px] font-mono text-zinc-400 mt-1 uppercase">DLs</span>
            </div>

            {/* bookings */}
            <div className="flex flex-col items-center flex-1 gap-1 group">
              <div 
                className="w-full bg-emerald-500 rounded-t-sm relative transition-all duration-500 group-hover:brightness-110" 
                style={{ height: `${Math.max(bookingsHeight, 6)}px` }}
              >
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-zinc-950 border border-emerald-500/40 text-[9px] font-mono text-emerald-400 px-1 rounded-sm opacity-0 group-hover:opacity-100 transition-opacity">
                  {stats.totalBookings}
                </div>
              </div>
              <span className="text-[9px] font-mono text-zinc-400 mt-1 uppercase">Books</span>
            </div>
          </div>

          <div className="text-[10px] text-zinc-500 font-mono mt-3 leading-tight">
            Pro tip: Plays represent listeners streaming in-app; downloads compile physical file requests.
          </div>
        </div>

        {/* Right 2/3 - Management sub-tab structure */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          <div className="flex items-center gap-1 bg-black border border-white/10 p-1 rounded-none">
            <button
              onClick={() => setActiveSubTab('bookings')}
              className={`flex-1 py-2 text-[10px] font-bold font-mono tracking-wider uppercase transition-colors rounded-none cursor-pointer ${
                activeSubTab === 'bookings'
                  ? 'bg-[#FF3E00] text-white'
                  : 'text-zinc-500 hover:text-white'
              }`}
            >
              Bookings ({bookings.length})
            </button>
            <button
              onClick={() => setActiveSubTab('mixtapes')}
              className={`flex-1 py-2 text-[10px] font-bold font-mono tracking-wider uppercase transition-colors rounded-none cursor-pointer ${
                activeSubTab === 'mixtapes'
                  ? 'bg-[#FF3E00] text-white'
                  : 'text-zinc-500 hover:text-white'
              }`}
            >
              Catalog ({mixtapes.length})
            </button>
            <button
              onClick={() => setActiveSubTab('events')}
              className={`flex-1 py-2 text-[10px] font-bold font-mono tracking-wider uppercase transition-colors rounded-none cursor-pointer ${
                activeSubTab === 'events'
                  ? 'bg-[#FF3E00] text-white'
                  : 'text-zinc-500 hover:text-white'
              }`}
            >
              Gigs ({events.length})
            </button>
            <button
              onClick={() => setActiveSubTab('profile')}
              className={`flex-1 py-2 text-[10px] font-bold font-mono tracking-wider uppercase transition-colors rounded-none cursor-pointer ${
                activeSubTab === 'profile'
                  ? 'bg-[#FF3E00] text-white'
                  : 'text-zinc-500 hover:text-white'
              }`}
            >
              DJ Bio
            </button>
          </div>

          {/* Sub Tab Panel - BOOKINGS */}
          {activeSubTab === 'bookings' && (
            <div className="bg-[#111111] border border-white/10 p-5 flex flex-col gap-4 min-h-[300px] rounded-none shadow-[4px_4px_0px_0px_rgba(240,240,240,0.05)]">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h4 className="text-base font-black text-white font-display uppercase tracking-tight">Booking Inquiries Matrix</h4>
                <div className="text-[9px] font-mono text-[#FF3E00] tracking-widest uppercase">REAL-TIME_SYNC</div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center p-12 text-zinc-500 text-xs font-mono uppercase">
                  Loading latest inquiries...
                </div>
              ) : bookings.length === 0 ? (
                <div className="flex items-center justify-center p-16 text-zinc-500 text-xs font-mono uppercase tracking-wider text-center">
                  No event bookings logged in database yet.
                </div>
              ) : (
                <div className="space-y-4 max-h-[380px] overflow-y-auto pr-1">
                  {bookings.map((booking) => (
                    <div key={booking.id} className="p-4 bg-black border border-white/10 space-y-3 relative group rounded-none">
                      {/* Booking card metadata */}
                      <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
                        <div>
                          <h5 className="font-bold text-sm text-white font-display uppercase tracking-tight">{booking.userName}</h5>
                          <p className="text-[11px] text-zinc-500 font-mono mt-0.5">{booking.userEmail}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded-none text-[9px] font-mono font-bold uppercase ${
                            booking.status === 'confirmed'
                              ? 'bg-[#FF3E00]/25 text-[#FF3E00] border border-[#FF3E00]/40'
                              : booking.status === 'declined'
                              ? 'bg-rose-500/10 text-rose-400 border border-rose-500/25'
                              : 'bg-zinc-900 text-zinc-400 border border-white/10'
                          }`}>
                            {booking.status}
                          </span>
                        </div>
                      </div>

                      {/* Info details */}
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-y-2 gap-x-4 text-[11px] font-mono text-zinc-400 bg-zinc-950 p-2.5 rounded-none border border-white/10">
                        <div>
                          <span className="text-zinc-600 block text-[9px] uppercase">GIG DATE</span>
                          <span className="text-white font-bold">{booking.eventDate}</span>
                        </div>
                        <div>
                          <span className="text-zinc-600 block text-[9px] uppercase">CITY & VENUE</span>
                          <span className="text-white truncate block font-bold">{booking.venue}</span>
                        </div>
                        <div>
                          <span className="text-zinc-600 block text-[9px] uppercase">EST. BUDGET</span>
                          <span className="text-[#FF3E00] font-bold">{booking.budget || 'N/A'}</span>
                        </div>
                      </div>

                      {booking.details && (
                        <p className="text-xs text-zinc-400 leading-relaxed bg-zinc-950/55 p-2 px-3 border border-white/5 rounded-none text-zinc-300 font-mono">
                          {booking.details}
                        </p>
                      )}

                      {/* Booking actions */}
                      <div className="flex items-center justify-between pt-1 font-mono uppercase text-[9px]">
                        <span className="text-zinc-600">
                          Received: {booking.createdAt ? (booking.createdAt.seconds ? new Date(booking.createdAt.seconds * 1000).toLocaleDateString() : new Date(booking.createdAt).toLocaleDateString()) : 'N/A'}
                        </span>

                        <div className="flex items-center gap-2">
                          {booking.status !== 'confirmed' && (
                            <button
                              onClick={() => handleBookingStatus(booking.id, 'confirmed')}
                              className="px-2 py-1 rounded-none bg-[#FF3E00]/10 hover:bg-[#FF3E00] border border-[#FF3E00]/25 text-[#FF3E00] hover:text-white text-[10px] font-bold font-mono transition-colors flex items-center gap-1 cursor-pointer"
                              title="Approve / Confirm"
                            >
                              <Check className="w-3 h-3" /> Approve
                            </button>
                          )}
                          {booking.status !== 'declined' && (
                            <button
                              onClick={() => handleBookingStatus(booking.id, 'declined')}
                              className="px-2 py-1 rounded-none bg-black hover:bg-[#FF3E00] border border-white/20 text-zinc-400 hover:text-white text-[10px] font-bold font-mono transition-colors flex items-center gap-1 cursor-pointer"
                              title="Deny / Decline"
                            >
                              <X className="w-3 h-3" /> Decline
                            </button>
                          )}
                          <button
                            onClick={() => handleBookingDelete(booking.id)}
                            className="p-1 rounded-none hover:bg-[#FF3E00]/20 text-zinc-600 hover:text-[#FF3E00] transition-colors cursor-pointer"
                            title="Wipe Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}          {/* Sub Tab Panel - CATALOG MANAGEMENT */}
          {activeSubTab === 'mixtapes' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 min-h-[300px]">
              {/* Left Side: Upload Mix Form */}
              <div className="bg-[#111111] border border-white/10 p-5 space-y-4 rounded-none shadow-[4px_4px_0px_0px_rgba(240,240,240,0.05)]">
                <div className="border-b-2 border-white/10 pb-2">
                  <h4 className="text-base font-black text-white font-display uppercase tracking-tight flex items-center gap-1.5">
                    <FilePlus className="w-4 h-4 text-[#FF3E00]" /> Upload New Mixtape
                  </h4>
                  <p className="text-[10px] text-zinc-550 font-mono uppercase tracking-widest mt-0.5">Fill out mixtape metadata instantly.</p>
                </div>

                <form onSubmit={handleCreateMixtape} className="space-y-3">
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Mixtape Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Summer Resonance"
                      value={mixTitle}
                      onChange={(e) => setMixTitle(e.target.value)}
                      className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Genre Curations</label>
                      <input
                        type="text"
                        placeholder="e.g. Deep House / Tech"
                        value={mixGenre}
                        onChange={(e) => setMixGenre(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Set Length (Min:Sec)</label>
                      <input
                        type="text"
                        placeholder="e.g. 54:12"
                        value={mixDuration}
                        onChange={(e) => setMixDuration(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Cover Art Photo * (Upload)</label>
                    <div 
                      onDragEnter={handleMixDrag}
                      onDragLeave={handleMixDrag}
                      onDragOver={handleMixDrag}
                      onDrop={handleMixDrop}
                      className={`relative flex flex-col items-center justify-center border-2 border-dashed p-4 text-center cursor-pointer min-h-[120px] transition-all rounded-none ${
                        mixDragActive 
                          ? 'border-[#FF3E00] bg-[#FF3E00]/10' 
                          : mixImgUrl 
                            ? 'border-zinc-750 bg-black/50' 
                            : 'border-white/10 hover:border-zinc-500 bg-black/20'
                      }`}
                    >
                      <input 
                        type="file" 
                        accept="image/*"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            handleMixImageFile(e.target.files[0]);
                          }
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        required={!mixImgUrl}
                      />
                      
                      {mixImgUploading ? (
                        <div className="flex flex-col items-center space-y-1.5 pointer-events-none py-1">
                          <RefreshCw className="w-5 h-5 text-[#FF3E00] animate-spin" />
                          <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">Uploading Cover Art...</p>
                        </div>
                      ) : mixImgUrl ? (
                        <div className="flex flex-col items-center space-y-2 pointer-events-none">
                          <img 
                            src={mixImgUrl} 
                            alt="Cover Art Preview" 
                            className="w-14 h-14 object-cover border border-white/20 shadow-md"
                            referrerPolicy="no-referrer"
                          />
                          <p className="text-[10px] font-mono text-[#FF3E00] uppercase font-bold tracking-wider">Ready to publish</p>
                          <button 
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setMixImgUrl("");
                            }}
                            className="pointer-events-auto mt-1 px-2 py-0.5 bg-zinc-900 border border-white/10 hover:border-[#FF3E00] text-[9px] font-mono text-zinc-400 hover:text-white transition-colors"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center space-y-1.5 pointer-events-none py-1">
                          <Upload className="w-5 h-5 text-zinc-500 animate-pulse" />
                          <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">
                            {mixDragActive ? "Drop Cover Art Here" : "Drag cover art here or click"}
                          </p>
                          <p className="text-[8px] font-mono text-zinc-650 uppercase">JPEG / PNG Auto-resized</p>
                        </div>
                      )}
                    </div>
                    {mixUploadError && (
                      <p className="text-[9px] font-mono text-[#FF3E00] mt-1 uppercase tracking-wider">{mixUploadError}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between border-b border-white/10 mb-2">
                      <label className="block text-[9px] font-mono uppercase text-zinc-500 tracking-wider">Audio Source *</label>
                      <div className="flex gap-2 text-[9px] font-mono uppercase tracking-wider pb-1">
                        <button
                          type="button"
                          onClick={() => {
                            setMixAudioSource('link');
                          }}
                          className={`px-2 py-0.5 border transition-colors ${mixAudioSource === 'link' ? 'bg-[#FF3E00]/20 text-[#FF3E00] border-[#FF3E00]' : 'bg-transparent text-zinc-500 border-transparent hover:text-zinc-300'}`}
                        >
                          Link URL
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMixAudioSource('upload');
                          }}
                          className={`px-2 py-0.5 border transition-colors ${mixAudioSource === 'upload' ? 'bg-[#FF3E00]/20 text-[#FF3E00] border-[#FF3E00]' : 'bg-transparent text-zinc-500 border-transparent hover:text-zinc-300'}`}
                        >
                          Desktop Upload
                        </button>
                      </div>
                    </div>

                    {mixAudioSource === 'link' ? (
                      <div>
                        <input
                          type="text"
                          required={mixAudioSource === 'link'}
                          placeholder="https://xyz.com/mix.mp3"
                          value={mixAudioUrl.startsWith('data:audio') || mixAudioUrl.startsWith('/uploads/') ? '' : mixAudioUrl}
                          onChange={(e) => setMixAudioUrl(e.target.value)}
                          className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                        />
                      </div>
                    ) : (
                      <div>
                        <div 
                          onDragEnter={handleMixAudioDrag}
                          onDragLeave={handleMixAudioDrag}
                          onDragOver={handleMixAudioDrag}
                          onDrop={handleMixAudioDrop}
                          className={`relative flex flex-col items-center justify-center border-2 border-dashed p-4 text-center cursor-pointer min-h-[120px] transition-all rounded-none ${
                            mixAudioDragActive 
                              ? 'border-[#FF3E00] bg-[#FF3E00]/10' 
                              : mixAudioUrl 
                                ? 'border-zinc-750 bg-black/50' 
                                : 'border-white/10 hover:border-zinc-500 bg-black/20'
                          }`}
                        >
                          <input 
                            type="file" 
                            accept="audio/*"
                            onChange={(e) => {
                              if (e.target.files && e.target.files[0]) {
                                handleMixAudioFile(e.target.files[0]);
                              }
                            }}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            required={mixAudioSource === 'upload' && !mixAudioUrl}
                          />
                          
                          {mixAudioUploading ? (
                            <div className="flex flex-col items-center space-y-1.5 pointer-events-none py-1 w-full px-4">
                              <RefreshCw className="w-5 h-5 text-[#FF3E00] animate-spin" />
                              <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">
                                Uploading Audio File: {mixAudioUploadProgress}%
                              </p>
                              <div className="w-full bg-zinc-900 h-1.5 border border-white/5 overflow-hidden mt-1 max-w-[200px]">
                                <div 
                                  className="bg-[#FF3E00] h-full transition-all duration-150" 
                                  style={{ width: `${mixAudioUploadProgress}%` }}
                                />
                              </div>
                            </div>
                          ) : mixAudioUrl ? (
                            <div className="flex flex-col items-center space-y-2 pointer-events-none">
                              <p className="text-xs font-mono font-bold text-white truncate max-w-[280px]">
                                🎵 {mixAudioFileName || "desktop_audio_mix.mp3"}
                              </p>
                              <p className="text-[10px] font-mono text-[#FF3E00] uppercase font-bold tracking-wider">Audio processed successfully</p>
                              {mixDuration && (
                                <p className="text-[9px] font-mono text-zinc-500">EST. LENGTH: {mixDuration}</p>
                              )}
                              <button 
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setMixAudioUrl("");
                                  setMixAudioFileName("");
                                }}
                                className="pointer-events-auto mt-1 px-2 py-0.5 bg-zinc-900 border border-white/10 hover:border-[#FF3E00] text-[9px] font-mono text-zinc-400 hover:text-white transition-colors"
                              >
                                Remove
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center space-y-1.5 pointer-events-none py-1">
                              <Upload className="w-5 h-5 text-zinc-500 animate-pulse" />
                              <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">
                                {mixAudioDragActive ? "Drop Audio File Here" : "Drag audio file here or click"}
                              </p>
                              <p className="text-[8px] font-mono text-zinc-650 uppercase">Supports any audio size (MP3 / WAV / M4A)</p>
                            </div>
                          )}
                        </div>
                        {mixAudioUploadError && (
                          <p className="text-[9px] font-mono text-[#FF3E00] mt-1 uppercase tracking-wider">{mixAudioUploadError}</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Mixtape Description</label>
                    <textarea
                      rows={2}
                      placeholder="Short editorial summary of the set tracklist..."
                      value={mixDesc}
                      onChange={(e) => setMixDesc(e.target.value)}
                      className="w-full bg-black border border-white/10 rounded-none p-2 px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono resize-none placeholder:text-zinc-700"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full h-10 bg-[#FF3E00] text-white font-mono font-black uppercase tracking-widest text-xs rounded-none hover:bg-white hover:text-black transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Publish Mixtape
                  </button>
                </form>
              </div>

              {/* Right Side: Existing catalogs list */}
              <div className="bg-[#111111] border border-white/10 p-5 flex flex-col rounded-none shadow-[4px_4px_0px_0px_rgba(240,240,240,0.05)]">
                <div className="border-b-2 border-white/10 pb-2 mb-3">
                  <h4 className="text-base font-black text-white font-display uppercase tracking-tight">Current Library ({mixtapes.length})</h4>
                  <p className="text-[10px] text-zinc-550 font-mono uppercase tracking-widest mt-0.5">Remove older items from target array.</p>
                </div>

                <div className="space-y-2 overflow-y-auto max-h-[310px] pr-1 flex-grow">
                  {mixtapes.map((m) => (
                    <div key={m.id} className="p-2.5 bg-black border border-white/10 flex items-center justify-between gap-3 text-xs rounded-none">
                      <div className="flex items-center gap-3 min-w-0">
                        <img 
                          src={m.imageUrl} 
                          alt={m.title} 
                          className="w-9 h-9 rounded-none object-cover border border-white/15 flex-shrink-0" 
                        />
                        <div className="min-w-0">
                          <span className="block font-black text-white truncate font-display uppercase tracking-tight text-xs">{m.title}</span>
                          <span className="block text-[9px] text-zinc-500 font-mono uppercase tracking-wide mt-0.5">{m.genre} • {m.duration}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          onClick={() => handleDeleteMixtape(m.id)}
                          className="p-1.5 rounded-none hover:bg-[#FF3E00]/25 text-zinc-650 hover:text-[#FF3E00] transition-colors cursor-pointer"
                          title="Purge mixtape"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          {/* Sub Tab Panel - GIGS / EVENTS */}
          {activeSubTab === 'events' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 min-h-[300px]">
              {/* Tour Date Form */}
              <div className="bg-[#111111] border border-white/10 p-5 space-y-4 rounded-none shadow-[4px_4px_0px_0px_rgba(240,240,240,0.05)]">
                <div className="border-b-2 border-white/10 pb-2">
                  <h4 className="text-base font-black text-white font-display uppercase tracking-tight flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#FF3E00]" /> Create Tour Gig
                  </h4>
                  <p className="text-[10px] text-zinc-550 font-mono uppercase tracking-widest mt-0.5">Publish upcoming booking locations.</p>
                </div>

                <form onSubmit={handleCreateEvent} className="space-y-3">
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Event/Show Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Summer Solstice Ibiza"
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Venue Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Space Terrace"
                        value={evVenue}
                        onChange={(e) => setEvVenue(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">City, Country *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Ibiza, ES"
                        value={evCity}
                        onChange={(e) => setEvCity(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Show Date *</label>
                      <input
                        type="date"
                        required
                        value={evDate}
                        onChange={(e) => setEvDate(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono scheme-dark"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Performance Slot Time</label>
                      <input
                        type="text"
                        placeholder="e.g. 22:00 - End"
                        value={evTime}
                        onChange={(e) => setEvTime(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Gig Status</label>
                    <select
                      value={evStatus}
                      onChange={(e) => setEvStatus(e.target.value as any)}
                      className="w-full h-9 bg-black border border-white/10 rounded-none px-2.5 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono"
                    >
                      <option value="Upcoming">Upcoming / Active</option>
                      <option value="Sold Out">Sold Out</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="w-full h-10 bg-[#FF3E00] text-white font-mono font-black uppercase tracking-widest text-xs rounded-none hover:bg-white hover:text-black transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Publish Gig
                  </button>
                </form>
              </div>

              {/* Existing Shows list */}
              <div className="bg-[#111111] border border-white/10 p-5 flex flex-col rounded-none shadow-[4px_4px_0px_0px_rgba(240,240,240,0.05)]">
                <div className="border-b-2 border-white/10 pb-2 mb-3">
                  <h4 className="text-base font-black text-white font-display uppercase tracking-tight">Tour Calendar ({events.length})</h4>
                  <p className="text-[10px] text-zinc-550 font-mono uppercase tracking-widest mt-0.5">Delete cancelled or historic listings.</p>
                </div>

                <div className="space-y-2 overflow-y-auto max-h-[310px] pr-1 flex-grow">
                  {events.map((e) => (
                    <div key={e.id} className="p-2.5 bg-black border border-white/10 flex items-center justify-between gap-3 text-xs rounded-none">
                      <div className="min-w-0">
                        <span className="block font-black text-white truncate font-display uppercase tracking-tight text-xs">{e.title}</span>
                        <span className="block text-[9px] text-zinc-550 font-mono uppercase mt-0.5">
                          {e.date} @ {e.venue} ({e.city})
                        </span>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={`px-1.5 py-0.5 rounded-none text-[8px] font-mono font-bold leading-none uppercase ${
                          e.status === 'Upcoming'
                            ? 'bg-[#FF3E00]/15 text-[#FF3E00] border border-[#FF3E00]/35'
                            : e.status === 'Sold Out'
                            ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                            : 'bg-zinc-805 text-zinc-400 border border-white/10'
                        }`}>
                          {e.status}
                        </span>

                        <button
                          onClick={() => handleDeleteEvent(e.id)}
                          className="p-1.5 rounded-none hover:bg-[#FF3E00]/25 text-zinc-650 hover:text-[#FF3E00] transition-colors cursor-pointer"
                          title="Purge Gig"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Sub Tab Panel - EDIT BIO PROFILE */}
          {activeSubTab === 'profile' && (
            <div className="bg-[#111111] border border-white/10 p-5 min-h-[300px] rounded-none shadow-[4px_4px_0px_0px_rgba(240,240,240,0.05)]">
              <div className="border-b-2 border-white/10 pb-2.5 mb-4">
                <h4 className="text-base font-black text-white font-display uppercase tracking-tight">Edit DJ Identity Attributes</h4>
                <p className="text-[10px] text-zinc-550 font-mono uppercase tracking-widest mt-0.5">Update bio configurations synced live to viewers.</p>
              </div>

              <form onSubmit={handleUpdateProfile} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">DJ Stage Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. DJ NEON SHADOW"
                      value={profName}
                      onChange={(e) => setProfName(e.target.value)}
                      className="w-full h-10 bg-black border border-white/10 rounded-none px-4 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Branding Tagline (Slogan)</label>
                    <input
                      type="text"
                      placeholder="Curated melodic house vibrations..."
                      value={profTagline}
                      onChange={(e) => setProfTagline(e.target.value)}
                      className="w-full h-10 bg-black border border-white/10 rounded-none px-4 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Avatar Profile Photo URL</label>
                    <input
                      type="text"
                      placeholder="https://images.unsplash.com/..."
                      value={profAvatar}
                      onChange={(e) => setProfAvatar(e.target.value)}
                      className="w-full h-10 bg-black border border-white/10 rounded-none px-4 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">YouTube Video embed URL</label>
                    <input
                      type="text"
                      placeholder="e.g. https://www.youtube.com/embed/dQw4w9WgXcQ"
                      value={profVideo}
                      onChange={(e) => setProfVideo(e.target.value)}
                      className="w-full h-10 bg-black border border-white/10 rounded-none px-4 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1 tracking-wider">Comprehensive Biography</label>
                  <textarea
                    rows={4}
                    placeholder="Enter full performance history, releases, accolades, and booking terms..."
                    value={profBio}
                    onChange={(e) => setProfBio(e.target.value)}
                    className="w-full bg-black border border-white/10 rounded-none p-3 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono resize-none placeholder:text-zinc-700"
                  />
                </div>

                {/* Socials cluster */}
                <div className="border-t-2 border-white/10 pt-4">
                  <span className="block text-[10px] font-mono text-zinc-400 mb-3 uppercase tracking-wider font-bold">Social Channels Matrix</span>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <span className="text-[9px] font-mono text-zinc-500 block mb-1 uppercase">Instagram Link</span>
                      <input
                        type="text"
                        placeholder="https://instagram.com/handle"
                        value={profInsta}
                        onChange={(e) => setProfInsta(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-2.5 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                    <div>
                      <span className="text-[9px] font-mono text-zinc-500 block mb-1 uppercase">Soundcloud Profile</span>
                      <input
                        type="text"
                        placeholder="https://soundcloud.com/handle"
                        value={profSound}
                        onChange={(e) => setProfSound(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-2.5 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                    <div>
                      <span className="text-[9px] font-mono text-zinc-500 block mb-1 uppercase">Youtube Station</span>
                      <input
                        type="text"
                        placeholder="https://youtube.com/channel"
                        value={profYoutube}
                        onChange={(e) => setProfYoutube(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-2.5 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                    <div>
                      <span className="text-[9px] font-mono text-zinc-500 block mb-1 uppercase">Twitter/X Link</span>
                      <input
                        type="text"
                        placeholder="https://x.com/handle"
                        value={profTwitter}
                        onChange={(e) => setProfTwitter(e.target.value)}
                        className="w-full h-9 bg-black border border-white/10 rounded-none px-2.5 text-xs text-white focus:outline-none focus:border-[#FF3E00] font-mono placeholder:text-zinc-700"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full h-11 bg-[#FF3E00] text-white font-mono font-black uppercase tracking-widest text-xs rounded-none hover:bg-white hover:text-black transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
                  >
                    <Save className="w-4 h-4" /> Save Profile Configurations
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
