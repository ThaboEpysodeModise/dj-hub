/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, getDocs, doc, setDoc, query, limit, writeBatch } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { Mixtape, DJEvent, DJProfile, Analytics } from "../types";

export const INITIAL_PROFILE: DJProfile = {
  name: "DJ NEON SHADOW",
  tagline: "Earthy Basslines meets Cyberpunk Beats. Late-night frequencies for the soul.",
  bio: "Hailing from the underground scene of Berlin and Johannesburg, DJ Neon Shadow blends modular synth-wave with deep afro-house rhythms. Having performed at major venues across Europe and Africa, Neon Shadow delivers an immersive audio-visual journey that bridges the organic and the digital. Explore and download official mixtapes below, view tour dates, or inquire for custom club bookings.",
  avatarUrl: "https://images.unsplash.com/photo-1571266028243-e4733b0f0bb1?w=500&auto=format&fit=crop&q=80",
  videoUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ", // rickroll as high-fidelity placeholder
  socials: {
    instagram: "https://instagram.com",
    soundcloud: "https://soundcloud.com",
    youtube: "https://youtube.com",
    twitter: "https://twitter.com"
  }
};

export const INITIAL_MIXTAPES: Omit<Mixtape, "id">[] = [
  {
    title: "Sunset Horizons Vol. 1",
    description: "A dreamy, warm melodic house mix perfect for sunset beach clubs and early drives. Featuring afro-tech drums and deep progression.",
    genre: "Melodic House / Afro-Tech",
    duration: "12:12",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
    imageUrl: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80",
    downloadCount: 342,
    playCount: 1205,
    likes: 89,
    createdAt: new Date()
  },
  {
    title: "Cyberpunk Resonance",
    description: "High-voltage neon synth-wave and techno rhythms. Designed for nocturnal acceleration and cybernetic vibes.",
    genre: "Electro / Synth-wave",
    duration: "07:38",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
    imageUrl: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=500&auto=format&fit=crop&q=80",
    downloadCount: 521,
    playCount: 1845,
    likes: 194,
    createdAt: new Date()
  },
  {
    title: "Midnight Deep Alchemy",
    description: "Deep organic garage and minimal techno frequencies. Introspective, immersive, and rich with low-end sub bass.",
    genre: "Deep House / Minimal",
    duration: "10:35",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3",
    imageUrl: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=80",
    downloadCount: 289,
    playCount: 940,
    likes: 72,
    createdAt: new Date()
  }
];

export const INITIAL_EVENTS: Omit<DJEvent, "id">[] = [
  {
    title: "Neon Afterhours",
    venue: "The Shelter Club",
    city: "Berlin, DE",
    date: "2026-07-15",
    time: "22:00 - End",
    ticketUrl: "https://residentadvisor.net",
    status: "Upcoming",
    createdAt: new Date()
  },
  {
    title: "Ethereal Echoes Festival",
    venue: "Paradiso Sands Stage",
    city: "Ibiza, ES",
    date: "2026-08-01",
    time: "18:00 - 21:30",
    ticketUrl: "https://residentadvisor.net",
    status: "Upcoming",
    createdAt: new Date()
  },
  {
    title: "Sonic Canvas Live",
    venue: "The Lab",
    city: "Johannesburg, ZA",
    date: "2026-09-12",
    time: "20:00 - 02:00",
    status: "Upcoming",
    createdAt: new Date()
  },
  {
    title: "Equinox Summer Solstice",
    venue: "Rooftop 54",
    city: "London, UK",
    date: "2026-06-10",
    time: "14:00 - 22:00",
    status: "Completed",
    createdAt: new Date()
  }
];

export const INITIAL_STATS: Analytics = {
  totalDownloads: 1152,
  totalPlays: 3990,
  totalBookings: 18,
  pageViews: 5493
};

/**
 * Seeds initial database contents. Checks if profile is empty before seeding.
 */
export async function seedDatabaseIfEmpty() {
  try {
    const profileRef = doc(db, "dj_profile", "main");
    const mCol = collection(db, "mixtapes");
    const eCol = collection(db, "events");
    const sRef = doc(db, "stats", "analytics");

    // Check mixtapes collection count
    const qMixtapes = query(mCol, limit(1));
    const mixtapesSnap = await getDocs(qMixtapes);

    if (mixtapesSnap.empty) {
      console.log("Database is empty. Seeding DJ Hub initial data...");

      // Write profile
      await setDoc(profileRef, INITIAL_PROFILE);

      // Write statistics doc
      await setDoc(sRef, INITIAL_STATS);

      // Batch write mixtapes
      const batch = writeBatch(db);
      
      INITIAL_MIXTAPES.forEach((m, idx) => {
        const mixtapeId = `mix_${idx + 1}`;
        const newDocRef = doc(db, "mixtapes", mixtapeId);
        batch.set(newDocRef, { ...m, id: mixtapeId });
      });

      INITIAL_EVENTS.forEach((e, idx) => {
        const eventId = `event_${idx + 1}`;
        const newDocRef = doc(db, "events", eventId);
        batch.set(newDocRef, { ...e, id: eventId });
      });

      // Also create a test booking so the admin has something to see
      const testBookingRef = doc(db, "bookings", "booking_test_1");
      batch.set(testBookingRef, {
        id: "booking_test_1",
        userName: "Sarah Jenkins",
        userEmail: "sarah.j@example.com",
        eventDate: "2026-10-31",
        venue: "Warehouse 7",
        eventType: "Club Show",
        budget: "$1500 - $2500",
        details: "Looking to book DJ Neon Shadow for our Halloween party. Need high-tempo techno and acid house for our 300+ guests. High-end lighting setup is already provided.",
        status: "pending",
        createdAt: new Date()
      });

      await batch.commit();
      console.log("Seeding complete!");
    } else {
      console.log("Database already initialized.");
    }
  } catch (error) {
    console.error("Error seeding Firestore database:", error);
    handleFirestoreError(error, OperationType.WRITE, "seed_database");
  }
}
