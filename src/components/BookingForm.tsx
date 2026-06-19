/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Send, Sparkles, CheckCircle2, AlertCircle } from "lucide-react";
import { collection, addDoc, doc, updateDoc, increment } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";

export function BookingForm() {
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [venue, setVenue] = useState("");
  const [eventType, setEventType] = useState("Club Show");
  const [budget, setBudget] = useState("");
  const [details, setDetails] = useState("");

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName || !userEmail || !eventDate || !venue) {
      setStatus('error');
      setErrorMessage("Please fill in all required fields marked with *");
      return;
    }

    setLoading(true);
    setStatus('idle');

    try {
      // Add booking to Firestore
      const bookingsCol = collection(db, "bookings");
      const docRef = await addDoc(bookingsCol, {
        userName,
        userEmail,
        eventDate,
        venue,
        eventType,
        budget,
        details,
        status: "pending",
        createdAt: new Date()
      });

      // Update document ID inside the document itself
      await updateDoc(docRef, { id: docRef.id });

      // Increment stats
      const sRef = doc(db, "stats", "analytics");
      await updateDoc(sRef, { totalBookings: increment(1) });

      // Reset form
      setUserName("");
      setUserEmail("");
      setEventDate("");
      setVenue("");
      setBudget("");
      setDetails("");
      setEventType("Club Show");
      setStatus('success');
    } catch (err: any) {
      console.error("Booking submission error:", err);
      setStatus('error');
      setErrorMessage(err.message || "Failed to submit booking. Please try again.");
      handleFirestoreError(err, OperationType.CREATE, "bookings");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto bg-[#111111] border-2 border-[#F0F0F0] p-6 md:p-8 relative select-none shadow-[10px_10px_0px_0px_#FF3E00]">
      {/* Structural elements */}
      <div className="absolute top-0 right-0 bg-[#FF3E00] text-black font-mono text-[9px] font-bold px-2 py-0.5 uppercase tracking-widest">
        SECURE_ITINERARY_INBOUND
      </div>

      <div className="mb-6 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2 text-[#FF3E00] text-xs tracking-widest font-mono uppercase font-bold mb-1">
          <Sparkles className="w-3.5 h-3.5" /> Book DJ Vortex
        </div>
        <h3 className="text-2xl md:text-3xl font-black text-white font-display uppercase tracking-tight">Inquire For Booking</h3>
        <p className="text-sm text-zinc-400 mt-1 uppercase font-mono text-xs opacity-80 tracking-wide">
          Fill out the event details below. Our team responds within 24–48 hours.
        </p>
      </div>

      {status === 'success' ? (
        <div className="py-8 text-center flex flex-col items-center animate-[fadeIn_0.4s_ease-out]">
          <div className="w-16 h-16 bg-emerald-500/10 border-2 border-emerald-500 rounded-none flex items-center justify-center mb-4 text-emerald-400">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h4 className="text-xl font-black text-white font-display uppercase">Inquiry Filed Successfully</h4>
          <p className="text-sm text-zinc-400 mt-2 max-w-md uppercase font-mono text-xs">
            Synchronization completed with Firestore. Review pending in queue db.
          </p>
          <button
            onClick={() => setStatus('idle')}
            className="mt-6 px-6 py-3 bg-[#F0F0F0] hover:bg-[#FF3E00] hover:text-white text-black text-xs font-black uppercase tracking-wider cursor-pointer transition-colors"
          >
            Submit Another Inquiry
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 md:space-y-5">
          {status === 'error' && (
            <div className="p-4 bg-rose-500/10 border border-rose-500 text-rose-400 text-xs flex items-start gap-2.5 font-mono uppercase">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Name */}
            <div>
              <label className="block text-xs font-bold text-zinc-400 mb-1.5 font-mono uppercase tracking-wider">
                Full Name / Agency <span className="text-[#FF3E00]">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. John Doe"
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full h-11 bg-black border border-white/20 rounded-none px-4 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#FF3E00] transition-all"
              />
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-bold text-zinc-400 mb-1.5 font-mono uppercase tracking-wider">
                Email Address <span className="text-[#FF3E00]">*</span>
              </label>
              <input
                type="email"
                placeholder="e.g. j.doe@agency.com"
                required
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                className="w-full h-11 bg-black border border-white/20 rounded-none px-4 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#FF3E00] transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Event Date */}
            <div>
              <label className="block text-xs font-bold text-zinc-400 mb-1.5 font-mono uppercase tracking-wider">
                Event Date <span className="text-[#FF3E00]">*</span>
              </label>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full h-11 bg-black border border-white/20 rounded-none px-4 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#FF3E00] transition-all scheme-dark"
              />
            </div>

            {/* Venue & City */}
            <div>
              <label className="block text-xs font-bold text-zinc-400 mb-1.5 font-mono uppercase tracking-wider">
                Venue & City <span className="text-[#FF3E00]">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Temple Club, Berlin"
                required
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="w-full h-11 bg-black border border-white/20 rounded-none px-4 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#FF3E00] transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Event Type */}
            <div>
              <label className="block text-xs font-bold text-zinc-400 mb-1.5 font-mono uppercase tracking-wider">
                Event Type
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="w-full h-11 bg-black border border-white/20 rounded-none px-3.5 text-sm text-white focus:outline-none focus:border-[#FF3E00] transition-all"
              >
                <option value="Club Show" className="bg-zinc-950">Club Show / Nightclub</option>
                <option value="Festival" className="bg-zinc-950">Festival / Outdoor Stage</option>
                <option value="Private Party" className="bg-zinc-950">Private Event / Birthday</option>
                <option value="Wedding" className="bg-zinc-950">Wedding Reception</option>
                <option value="Corporate" className="bg-zinc-950">Corporate Gathering</option>
              </select>
            </div>

            {/* Budget estimation */}
            <div>
              <label className="block text-xs font-bold text-zinc-400 mb-1.5 font-mono uppercase tracking-wider">
                Est. Performance Budget
              </label>
              <input
                type="text"
                placeholder="e.g. $1,500 – $2,500 USD"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full h-11 bg-black border border-white/20 rounded-none px-4 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#FF3E00] transition-all"
              />
            </div>
          </div>

          {/* Details */}
          <div>
            <label className="block text-xs font-bold text-zinc-400 mb-1.5 font-mono uppercase tracking-wider">
              Performance Details & Specifications
            </label>
            <textarea
              rows={4}
              placeholder="Provide information on stage size, system setup, set length (e.g. 2 hours), and any lighting specifications required..."
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="w-full bg-black border border-white/20 rounded-none p-3.5 text-sm text-white placeholder-zinc-700 focus:outline-none focus:border-[#FF3E00] transition-all resize-none"
            />
          </div>

          {/* Submit button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 bg-[#FF3E00] hover:bg-[#F0F0F0] text-white hover:text-black disabled:bg-zinc-800 disabled:text-zinc-500 font-black uppercase text-xs tracking-widest rounded-none flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-99 disabled:cursor-not-allowed group"
            >
              <Send className={`w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform ${loading ? 'animate-pulse' : ''}`} />
              {loading ? "Filing Inquiry Request..." : "File Booking Request"}
            </button>
            <div className="text-center mt-3 text-[10px] text-zinc-500 font-mono uppercase tracking-wider">
              Secure real-time end-to-end sync with Firestore Cloud.
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
