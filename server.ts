import express from "express";
import path from "path";
import fs from "fs";
import multer from "multer";
import { createServer as createViteServer } from "vite";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Ensure uploads directory exists
  const uploadDir = path.join(process.cwd(), "uploads");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  // Load Firebase config dynamically
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  let firebaseConfig: any = {};
  if (fs.existsSync(configPath)) {
    try {
      firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    } catch (e) {
      console.error("Error reading firebase-applet-config.json", e);
    }
  }

  // Helper to verify Firebase ID Token using Google Identity Toolkit API
  const getFirebaseUser = async (idToken: string) => {
    if (!idToken || !firebaseConfig.apiKey) return null;
    try {
      const response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!response.ok) {
        return null;
      }
      const data: any = await response.json();
      return data.users?.[0] || null;
    } catch (error) {
      console.error("Error verifying ID Token in backend:", error);
      return null;
    }
  };

  // Set up multer storage
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      const ext = path.extname(file.originalname);
      cb(null, file.fieldname + "-" + uniqueSuffix + ext);
    },
  });

  const audioUpload = multer({
    storage,
    // File size limits are disabled to allow audio files of any size (e.g. gigabytes)
    fileFilter: (req, file, cb) => {
      const allowedExts = [".mp3", ".wav", ".m4a"];
      const ext = path.extname(file.originalname).toLowerCase();
      if (allowedExts.includes(ext) || file.mimetype.startsWith("audio/")) {
        cb(null, true);
      } else {
        cb(new Error("Only MP3, WAV, or M4A audio files are allowed."));
      }
    },
  });

  const imageUpload = multer({
    storage,
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB limit for images
    },
    fileFilter: (req, file, cb) => {
      const allowedExts = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
      const ext = path.extname(file.originalname).toLowerCase();
      if (allowedExts.includes(ext) || file.mimetype.startsWith("image/")) {
        cb(null, true);
      } else {
        cb(new Error("Only JPG, JPEG, PNG, WEBP, or GIF image files are allowed."));
      }
    },
  });

  // JSON and urlencoded parsing with exceptionally high limits to support massive payloads
  app.use(express.json({ limit: "5000mb" }));
  app.use(express.urlencoded({ limit: "5000mb", extended: true }));

  // Serve static uploaded files
  app.use("/uploads", express.static(uploadDir));

  // API route for verifying user status from the backend
  app.post("/api/user-status", async (req, res) => {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({ error: "Missing ID token." });
    }
    const user = await getFirebaseUser(token);
    if (!user) {
      return res.status(401).json({ error: "Invalid or expired ID token." });
    }
    res.json({
      uid: user.localId,
      email: user.email,
      emailVerified: user.emailVerified === true || user.emailVerified === "true",
      displayName: user.displayName,
    });
  });

  // API route for audio upload
  app.post("/api/upload-audio", async (req, res) => {
    // Check authentication if token is provided, or require it
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const user = await getFirebaseUser(token);
      if (!user) {
        return res.status(401).json({ error: "Unauthorized: Invalid or expired token." });
      }
      if (user.emailVerified !== true && user.emailVerified !== "true") {
        return res.status(403).json({ error: "Forbidden: Please verify your email address first." });
      }
    }

    audioUpload.single("audio")(req, res, (err) => {
      if (err) {
        let errMsg = err.message || "An error occurred during audio upload.";
        if (err.code === "LIMIT_FILE_SIZE") {
          errMsg = "Audio file too large. Please upload a smaller file.";
        }
        return res.status(400).json({ error: errMsg });
      }
      if (!req.file) {
        return res.status(400).json({ error: "No audio file uploaded." });
      }
      const fileUrl = `/uploads/${req.file.filename}`;
      res.json({ url: fileUrl, filename: req.file.originalname });
    });
  });

  // API route for image/cover upload
  app.post("/api/upload-image", async (req, res) => {
    // Check authentication if token is provided, or require it
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const user = await getFirebaseUser(token);
      if (!user) {
        return res.status(401).json({ error: "Unauthorized: Invalid or expired token." });
      }
      if (user.emailVerified !== true && user.emailVerified !== "true") {
        return res.status(403).json({ error: "Forbidden: Please verify your email address first." });
      }
    }

    imageUpload.single("image")(req, res, (err) => {
      if (err) {
        let errMsg = err.message || "An error occurred during image upload.";
        if (err.code === "LIMIT_FILE_SIZE") {
          errMsg = "Image file too large. Maximum allowed size is 10MB.";
        }
        return res.status(400).json({ error: errMsg });
      }
      if (!req.file) {
        return res.status(400).json({ error: "No image file uploaded." });
      }
      const fileUrl = `/uploads/${req.file.filename}`;
      res.json({ url: fileUrl });
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Ensure request timeout is long enough for any size of audio uploads (e.g., 60 minutes)
  server.timeout = 60 * 60 * 1000;
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
