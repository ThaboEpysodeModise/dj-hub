/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Mixtape {
  id: string;
  title: string;
  description: string;
  genre: string;
  duration: string; // e.g. "54:20"
  audioUrl: string;
  imageUrl: string;
  downloadCount: number;
  playCount: number;
  likes: number;
  createdAt: any; // firestore Timestamp or Date
}

export interface Booking {
  id: string;
  userName: string;
  userEmail: string;
  eventDate: string;
  venue: string;
  eventType: string; // e.g. Club Show, Festival, Wedding, Corporate
  budget: string;
  details: string;
  status: 'pending' | 'confirmed' | 'declined';
  createdAt: any;
}

export interface DJEvent {
  id: string;
  title: string;
  venue: string;
  city: string;
  date: string;
  time: string;
  ticketUrl?: string;
  status: 'Upcoming' | 'Sold Out' | 'Completed';
  createdAt: any;
}

export interface DJProfile {
  name: string;
  tagline: string;
  bio: string;
  avatarUrl: string;
  videoUrl?: string; // e.g. YouTube promo video
  socials: {
    instagram?: string;
    soundcloud?: string;
    youtube?: string;
    twitter?: string;
  };
}

export interface Analytics {
  totalDownloads: number;
  totalPlays: number;
  totalBookings: number;
  pageViews: number;
}
