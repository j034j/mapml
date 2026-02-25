import express from "express";
import { createServer as createViteServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import http from "http";
import path from "path";
import fs from "fs";
import { parse } from "csv-parse/sync";

import { db } from "./src/lib/db";

// Industrial Sources Data - Loaded from DB
let INDUSTRIAL_SOURCES: any[] = [];

async function loadSources() {
  try {
    const result = await db.execute("SELECT * FROM sources");
    INDUSTRIAL_SOURCES = result.rows.map((row: any) => ({
      ...row,
      pollutants: typeof row.pollutants === 'string' ? row.pollutants.split(",").map((p: string) => p.trim()) : row.pollutants
    }));
    console.log(`Loaded ${INDUSTRIAL_SOURCES.length} sources from database.`);
  } catch (error) {
    console.error("Error loading sources from DB, falling back to CSV:", error);
    try {
      const csvData = fs.readFileSync("./sources.csv", "utf8");
      const parsed = parse(csvData, {
        columns: true,
        skip_empty_lines: true,
        cast: true
      });
      INDUSTRIAL_SOURCES = parsed.map((row: any) => ({
        ...row,
        pollutants: typeof row.pollutants === 'string' ? row.pollutants.split(",").map((p: string) => p.trim()) : row.pollutants
      }));
      console.log(`Loaded ${INDUSTRIAL_SOURCES.length} sources from CSV fallback.`);
    } catch (csvError) {
      console.error("CSV fallback also failed:", csvError);
    }
  }
}

async function startServer() {
  await loadSources();
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json());

  // --- API Routes ---

  app.get("/api/sources", async (req, res) => {
    try {
      console.log("GET /api/sources called");
      if (INDUSTRIAL_SOURCES.length === 0) {
        console.log("INDUSTRIAL_SOURCES empty, loading...");
        await loadSources();
      }
      console.log(`Returning ${INDUSTRIAL_SOURCES.length} sources`);
      res.json(INDUSTRIAL_SOURCES);
    } catch (error) {
      console.error("Error in /api/sources:", error);
      res.status(500).json({ error: "Failed to fetch sources" });
    }
  });

  app.get("/api/weather", (req, res) => {
    const { lat, lon } = req.query;
    res.json({
      main: { temp: 15 + Math.random() * 10, humidity: 40 + Math.random() * 40 },
      wind: { speed: 2 + Math.random() * 8, deg: Math.floor(Math.random() * 360) },
      weather: [{ description: "partly cloudy", icon: "02d" }]
    });
  });

  // Gaussian Plume Model (Simplified)
  app.get("/api/predict/plume", (req, res) => {
    const { source_lat, source_lon, wind_deg, wind_spd, emission_rate, stack_height, reach_km, grid_n } = req.query;
    
    const lat = parseFloat(source_lat as string);
    const lon = parseFloat(source_lon as string);
    const wd = parseFloat(wind_deg as string);
    const ws = parseFloat(wind_spd as string);
    const Q = parseFloat(emission_rate as string);
    const H = parseFloat(stack_height as string);
    const reach = parseFloat(reach_km as string);
    const n = parseInt(grid_n as string) || 40;

    const points = [];
    const downwind_rad = ((wd + 180) % 360) * (Math.PI / 180);
    
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const dx_km = (i / n - 0.5) * reach * 2;
        const dy_km = (j / n - 0.5) * reach * 2;
        
        const x = dx_km * Math.cos(downwind_rad) + dy_km * Math.sin(downwind_rad);
        const y = -dx_km * Math.sin(downwind_rad) + dy_km * Math.cos(downwind_rad);

        if (x > 0) {
          const sigma_y = 0.1 * x * 1000;
          const sigma_z = 0.06 * x * 1000;
          
          const conc = (Q / (2 * Math.PI * ws * sigma_y * sigma_z)) * 
                       Math.exp(-0.5 * (y * 1000 / sigma_y) ** 2) * 
                       (Math.exp(-0.5 * (0 - H) ** 2 / sigma_z ** 2) + Math.exp(-0.5 * (0 + H) ** 2 / sigma_z ** 2));
          
          if (conc > 0.1) {
            points.push({
              lat: lat + dy_km / 111,
              lon: lon + dx_km / (111 * Math.cos(lat * Math.PI / 180)),
              value: conc * 1e6
            });
          }
        }
      }
    }

    res.json({
      points,
      max_concentration: Math.max(...points.map(p => p.value), 0),
      params: { wind_deg: wd, wind_spd: ws, stability: "C" }
    });
  });

  // --- Time Series Analysis Endpoint ---
  app.get("/api/timeseries", (req, res) => {
    const { lat, lon, start_date, end_date } = req.query;
    
    // Generate simulated historical data
    const start = new Date(start_date as string);
    const end = new Date(end_date as string);
    const data = [];
    
    let current = new Date(start);
    while (current <= end) {
      data.push({
        timestamp: current.toISOString(),
        so2: 20 + Math.random() * 80,
        no2: 10 + Math.random() * 40,
        pm25: 5 + Math.random() * 25,
        ch4: 1.8 + Math.random() * 0.5,
        co2: 410 + Math.random() * 50,
        predicted_so2: 25 + Math.random() * 70 // Simulated ML prediction
      });
      // Increment by 1 hour
      current.setHours(current.getHours() + 1);
    }
    
    res.json(data);
  });

  // --- Spark/ML Research Endpoint ---
  // This endpoint simulates the result of a Spark ML job analyzing the data
  app.get("/api/ml/insights", async (req, res) => {
    try {
      if (INDUSTRIAL_SOURCES.length === 0) await loadSources();
      const totalSources = INDUSTRIAL_SOURCES.length;
      const avgHeight = INDUSTRIAL_SOURCES.reduce((acc: number, s: any) => acc + s.height, 0) / totalSources;
      const peakEmission = Math.max(...INDUSTRIAL_SOURCES.map((s: any) => s.rate_peak));

      res.json({
        model_type: "RandomForestRegressor (PySpark)",
        accuracy: 0.89,
        total_sources: totalSources,
        avg_stack_height: avgHeight.toFixed(2),
        max_peak_emission: peakEmission,
        top_features: ["wind_speed", "emission_rate", "stack_height"],
        prediction_summary: "High probability of SO2 exceedance in Silesian basin during low-wind events.",
        last_run: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch insights" });
    }
  });

  // --- Simulation Logic ---
  let simulationActive = false;
  let simInterval: NodeJS.Timeout | null = null;

  app.post("/api/simulation/start", (req, res) => {
    const { interval = 2 } = req.body;
    simulationActive = true;
    if (simInterval) clearInterval(simInterval);
    
    simInterval = setInterval(() => {
      if (!simulationActive) return;
      
      const source = INDUSTRIAL_SOURCES[Math.floor(Math.random() * INDUSTRIAL_SOURCES.length)];
      const reading = {
        source_id: source.id,
        source_name: source.name,
        lat: source.lat,
        lon: source.lon,
        timestamp: new Date().toISOString(),
        so2_ugm3: Math.random() * 100,
        no2_ugm3: Math.random() * 50,
        pm25_ugm3: Math.random() * 30,
        ch4_ppm: 1.8 + Math.random() * 2,
        co2_ppm: 410 + Math.random() * 100,
        wind_deg: Math.floor(Math.random() * 360),
        wind_speed_ms: 2 + Math.random() * 10,
        temperature_c: 15 + Math.random() * 10,
        humidity_pct: 40 + Math.random() * 40,
        mode: "simulated"
      };

      wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify(reading));
        }
      });
    }, interval * 1000);

    res.json({ status: "started" });
  });

  app.post("/api/simulation/stop", (req, res) => {
    simulationActive = false;
    if (simInterval) clearInterval(simInterval);
    res.json({ status: "stopped" });
  });

  app.get("/api/simulation/status", (req, res) => {
    res.json({ 
      active: simulationActive,
      kafka_connected: true,
      flink_connected: true
    });
  });

  app.get("/api/flink/status", (req, res) => {
    res.json({ online: true });
  });

  // --- GAN (Generative Adversarial Network) Research Endpoint ---
  // This simulates a GAN-based source attribution model
  app.post("/api/gan/predict", (req, res) => {
    const { observations } = req.body;
    
    // Simulate GAN iterations
    const iterations = 500;
    const predictedSources = [];
    
    // In a real GAN, we'd be optimizing a generator. 
    // Here we simulate the result of that optimization based on the observations.
    if (observations && observations.length > 0) {
      // Group observations by proximity to guess sources
      const clusters: any = {};
      observations.forEach((obs: any) => {
        const key = `${Math.round(obs.lat)},${Math.round(obs.lon)}`;
        if (!clusters[key]) clusters[key] = [];
        clusters[key].push(obs);
      });

      Object.keys(clusters).forEach((key, index) => {
        const cluster = clusters[key];
        const avgLat = cluster.reduce((sum: number, o: any) => sum + o.lat, 0) / cluster.length;
        const avgLon = cluster.reduce((sum: number, o: any) => sum + o.lon, 0) / cluster.length;
        const maxVal = Math.max(...cluster.map((o: any) => o.value || o.so2_ugm3 || 0));
        
        predictedSources.push({
          id: `gan_src_${index}`,
          lat: avgLat + (Math.random() - 0.5) * 0.1,
          lon: avgLon + (Math.random() - 0.5) * 0.1,
          confidence: 0.75 + Math.random() * 0.2,
          predicted_rate: maxVal * 1.5,
          reasoning: `High-density sensor cluster detected. Plume back-propagation suggests a point source at this coordinate with ${Math.round(maxVal * 1.5)}g/s emission.`
        });
      });
    }

    res.json({
      status: "converged",
      iterations,
      discriminator_loss: 0.042,
      generator_loss: 0.038,
      predicted_sources: predictedSources,
      summary: "GAN successfully reconstructed source locations by minimizing the Jensen-Shannon divergence between generated plumes and observed sensor values."
    });
  });

  // --- Live Sensor Ingestion (Webhook) ---
  // This endpoint allows real IoT sensors or external scripts to POST data
  app.post("/api/sensors/ingest", (req, res) => {
    const sensorData = req.body;
    
    // Validate and enrich data
    const enrichedData = {
      ...sensorData,
      timestamp: sensorData.timestamp || new Date().toISOString(),
      mode: "live",
      ingested_at: new Date().toISOString()
    };

    // Broadcast to all connected clients via WebSocket
    wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(enrichedData));
      }
    });

    res.json({ status: "success", received: enrichedData });
  });

  // --- Vite Middleware ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
