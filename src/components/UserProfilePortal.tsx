/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  sendEmailVerification, 
  updateProfile,
  User as FirebaseUser
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType, storage } from "../firebase";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { 
  User, 
  Mail, 
  Lock, 
  AlertCircle, 
  CheckCircle2, 
  Upload, 
  ArrowRight, 
  Sparkles, 
  FileCheck, 
  Loader2,
  RefreshCw
} from "lucide-react";

interface UserProfile {
  displayName: string;
  email: string;
  bio: string;
  avatarUrl: string;
}

export function UserProfilePortal() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  
  // Form values
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");

  // States
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);

  // Monitor Auth Changes
  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setIsEmailVerified(currentUser.emailVerified);
        fetchUserProfile(currentUser.uid, currentUser.email || "");
      } else {
        // Reset state
        setDisplayName("");
        setBio("");
        setAvatarUrl("");
      }
    });
    return unsubscribe;
  }, []);

  // Fetch Firestore User Profile details
  const fetchUserProfile = async (uid: string, userEmail: string) => {
    try {
      const userDocRef = doc(db, "users", uid);
      const snap = await getDoc(userDocRef);
      if (snap.exists()) {
        const data = snap.data();
        setDisplayName(data.displayName || "");
        setBio(data.bio || "");
        setAvatarUrl(data.avatarUrl || "");
      } else {
        // Profile doesn't exist yet, populate fields with default values
        setDisplayName(auth.currentUser?.displayName || "");
        setBio("");
        setAvatarUrl("");
      }
    } catch (err) {
      console.error("Error fetching user profile:", err);
    }
  };

  // Sign Up Handler
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !displayName) {
      setError("Please fill out all required fields.");
      return;
    }
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      // 1. Create firebase user credentials
      const userCred = await createUserWithEmailAndPassword(auth, email, password);
      const newUser = userCred.user;

      // 2. Set profile displayName in Auth
      await updateProfile(newUser, { displayName });

      // 3. Create document in Firestore "users" collection
      const userDocRef = doc(db, "users", newUser.uid);
      await setDoc(userDocRef, {
        displayName,
        email: newUser.email,
        bio: "",
        avatarUrl: "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      // 4. Send Verification Email (verification method)
      await sendEmailVerification(newUser);
      
      setSuccess("Account registered! A verification link has been sent to your email. Please check your inbox and confirm.");
      setIsEmailVerified(false);
      setUser(newUser);
    } catch (err: any) {
      console.error("Sign up error:", err);
      setError(err.message || "Registration failed. Try again.");
    } finally {
      setLoading(false);
    }
  };

  // Sign In Handler
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError("Please enter your email and password.");
      return;
    }
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const userCred = await signInWithEmailAndPassword(auth, email, password);
      const signedInUser = userCred.user;
      setIsEmailVerified(signedInUser.emailVerified);
      await fetchUserProfile(signedInUser.uid, signedInUser.email || "");
      setSuccess("Welcome back!");
    } catch (err: any) {
      console.error("Sign in error:", err);
      setError("Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  // Send Email Verification (Manual Trigger)
  const handleSendVerification = async () => {
    if (!auth.currentUser) return;
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setSuccess("Verification email dispatched. Please check your spam folder if you do not receive it in 2 minutes.");
    } catch (err: any) {
      setError(err.message || "Failed to dispatch verification email.");
    } finally {
      setLoading(false);
    }
  };

  // Check verification status from firebase backend
  const checkVerificationStatus = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      // Force reload auth state
      await auth.currentUser.reload();
      const isVerified = auth.currentUser.emailVerified;
      setIsEmailVerified(isVerified);
      if (isVerified) {
        setSuccess("Excellent! Your email is now successfully verified. Full database access unlocked.");
      } else {
        setError("Your email is still not verified. Please check your email inbox.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to reload user verification state.");
    } finally {
      setLoading(false);
    }
  };

  // Save User Profile update
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    if (!displayName.trim()) {
      setError("Name field is required.");
      return;
    }
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      // Enforce email verification for updates as per firestore security rules
      if (!isEmailVerified) {
        throw new Error("You must verify your email address to update your profile.");
      }

      const uid = auth.currentUser.uid;
      const userDocRef = doc(db, "users", uid);

      // Check if document exists first to decide set or update
      const snap = await getDoc(userDocRef);
      if (snap.exists()) {
        await updateDoc(userDocRef, {
          displayName,
          bio,
          avatarUrl,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(userDocRef, {
          displayName,
          email: auth.currentUser.email || "",
          bio,
          avatarUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      // Also sync display name to auth object
      await updateProfile(auth.currentUser, { displayName });

      setSuccess("Profile synchronized successfully with Firestore!");
    } catch (err: any) {
      console.error("Save profile error:", err);
      setError(err.message || "Failed to update profile settings.");
      handleFirestoreError(err, OperationType.UPDATE, `users/${auth.currentUser?.uid}`);
    } finally {
      setLoading(false);
    }
  };

  // Avatar Upload Handler
  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !auth.currentUser) return;

    setAvatarUploading(true);
    setError("");
    setSuccess("");

    try {
      let uploadedUrl = "";
      try {
        // Try fully serverless direct upload to Firebase Storage
        const uniqueName = `${Date.now()}-${file.name}`;
        const storageRef = ref(storage, `avatars/${auth.currentUser.uid}/${uniqueName}`);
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
        console.log("Using server upload fallback for avatar photo...");
        const idToken = await auth.currentUser.getIdToken();
        const formData = new FormData();
        formData.append("image", file);

        // Upload with ID Token verification in header
        const response = await fetch("/api/upload-image", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${idToken}`
          },
          body: formData
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || "Failed to upload avatar picture.");
        }

        const data = await response.json();
        uploadedUrl = data.url;
      }

      setAvatarUrl(uploadedUrl);
      setSuccess("Avatar uploaded! Remember to save your profile to persist changes.");
    } catch (err: any) {
      console.error("Avatar upload error:", err);
      setError(err.message || "An error occurred uploading the avatar.");
    } finally {
      setAvatarUploading(false);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto p-4 md:p-8 select-none">
      {!user ? (
        /* ================= AUTHENTICATION FLOWS ================= */
        <div className="bg-[#111111] border-2 border-[#F0F0F0] p-6 md:p-8 space-y-6 shadow-[8px_8px_0px_0px_#FF3E00] relative">
          <div className="absolute top-0 right-0 bg-[#FF3E00] text-black font-mono text-[9px] font-bold px-2.5 py-1 uppercase tracking-widest">
            {authMode === "signin" ? "AUTH_SESSION_INBOUND" : "NEW_USER_PROVISIONING"}
          </div>

          <div className="border-b border-white/10 pb-4">
            <div className="flex items-center gap-2 text-[#FF3E00] text-xs tracking-widest font-mono uppercase font-bold mb-1">
              <Sparkles className="w-4 h-4" /> DJ Vortex Club
            </div>
            <h3 className="text-2xl md:text-3xl font-black text-white font-display uppercase tracking-tight">
              {authMode === "signin" ? "Sign In To Account" : "Create Club Account"}
            </h3>
            <p className="text-xs text-zinc-400 mt-1 uppercase font-mono tracking-wider">
              {authMode === "signin" 
                ? "Access saved mixes, exclusive updates, and management panels."
                : "Register with verified email to construct your user details profile."}
            </p>
          </div>

          {/* Feedback alerts */}
          {error && (
            <div className="p-4 bg-rose-500/10 border border-rose-500 text-rose-400 text-xs flex items-start gap-2.5 font-mono uppercase">
              <AlertCircle className="w-4.5 h-4.5 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-4 bg-emerald-550/10 border border-emerald-500 text-emerald-400 text-xs flex items-start gap-2.5 font-mono uppercase">
              <CheckCircle2 className="w-4.5 h-4.5 flex-shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={authMode === "signin" ? handleSignIn : handleSignUp} className="space-y-4 font-mono">
            {authMode === "signup" && (
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1.5 tracking-wider">
                  Profile Name / Nickname <span className="text-[#FF3E00]">*</span>
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. DJ Fanatic"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-11 bg-black border border-white/20 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#FF3E00] rounded-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1.5 tracking-wider">
                Email Address <span className="text-[#FF3E00]">*</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 bg-black border border-white/20 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#FF3E00] rounded-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1.5 tracking-wider">
                Password <span className="text-[#FF3E00]">*</span>
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 bg-black border border-white/20 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-[#FF3E00] rounded-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 bg-[#FF3E00] text-white hover:bg-[#F0F0F0] hover:text-black font-black uppercase text-xs tracking-widest rounded-none transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Synchronizing Credentials...
                </>
              ) : authMode === "signin" ? (
                "Authenticate Account"
              ) : (
                "Deploy New Profile Account"
              )}
            </button>
          </form>

          <div className="text-center pt-4 border-t border-white/10 flex items-center justify-between font-mono text-xs">
            <span className="text-zinc-500 uppercase tracking-wide">
              {authMode === "signin" ? "No account registered?" : "Already possess account?"}
            </span>
            <button
              onClick={() => {
                setAuthMode(authMode === "signin" ? "signup" : "signin");
                setError("");
                setSuccess("");
              }}
              className="text-[#FF3E00] hover:underline uppercase font-bold tracking-widest cursor-pointer"
            >
              {authMode === "signin" ? "[ Create Account ]" : "[ Sign In Instead ]"}
            </button>
          </div>
        </div>
      ) : (
        /* ================= USER PROFILE VIEW / EDIT ================= */
        <div className="space-y-6">
          {/* Email Verification Box */}
          {!isEmailVerified && (
            <div className="bg-amber-500/10 border-2 border-amber-500 p-4 font-mono uppercase text-xs text-amber-300 space-y-3">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 flex-shrink-0 text-amber-400 mt-0.5" />
                <div>
                  <span className="font-bold block text-amber-400">EMAIL_VERIFICATION_REQUIRED</span>
                  Your account profile's email is not yet verified. In compliance with active Firestore Security Rules, you cannot modify your profile details or upload assets until verified.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1 pl-7">
                <button
                  onClick={handleSendVerification}
                  disabled={loading}
                  className="px-3 py-1.5 bg-amber-500 text-black hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 font-bold text-[10px] cursor-pointer"
                >
                  Resend Verification Email
                </button>
                <button
                  onClick={checkVerificationStatus}
                  disabled={loading}
                  className="px-3 py-1.5 border border-amber-500 text-amber-300 hover:bg-amber-500/10 disabled:border-zinc-800 disabled:text-zinc-500 font-bold text-[10px] cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                  Check Verification Status
                </button>
              </div>
            </div>
          )}

          {/* User profile settings card */}
          <div className="bg-[#111111] border-2 border-[#F0F0F0] p-6 md:p-8 space-y-6 shadow-[8px_8px_0px_0px_#FF3E00] relative">
            <div className="absolute top-0 right-0 bg-[#FF3E00] text-black font-mono text-[9px] font-bold px-2.5 py-1 uppercase tracking-widest">
              PROFILE_TERMINAL_CONFIG
            </div>

            <div className="border-b border-white/10 pb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <span className="text-[#FF3E00] text-xs font-mono tracking-[0.3em] uppercase font-bold">USER CONSOLE</span>
                <h3 className="text-2xl font-black text-white font-display uppercase tracking-tight">
                  Account Dashboard
                </h3>
                <p className="text-[10.5px] text-zinc-500 font-mono uppercase tracking-wider mt-0.5">
                  UID: <span className="text-zinc-400 font-bold">{user.uid}</span>
                </p>
              </div>

              {/* Avatar visualization */}
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 bg-zinc-900 border border-white/20 flex items-center justify-center overflow-hidden relative group">
                  {avatarUrl ? (
                    <img 
                      src={avatarUrl} 
                      alt="Avatar" 
                      className="w-full h-full object-cover" 
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <User className="w-8 h-8 text-zinc-650" />
                  )}
                  {avatarUploading && (
                    <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-xs text-[#FF3E00] font-bold font-mono">
                      <Loader2 className="w-4 h-4 animate-spin" />
                    </div>
                  )}
                </div>

                {isEmailVerified && (
                  <div>
                    <label className="block px-2.5 py-1.5 bg-zinc-900 border border-white/15 hover:border-[#FF3E00] font-mono text-[10px] uppercase font-bold text-zinc-400 hover:text-white cursor-pointer select-none transition-colors">
                      <Upload className="w-3 h-3 inline mr-1" />
                      Upload Avatar
                      <input 
                        type="file" 
                        accept="image/*" 
                        onChange={handleAvatarFileChange} 
                        className="hidden" 
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>

            {/* Feedback alerts */}
            {error && (
              <div className="p-4 bg-rose-500/10 border border-rose-500 text-rose-400 text-xs flex items-start gap-2.5 font-mono uppercase">
                <AlertCircle className="w-4.5 h-4.5 flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="p-4 bg-emerald-550/10 border border-emerald-500 text-emerald-400 text-xs flex items-start gap-2.5 font-mono uppercase">
                <CheckCircle2 className="w-4.5 h-4.5 flex-shrink-0 mt-0.5" />
                <span>{success}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4 md:space-y-5 font-mono text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1.5 tracking-wider">
                    Profile Name / Nickname <span className="text-[#FF3E00]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. John Doe"
                    disabled={!isEmailVerified}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-11 bg-black border border-white/20 px-4 text-sm text-white focus:outline-none focus:border-[#FF3E00] rounded-none disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1.5 tracking-wider">
                    Email Account (Immutable)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={user.email || ""}
                    className="w-full h-11 bg-zinc-950/80 border border-white/10 px-4 text-sm text-zinc-500 rounded-none cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1.5 tracking-wider">
                  Custom Avatar URL (Fallback)
                </label>
                <input
                  type="text"
                  placeholder="https://example.com/avatar.jpg"
                  disabled={!isEmailVerified}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  className="w-full h-11 bg-black border border-white/20 px-4 text-sm text-white focus:outline-none focus:border-[#FF3E00] rounded-none disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1.5 tracking-wider">
                  Profile Biography
                </label>
                <textarea
                  rows={4}
                  placeholder="Describe your musical vibe, underground preferences, or agency associations..."
                  disabled={!isEmailVerified}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full bg-black border border-white/20 p-3.5 text-sm text-white focus:outline-none focus:border-[#FF3E00] rounded-none resize-none disabled:opacity-50"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading || !isEmailVerified}
                  className="w-full h-12 bg-[#FF3E00] hover:bg-[#F0F0F0] text-white hover:text-black disabled:bg-zinc-800 disabled:text-zinc-500 font-black uppercase text-xs tracking-widest rounded-none flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-99"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Synchronizing Profile with Firestore...
                    </>
                  ) : (
                    "Save Profile settings"
                  )}
                </button>
                <p className="text-center mt-3 text-[9px] text-zinc-500 uppercase tracking-widest">
                  Secure direct sync with Enterprise Firestore DB
                </p>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Verification Setup Guide */}
      <div className="mt-8 bg-black/40 border border-white/10 p-5 font-mono text-[10.5px] text-zinc-400 uppercase space-y-2">
        <span className="font-bold text-[#FF3E00] tracking-wider block">Firebase Integration Checklist</span>
        <p>To enable email authentication in your workspace:</p>
        <ol className="list-decimal pl-5 space-y-1 text-zinc-500">
          <li>Access your Firebase Web Console panel at Google.</li>
          <li>Navigate to <strong className="text-zinc-350">Authentication &gt; Sign-In Method</strong>.</li>
          <li>Activate the <strong className="text-zinc-350">Email/Password</strong> sign-in provider.</li>
          <li>Save changes. Verified users can then write safely to Firestore databases!</li>
        </ol>
      </div>
    </div>
  );
}
