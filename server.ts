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
    limits: {
      fileSize: 500 * 1024 * 1024, // 500MB limit for mixtape files
    },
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

  // JSON and urlencoded parsing with high limits
  app.use(express.json({ limit: "510mb" }));
  app.use(express.urlencoded({ limit: "510mb", extended: true }));

  // Serve static uploaded files
  app.use("/uploads", express.static(uploadDir));

  // API route for audio upload
  app.post("/api/upload-audio", (req, res) => {
    audioUpload.single("audio")(req, res, (err) => {
      if (err) {
        let errMsg = err.message || "An error occurred during audio upload.";
        if (err.code === "LIMIT_FILE_SIZE") {
          errMsg = "Audio file too large. Maximum allowed size is 500MB.";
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
  app.post("/api/upload-image", (req, res) => {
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

  // Ensure request timeout is long enough for 500MB uploads (e.g., 15 minutes)
  server.timeout = 15 * 60 * 1000;
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
