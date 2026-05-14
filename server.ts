import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import fetch from "node-fetch";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware to parse JSON bodies
  app.use(express.json({ limit: "50mb" }));

  // API Route for Gemini Report Generation
  app.post("/api/generate-report", async (req, res) => {
    try {
      console.log("SERVER KEY IS:", process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.slice(0, 5) + "..." : "UNDEFINED");
      const { params, climaticData, prompt, image } = req.body;
      
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      const systemInstruction = `You are an expert climatologist writing reports based on NASA POWER meteorological data. 
Analyze the provided climatic data and parameters.
Write a comprehensive report explaining the trends, averages, seasonality, and overall climate classification (Köppen context). Return your response in Markdown formatting.`;

      let generatedReport = "";

      // If there's an image, we can try to pass it to the model
      const contents = [
        {
          role: "user",
          parts: [
            { text: `Data Parameters: ${JSON.stringify(params)}
Data Summary: ${JSON.stringify(climaticData)}

Prompt: ${prompt || 'Please generate a comprehensive climatic report covering the historical averages, patterns, and insights for the selected datasets.'}` }
          ]
        }
      ];

      // Note: passing base64 images can be quite large, we'll try to just rely on the data and let the image be rendered client-side on the report.
      // Or we can just use gemini-2.5-flash with the data.

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-pro',
        contents,
        config: {
          systemInstruction,
          temperature: 0.7,
        }
      });

      res.json({ result: response.text });
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ error: e.message || "Failed to generate report" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
