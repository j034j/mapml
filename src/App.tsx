/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  MapContainer, 
  TileLayer, 
  Marker, 
  Popup, 
  useMap, 
  CircleMarker, 
  Tooltip
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { 
  Factory, 
  Wind, 
  Activity, 
  Search, 
  Play, 
  Square, 
  MessageSquare, 
  Map as MapIcon, 
  Navigation,
  Trash2,
  ChevronRight,
  Send,
  MapPin,
  Clock,
  Calendar,
  FlaskConical,
  Terminal,
  Cpu,
  BrainCircuit,
  Zap,
  ShieldAlert
} from 'lucide-react';
import { 
  ResponsiveContainer,
  AreaChart,
  Area,
  Tooltip as RechartsTooltip,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { GoogleGenAI, type FunctionDeclaration, Type } from "@google/genai";
import Papa from 'papaparse';

// --- Utils ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const degToCompass = (deg: number) => {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(deg / (360 / dirs.length)) % dirs.length];
};

// --- Types ---
interface IndustrialSource {
  id: number;
  name: string;
  lat: number;
  lon: number;
  country: string;
  type: string;
  pollutants: string[];
  rate_peak: number;
  rate_normal: number;
  height: number;
}

interface SensorReading {
  source_id: number;
  source_name: string;
  lat: number;
  lon: number;
  timestamp: string;
  so2_ugm3: number;
  no2_ugm3: number;
  pm25_ugm3: number;
  ch4_ppm: number;
  co2_ppm: number;
  wind_deg: number;
  wind_speed_ms: number;
  temperature_c: number;
  humidity_pct: number;
  mode: string;
}

// --- Components ---

const SidebarTab = ({ active, icon: Icon, label, onClick }: { active: boolean, icon: any, label: string, onClick: () => void }) => (
  <button 
    onClick={onClick}
    className={cn(
      "flex flex-col items-center justify-center py-3 px-1 transition-all border-b-2",
      active ? "text-indigo-400 border-indigo-400" : "text-slate-500 border-transparent hover:text-slate-300"
    )}
  >
    <Icon size={18} className="mb-1" />
    <span className="text-[10px] font-medium uppercase tracking-wider">{label}</span>
  </button>
);

const SectionLabel = ({ children, badge }: { children: React.ReactNode, badge?: string | number }) => (
  <div className="flex items-center gap-2 mb-3 mt-4">
    <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">{children}</span>
    {badge !== undefined && (
      <span className="px-1.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[9px] text-slate-400 font-mono">
        {badge}
      </span>
    )}
  </div>
);

const StatusBadge = ({ label, status }: { label: string, status: 'online' | 'offline' | 'loading' }) => (
  <div className={cn(
    "flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold transition-all",
    status === 'online' ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" : 
    status === 'offline' ? "bg-rose-500/10 border-rose-500/30 text-rose-400" : 
    "bg-slate-800 border-slate-700 text-slate-500"
  )}>
    <div className={cn(
      "w-1.5 h-1.5 rounded-full",
      status === 'online' ? "bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.5)]" : 
      status === 'offline' ? "bg-rose-400 shadow-[0_0_5px_rgba(251,113,133,0.5)]" : 
      "bg-slate-600"
    )} />
    {label}
  </div>
);

// --- Map Helpers ---

const MapController = ({ center, zoom }: { center: [number, number], zoom: number }) => {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, zoom, {
      duration: 1.5,
      easeLinearity: 0.25
    });
  }, [center, zoom, map]);
  return null;
};

function MapClickHandler({ onClick }: { onClick: (e: any) => void }) {
  const map = useMap();
  useEffect(() => {
    map.on('click', onClick);
    return () => { map.off('click', onClick); };
  }, [map, onClick]);
  return null;
}

// --- Main App ---

export default function App() {
  const [activeTab, setActiveTab] = useState<'analyze' | 'simulate' | 'predict' | 'sources' | 'timeseries' | 'mllab' | 'gan'>('analyze');
  const [sources, setSources] = useState<IndustrialSource[]>([]);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [simulationActive, setSimulationActive] = useState(false);
  const [mapCenter, setMapCenter] = useState<[number, number]>([51.1657, 10.4515]);
  const [mapZoom, setMapZoom] = useState(6);
  const [plumeData, setPlumeData] = useState<any>(null);
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'assistant', content: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [mapMode, setMapMode] = useState<'none' | 'source' | 'sample'>('none');
  const [customMarkers, setCustomMarkers] = useState<{ type: 'source' | 'sample', lat: number, lon: number }[]>([]);
  const [mlInsights, setMlInsights] = useState<any>(null);
  const [mlCode, setMlCode] = useState<string>(`import pandas as pd
import numpy as np

# Data is pre-loaded as 'sources_df' and 'readings_df'
print(f"Analyzing {len(sources_df)} industrial assets...")

# Example: Top 5 countries by asset count
top_countries = sources_df['country'].value_counts().head(5)
print("\\nTop Industrial Hubs:")
print(top_countries)

# Example: Average stack height
avg_height = sources_df['height'].mean()
print(f"\\nAverage Stack Height: {avg_height:.1f}m")
`);
  const [mlOutput, setMlOutput] = useState<string>('');
  const [isExecutingML, setIsExecutingML] = useState(false);
  const pyodideRef = useRef<any>(null);
  const [timeSeriesData, setTimeSeriesData] = useState<any[]>([]);
  const [isFetchingTS, setIsFetchingTS] = useState(false);
  const [tsRange, setTsRange] = useState({ start: '2024-01-01', end: '2024-01-02' });
  const [isRunningSpark, setIsRunningSpark] = useState(false);
  const [sparkLogs, setSparkLogs] = useState<string[]>([]);
  const [dataSource, setDataSource] = useState<'simulated' | 'live'>('simulated');
  const [externalData, setExternalData] = useState<{ type: 'openaq' | 'upload', lat: number, lon: number, label: string, value: number, unit: string }[]>([]);
  const [isFetchingOpenAQ, setIsFetchingOpenAQ] = useState(false);
  const [ganData, setGanData] = useState<any>(null);
  const [isRunningGAN, setIsRunningGAN] = useState(false);
  const [ganProgress, setGanProgress] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<IndustrialSource[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    fetch('/api/ml/insights').then(res => res.json()).then(setMlInsights);
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // --- Data Fetching ---

  useEffect(() => {
    fetch('/api/sources')
      .then(res => {
        if (!res.ok) throw new Error('Failed to fetch sources');
        return res.json();
      })
      .then(setSources)
      .catch(err => {
        console.error(err);
        setChatMessages(prev => [...prev, { role: 'assistant', content: "⚠️ Error: Could not load industrial assets from the database. Please check if the database is initialized." }]);
      });
    
    // WebSocket for live readings
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/sensors`);
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      setReadings(prev => [data, ...prev].slice(0, 50));
    };
    wsRef.current = ws;

    return () => ws.close();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isThinking]);

  // --- Handlers ---

  const handleStartSim = async () => {
    await fetch('/api/simulation/start', { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interval: 2 })
    });
    setSimulationActive(true);
  };

  const handleStopSim = async () => {
    await fetch('/api/simulation/stop', { method: 'POST' });
    setSimulationActive(false);
  };

  const handleRunPlume = async () => {
    const source = customMarkers.find(m => m.type === 'source') || sources[0];
    if (!source) return;

    const params = new URLSearchParams({
      source_lat: source.lat.toString(),
      source_lon: source.lon.toString(),
      wind_deg: "220",
      wind_spd: "5",
      emission_rate: "120",
      stack_height: "50",
      reach_km: "20",
      grid_n: "40"
    });

    const res = await fetch(`/api/predict/plume?${params.toString()}`);
    const data = await res.json();
    setPlumeData(data);
  };

  const handleSendChat = async () => {
    if (!chatInput.trim()) return;
    const userMsg = chatInput;
    setChatInput('');
    setChatMessages(prev => [...prev, { role: 'user', content: userMsg }]);
    setIsThinking(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      
      const tools: { functionDeclarations: FunctionDeclaration[] }[] = [{
        functionDeclarations: [
          {
            name: "focus_on_source",
            description: "Centers the map on a specific industrial source by its ID.",
            parameters: {
              type: Type.OBJECT,
              properties: {
                sourceId: { type: Type.NUMBER, description: "The unique ID of the source." },
                name: { type: Type.STRING, description: "The name of the source for confirmation." }
              },
              required: ["sourceId"]
            }
          },
          {
            name: "run_plume_analysis",
            description: "Runs a Gaussian plume dispersion model for a source.",
            parameters: {
              type: Type.OBJECT,
              properties: {
                sourceId: { type: Type.NUMBER, description: "The ID of the source to analyze." },
                windDeg: { type: Type.NUMBER, description: "Optional wind direction in degrees." },
                windSpd: { type: Type.NUMBER, description: "Optional wind speed in m/s." }
              },
              required: ["sourceId"]
            }
          },
          {
            name: "search_industrial_assets",
            description: "Searches the database for industrial assets by name, type, or country.",
            parameters: {
              type: Type.OBJECT,
              properties: {
                query: { type: Type.STRING, description: "Search term (e.g. 'Germany', 'Steel', 'Nickel')." }
              },
              required: ["query"]
            }
          },
          {
            name: "get_ingestion_info",
            description: "Provides the webhook URL and payload format for connecting real sensors to the platform.",
            parameters: {
              type: Type.OBJECT,
              properties: {}
            }
          },
          {
            name: "fetch_real_world_data",
            description: "Triggers a fetch of real-world air quality data from OpenAQ for the current map area.",
            parameters: {
              type: Type.OBJECT,
              properties: {}
            }
          },
          {
            name: "what_if_analysis",
            description: "Simulates a hypothetical scenario by modifying source parameters (height, emission rate) and running a plume model.",
            parameters: {
              type: Type.OBJECT,
              properties: {
                sourceId: { type: Type.NUMBER, description: "The ID of the source to modify." },
                modifiedHeight: { type: Type.NUMBER, description: "The new hypothetical stack height in meters." },
                modifiedRate: { type: Type.NUMBER, description: "The new hypothetical emission rate in g/s." },
                scenarioDescription: { type: Type.STRING, description: "A brief description of the scenario for the user." }
              },
              required: ["sourceId", "scenarioDescription"]
            }
          }
        ]
      }];

      const response = await ai.models.generateContent({
        model: "gemini-1.5-flash",
        contents: [
          { role: 'user', parts: [{ text: `You are MapML AI, an atmospheric intelligence agent. You have access to a database of 200+ industrial sources. 
          Current Map Center: ${mapCenter[0]}, ${mapCenter[1]}. 
          Available Sources (Sample): ${sources.slice(0, 10).map(s => `${s.name} (ID: ${s.id})`).join(', ')}.
          
          User query: ${userMsg}` }] }
        ],
        config: { tools }
      });

      const calls = response.functionCalls;
      if (calls) {
        for (const call of calls) {
          if (call.name === "focus_on_source") {
            const sId = (call.args as any).sourceId;
            const source = sources.find(s => s.id === sId);
            if (source) {
              setMapCenter([source.lat, source.lon]);
              setChatMessages(prev => [...prev, { role: 'assistant', content: `Focusing map on ${source.name} in ${source.country}.` }]);
            }
          }
          if (call.name === "search_industrial_assets") {
            const q = (call.args as any).query.toLowerCase();
            const results = sources.filter(s => 
              s.name.toLowerCase().includes(q) || 
              s.country.toLowerCase().includes(q) || 
              s.type.toLowerCase().includes(q)
            ).slice(0, 5);
            
            if (results.length > 0) {
              const text = `I found ${results.length} matching assets: \n` + results.map(r => `- ${r.name} (${r.type}) in ${r.country} [ID: ${r.id}]`).join('\n');
              setChatMessages(prev => [...prev, { role: 'assistant', content: text }]);
            } else {
              setChatMessages(prev => [...prev, { role: 'assistant', content: `I couldn't find any assets matching "${q}".` }]);
            }
          }
          if (call.name === "get_ingestion_info") {
            const url = `${window.location.origin}/api/sensors/ingest`;
            const payload = JSON.stringify({
              source_id: 1,
              source_name: "My Sensor",
              lat: 51.5,
              lon: 10.5,
              so2_ugm3: 45.2,
              co2_ppm: 415,
              ch4_ppm: 1.9
            }, null, 2);
            setChatMessages(prev => [...prev, { role: 'assistant', content: `To connect a real sensor, send a POST request to:\n\`${url}\`\n\n**Payload Format:**\n\`\`\`json\n${payload}\n\`\`\`` }]);
          }
          if (call.name === "fetch_real_world_data") {
            handleFetchOpenAQ();
          }
          if (call.name === "run_plume_analysis") {
            const sId = (call.args as any).sourceId;
            const source = sources.find(s => s.id === sId);
            if (source) {
              setMapCenter([source.lat, source.lon]);
              // Trigger plume logic
              const params = new URLSearchParams({
                source_lat: source.lat.toString(),
                source_lon: source.lon.toString(),
                wind_deg: (call.args as any).windDeg?.toString() || "220",
                wind_spd: (call.args as any).windSpd?.toString() || "5",
                emission_rate: source.rate_normal.toString(),
                stack_height: source.height.toString(),
                reach_km: "20",
                grid_n: "40"
              });
              const res = await fetch(`/api/predict/plume?${params.toString()}`);
              const data = await res.json();
              setPlumeData(data);
              setActiveTab('predict');
              setChatMessages(prev => [...prev, { role: 'assistant', content: `Running plume dispersion model for ${source.name}. Switching to Predict tab.` }]);
            }
          }
          if (call.name === "what_if_analysis") {
            const sId = (call.args as any).sourceId;
            const source = sources.find(s => s.id === sId);
            if (source) {
              setMapCenter([source.lat, source.lon]);
              const h = (call.args as any).modifiedHeight || source.height;
              const r = (call.args as any).modifiedRate || source.rate_normal;
              
              const params = new URLSearchParams({
                source_lat: source.lat.toString(),
                source_lon: source.lon.toString(),
                wind_deg: "220",
                wind_spd: "5",
                emission_rate: r.toString(),
                stack_height: h.toString(),
                reach_km: "20",
                grid_n: "40"
              });
              
              const res = await fetch(`/api/predict/plume?${params.toString()}`);
              const data = await res.json();
              setPlumeData(data);
              setActiveTab('predict');
              setChatMessages(prev => [...prev, { role: 'assistant', content: `**Scenario:** ${(call.args as any).scenarioDescription}\n\nI've simulated the impact with a modified stack height of ${h}m and emission rate of ${r}g/s. You can see the resulting plume on the map.` }]);
            }
          }
        }
      } else {
        setChatMessages(prev => [...prev, { role: 'assistant', content: response.text || "I'm here to help with your industrial data analysis." }]);
      }

    } catch (error) {
      console.error(error);
      setChatMessages(prev => [...prev, { role: 'assistant', content: "Error connecting to AI service." }]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleMapClick = (e: any) => {
    if (mapMode === 'none') return;
    const { lat, lng } = e.latlng;
    setCustomMarkers(prev => [...prev, { type: mapMode, lat, lon: lng }]);
  };

  const handleFetchTimeSeries = async () => {
    setIsFetchingTS(true);
    try {
      const params = new URLSearchParams({
        lat: mapCenter[0].toString(),
        lon: mapCenter[1].toString(),
        start_date: tsRange.start,
        end_date: tsRange.end
      });
      const res = await fetch(`/api/timeseries?${params.toString()}`);
      const data = await res.json();
      setTimeSeriesData(data);
    } catch (error) {
      console.error(error);
    } finally {
      setIsFetchingTS(false);
    }
  };

  const handleRunSparkJob = async (algo: string) => {
    setIsRunningSpark(true);
    setSparkLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] Initializing PySpark session...`]);
    
    // Simulate Spark Job Delay
    setTimeout(() => {
      setSparkLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] Loading sources.csv into DataFrame...`]);
      setTimeout(() => {
        setSparkLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] Training ${algo} model on ${sources.length} samples...`]);
        setTimeout(() => {
          setSparkLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] Job Completed. RMSE: ${(Math.random() * 5).toFixed(4)}`]);
          setIsRunningSpark(false);
          fetch('/api/ml/insights').then(res => res.json()).then(setMlInsights);
        }, 2000);
      }, 1500);
    }, 1000);
  };

  const handleFetchOpenAQ = async () => {
    setIsFetchingOpenAQ(true);
    try {
      // Fetch latest measurements from OpenAQ within 100km of map center
      const res = await fetch(`https://api.openaq.org/v2/latest?coordinates=${mapCenter[0]},${mapCenter[1]}&radius=100000&limit=50`);
      const data = await res.json();
      
      const formatted = data.results.map((r: any) => ({
        type: 'openaq',
        lat: r.coordinates.latitude,
        lon: r.coordinates.longitude,
        label: r.location,
        value: r.measurements[0]?.value || 0,
        unit: r.measurements[0]?.unit || 'ug/m3'
      }));
      
      setExternalData(prev => [...prev.filter(d => d.type !== 'openaq'), ...formatted]);
      setChatMessages(prev => [...prev, { role: 'assistant', content: `Successfully fetched ${formatted.length} real-world sensors from OpenAQ within 100km.` }]);
    } catch (error) {
      console.error(error);
      setChatMessages(prev => [...prev, { role: 'assistant', content: "Failed to fetch data from OpenAQ. Please check your connection." }]);
    } finally {
      setIsFetchingOpenAQ(false);
    }
  };

  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      dynamicTyping: true,
      complete: (results) => {
        const validData = results.data
          .filter((row: any) => row.lat && row.lon)
          .map((row: any) => ({
            type: 'upload',
            lat: row.lat,
            lon: row.lon,
            label: row.name || 'Uploaded Point',
            value: row.value || 0,
            unit: row.unit || 'ug/m3'
          }));
        
        setExternalData(prev => [...prev, ...validData as any]);
        setChatMessages(prev => [...prev, { role: 'assistant', content: `Successfully imported ${validData.length} points from ${file.name}.` }]);
      }
    });
  };

  const handleRunGAN = async () => {
    setIsRunningGAN(true);
    setGanProgress(0);
    
    // Simulate training progress
    const interval = setInterval(() => {
      setGanProgress(prev => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 5;
      });
    }, 100);

    try {
      const observations = [
        ...readings.map(r => ({ lat: r.lat, lon: r.lon, value: r.so2_ugm3 })),
        ...externalData.map(d => ({ lat: d.lat, lon: d.lon, value: d.value }))
      ];

      const res = await fetch('/api/gan/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ observations })
      });
      const data = await res.json();
      
      setTimeout(() => {
        setGanData(data);
        setIsRunningGAN(false);
        setChatMessages(prev => [...prev, { role: 'assistant', content: `GAN Reconstruction Complete. Identified ${data.predicted_sources.length} potential sources with high confidence.` }]);
      }, 2000);
    } catch (error) {
      console.error(error);
      setIsRunningGAN(false);
    }
  };

  const handleRunML = async () => {
    setIsExecutingML(true);
    setMlOutput('Initializing Python environment...\n');
    
    try {
      // 1. Initialize Pyodide if not already done
      if (!pyodideRef.current) {
        // @ts-ignore
        pyodideRef.current = await loadPyodide();
        await pyodideRef.current.loadPackage(['pandas', 'numpy']);
      }

      const pyodide = pyodideRef.current;
      
      // 2. Prepare data
      const sourcesJson = JSON.stringify(sources);
      const readingsJson = JSON.stringify(readings);
      
      // 3. Setup environment and run code
      pyodide.runPython(`
import json
import pandas as pd
import io
import sys

# Redirect stdout to capture prints
sys.stdout = io.StringIO()

# Load data into dataframes
sources_data = json.loads('${sourcesJson}')
readings_data = json.loads('${readingsJson}')

sources_df = pd.DataFrame(sources_data)
readings_df = pd.DataFrame(readings_data)
`);

      await pyodide.runPythonAsync(mlCode);
      
      const stdout = pyodide.runPython("sys.stdout.getvalue()");
      setMlOutput(stdout || 'Execution complete (no output).');
      
    } catch (error: any) {
      setMlOutput(prev => prev + `\nError: ${error.message}`);
    } finally {
      setIsExecutingML(false);
    }
  };

  const handleLocationSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    try {
      // 1. Search our local assets
      const localMatches = sources.filter(s => 
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.country.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.type.toLowerCase().includes(searchQuery.toLowerCase())
      );

      // 2. Try geocoding via Nominatim for general locations
      const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=1`);
      const geoData = await geoRes.json();

      if (geoData.length > 0) {
        const { lat, lon } = geoData[0];
        const newCenter: [number, number] = [parseFloat(lat), parseFloat(lon)];
        setMapCenter(newCenter);
        setMapZoom(10); // Zoom in on the city
        
        // Find assets within 200km of this new center
        const nearby = sources.filter(s => {
          const dist = Math.sqrt(Math.pow(s.lat - newCenter[0], 2) + Math.pow(s.lon - newCenter[1], 2)) * 111;
          return dist < 200;
        });
        setSearchResults(nearby.slice(0, 5));
      } else {
        setSearchResults(localMatches.slice(0, 5));
        if (localMatches.length > 0) {
          setMapCenter([localMatches[0].lat, localMatches[0].lon]);
          setMapZoom(12); // Zoom in on the specific asset
        }
      }
    } catch (error) {
      console.error("Search error:", error);
    } finally {
      setIsSearching(false);
    }
  };

  const selectSearchResult = (s: IndustrialSource) => {
    setMapCenter([s.lat, s.lon]);
    setMapZoom(13);
    setSearchResults([]);
    setSearchQuery(s.name);
  };

  // --- Render Helpers ---

  const chartData = useMemo(() => {
    return readings.slice(0, 20).reverse().map(r => ({
      time: new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      so2: r.so2_ugm3,
      no2: r.no2_ugm3,
      pm25: r.pm25_ugm3,
      ch4: r.ch4_ppm,
      co2: r.co2_ppm
    }));
  }, [readings]);

  return (
    <div className="flex h-screen bg-slate-950 text-slate-200 font-sans overflow-hidden">
      
      {/* --- Sidebar --- */}
      <aside className="w-[380px] flex flex-col border-r border-slate-800 bg-slate-900/50 backdrop-blur-xl z-[1000]">
        
        {/* Header */}
        <header className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Wind className="text-white" size={18} />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">MapML</h1>
              <p className="text-[9px] text-slate-500 font-medium uppercase tracking-widest">{sources.length} Assets Loaded</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => fetch('/api/sources').then(res => res.json()).then(setSources)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 transition-colors"
              title="Refresh Data"
            >
              <Activity size={14} />
            </button>
            <StatusBadge label="Kafka" status="online" />
            <StatusBadge label="Flink" status="online" />
          </div>
        </header>

        {/* Tabs */}
        <nav className="grid grid-cols-7 border-b border-slate-800">
          <SidebarTab active={activeTab === 'analyze'} icon={Activity} label="Analyze" onClick={() => setActiveTab('analyze')} />
          <SidebarTab active={activeTab === 'sources'} icon={Factory} label="Sources" onClick={() => setActiveTab('sources')} />
          <SidebarTab active={activeTab === 'simulate'} icon={Play} label="Simulate" onClick={() => setActiveTab('simulate')} />
          <SidebarTab active={activeTab === 'predict'} icon={Navigation} label="Predict" onClick={() => setActiveTab('predict')} />
          <SidebarTab active={activeTab === 'timeseries'} icon={Clock} label="History" onClick={() => setActiveTab('timeseries')} />
          <SidebarTab active={activeTab === 'mllab'} icon={FlaskConical} label="ML Lab" onClick={() => setActiveTab('mllab')} />
          <SidebarTab active={activeTab === 'gan'} icon={BrainCircuit} label="GAN" onClick={() => setActiveTab('gan')} />
        </nav>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
          
          <AnimatePresence mode="wait">
            {activeTab === 'analyze' && (
              <motion.div 
                key="analyze"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-6"
              >
                <div>
                  <SectionLabel>Data Hub</SectionLabel>
                  <div className="space-y-3">
                    <button 
                      onClick={handleFetchOpenAQ}
                      disabled={isFetchingOpenAQ}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-indigo-600/10 border border-indigo-500/20 hover:bg-indigo-600/20 transition-all group"
                    >
                      <div className="flex items-center gap-3">
                        <Activity className="text-indigo-400" size={16} />
                        <div className="text-left">
                          <div className="text-xs font-bold">Fetch OpenAQ</div>
                          <div className="text-[10px] text-slate-500">Real-world global sensors</div>
                        </div>
                      </div>
                      {isFetchingOpenAQ ? <Wind size={14} className="animate-spin text-indigo-400" /> : <ChevronRight size={14} className="text-slate-600 group-hover:text-indigo-400" />}
                    </button>

                    <label className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-800/50 border border-slate-700 hover:border-slate-500 transition-all group cursor-pointer">
                      <div className="flex items-center gap-3">
                        <Send className="text-slate-400" size={16} />
                        <div className="text-left">
                          <div className="text-xs font-bold">Upload CSV</div>
                          <div className="text-[10px] text-slate-500">Import custom datasets</div>
                        </div>
                      </div>
                      <input type="file" accept=".csv" onChange={handleCSVUpload} className="hidden" />
                      <ChevronRight size={14} className="text-slate-600 group-hover:text-slate-400" />
                    </label>
                  </div>
                </div>

                {externalData.length > 0 && (
                  <div>
                    <SectionLabel badge={externalData.length}>External Points</SectionLabel>
                    <div className="space-y-2 max-h-[150px] overflow-y-auto custom-scrollbar pr-1">
                      {externalData.slice(0, 10).map((d, i) => (
                        <div key={i} className="flex items-center justify-between p-2 rounded-md bg-slate-800/30 border border-slate-800">
                          <div className="flex items-center gap-2 overflow-hidden">
                            <div className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", d.type === 'openaq' ? "bg-emerald-400" : "bg-indigo-400")} />
                            <span className="text-[10px] text-slate-300 truncate">{d.label}</span>
                          </div>
                          <span className="text-[10px] font-mono text-indigo-400 whitespace-nowrap">{d.value.toFixed(1)} {d.unit}</span>
                        </div>
                      ))}
                      {externalData.length > 10 && <div className="text-[9px] text-center text-slate-600">...and {externalData.length - 10} more</div>}
                      <button onClick={() => setExternalData([])} className="w-full py-1 text-[9px] text-slate-500 hover:text-slate-300 uppercase tracking-widest">Clear External Data</button>
                    </div>
                  </div>
                )}

                <div>
                  <SectionLabel>Map Interaction</SectionLabel>
                  <div className="grid grid-cols-3 gap-2">
                    <button 
                      onClick={() => setMapMode('none')}
                      className={cn("py-2 px-3 rounded-md border text-xs font-medium transition-all", mapMode === 'none' ? "bg-indigo-600 border-indigo-500 text-white" : "bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700")}
                    >
                      Pan
                    </button>
                    <button 
                      onClick={() => setMapMode('source')}
                      className={cn("py-2 px-3 rounded-md border text-xs font-medium transition-all", mapMode === 'source' ? "bg-indigo-600 border-indigo-500 text-white" : "bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700")}
                    >
                      + Source
                    </button>
                    <button 
                      onClick={() => setMapMode('sample')}
                      className={cn("py-2 px-3 rounded-md border text-xs font-medium transition-all", mapMode === 'sample' ? "bg-indigo-600 border-indigo-500 text-white" : "bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700")}
                    >
                      + Sample
                    </button>
                  </div>
                </div>

                {customMarkers.length > 0 && (
                  <div>
                    <SectionLabel badge={customMarkers.length}>Active Markers</SectionLabel>
                    <div className="space-y-2">
                      {customMarkers.map((m, i) => (
                        <div key={i} className="flex items-center justify-between p-2 rounded-md bg-slate-800/50 border border-slate-700">
                          <div className="flex items-center gap-2">
                            <div className={cn("w-2 h-2 rounded-full", m.type === 'source' ? "bg-orange-500" : "bg-indigo-400")} />
                            <span className="text-[11px] font-mono text-slate-300">{m.lat.toFixed(4)}, {m.lon.toFixed(4)}</span>
                          </div>
                          <button onClick={() => setCustomMarkers(prev => prev.filter((_, idx) => idx !== i))} className="text-slate-500 hover:text-rose-400">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                      <button onClick={() => setCustomMarkers([])} className="w-full py-1 text-[10px] text-slate-500 hover:text-slate-300 uppercase tracking-wider">Clear All</button>
                    </div>
                  </div>
                )}

                {mlInsights && (
                  <div className="p-4 rounded-2xl bg-indigo-600/10 border border-indigo-500/20">
                    <div className="flex items-center gap-2 mb-2">
                      <Activity className="text-indigo-400" size={16} />
                      <span className="text-xs font-bold uppercase tracking-wider">Research Insights (Spark ML)</span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500">Model:</span>
                        <span className="text-slate-300 font-mono">{mlInsights.model_type}</span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500">Accuracy:</span>
                        <span className="text-emerald-400 font-bold">{(mlInsights.accuracy * 100).toFixed(1)}%</span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed italic">
                        "{mlInsights.prediction_summary}"
                      </p>
                      <div className="pt-2 flex flex-wrap gap-1">
                        {mlInsights.top_features.map((f: string) => (
                          <span key={f} className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-500 text-[9px] font-mono">{f}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <SectionLabel>AI Intelligence</SectionLabel>
                  <div className="bg-slate-950/50 border border-slate-800 rounded-xl overflow-hidden flex flex-col h-[300px]">
                    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[12px]">
                      {chatMessages.length === 0 && (
                        <div className="h-full flex flex-col items-center justify-center text-slate-600 text-center px-4">
                          <MessageSquare size={24} className="mb-2 opacity-20" />
                          <p>Ask about pollution trends or source attribution.</p>
                        </div>
                      )}
                      {chatMessages.map((m, i) => (
                        <div key={i} className={cn("flex gap-2", m.role === 'user' ? "flex-row-reverse" : "")}>
                          <div className={cn("w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0", m.role === 'user' ? "bg-indigo-600" : "bg-slate-800")}>
                            {m.role === 'user' ? <Activity size={12} /> : <Wind size={12} />}
                          </div>
                          <div className={cn("p-2 rounded-lg max-w-[85%]", m.role === 'user' ? "bg-indigo-600/20 text-indigo-100" : "bg-slate-800 text-slate-300")}>
                            {m.content}
                          </div>
                        </div>
                      ))}
                      {isThinking && (
                        <div className="flex gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-800 flex items-center justify-center">
                            <Wind size={12} className="animate-spin" />
                          </div>
                          <div className="p-2 rounded-lg bg-slate-800 text-slate-500 italic">Thinking...</div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>
                    <div className="p-2 border-t border-slate-800 flex gap-2">
                      <input 
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSendChat()}
                        placeholder="Type a message..."
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-md px-3 py-1.5 text-xs outline-none focus:border-indigo-500 transition-all"
                      />
                      <button onClick={handleSendChat} className="p-1.5 bg-indigo-600 rounded-md text-white hover:bg-indigo-500 transition-all">
                        <Send size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'sources' && (
              <motion.div 
                key="sources"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-4"
              >
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
                  <input placeholder="Filter sources..." className="w-full bg-slate-800 border border-slate-700 rounded-md pl-9 pr-3 py-2 text-xs outline-none focus:border-indigo-500" />
                </div>
                <div className="space-y-2">
                  {sources.map(s => (
                    <button 
                      key={s.id} 
                      onClick={() => setMapCenter([s.lat, s.lon])}
                      className="w-full text-left p-3 rounded-xl bg-slate-800/40 border border-slate-700/50 hover:bg-slate-800 hover:border-slate-600 transition-all group"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-bold uppercase text-indigo-400 tracking-wider">{s.type.replace('_', ' ')}</span>
                        <ChevronRight size={14} className="text-slate-600 group-hover:text-slate-400 transition-all" />
                      </div>
                      <h3 className="text-sm font-semibold text-slate-200 mb-1">{s.name}</h3>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500">
                        <div className="flex items-center gap-1"><MapIcon size={12} /> {s.country}</div>
                        <div className="flex items-center gap-1"><Activity size={12} /> {s.pollutants ? (Array.isArray(s.pollutants) ? s.pollutants.join(', ') : s.pollutants) : 'N/A'}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {activeTab === 'simulate' && (
              <motion.div 
                key="simulate"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-6"
              >
                <div className="p-4 rounded-2xl bg-indigo-600/10 border border-indigo-500/20">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <Play className={cn("text-indigo-400", simulationActive && "animate-pulse")} size={18} />
                      <span className="text-sm font-semibold">Data Ingestion</span>
                    </div>
                    <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800">
                      <button 
                        onClick={() => setDataSource('simulated')}
                        className={cn("px-2 py-1 text-[9px] font-bold rounded-md transition-all", dataSource === 'simulated' ? "bg-indigo-600 text-white" : "text-slate-500 hover:text-slate-300")}
                      >
                        SIM
                      </button>
                      <button 
                        onClick={() => setDataSource('live')}
                        className={cn("px-2 py-1 text-[9px] font-bold rounded-md transition-all", dataSource === 'live' ? "bg-emerald-600 text-white" : "text-slate-500 hover:text-slate-300")}
                      >
                        LIVE
                      </button>
                    </div>
                  </div>

                  {dataSource === 'simulated' ? (
                    <div className="space-y-3">
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Internal generator mimicking a Kafka-Flink pipeline for testing algorithms.
                      </p>
                      <button 
                        onClick={simulationActive ? handleStopSim : handleStartSim}
                        className={cn(
                          "w-full py-2 rounded-lg text-xs font-bold transition-all",
                          simulationActive ? "bg-rose-500 text-white hover:bg-rose-600" : "bg-indigo-600 text-white hover:bg-indigo-500"
                        )}
                      >
                        {simulationActive ? "Stop Generator" : "Start Generator"}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Listening for external POST requests at the ingestion gateway.
                      </p>
                      <div className="p-2 bg-slate-950 rounded border border-slate-800 font-mono text-[9px] text-emerald-400 break-all">
                        {window.location.origin}/api/sensors/ingest
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-emerald-500 font-bold">
                        <Activity size={12} className="animate-pulse" />
                        Gateway Active
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <SectionLabel>Live Trends</SectionLabel>
                  <div className="space-y-4">
                    <div className="h-[120px] bg-slate-900 border border-slate-800 rounded-xl p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData}>
                          <defs>
                            <linearGradient id="colorSo2" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#818cf8" stopOpacity={0.3}/>
                              <stop offset="95%" stopColor="#818cf8" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <Area type="monotone" dataKey="so2" stroke="#818cf8" fillOpacity={1} fill="url(#colorSo2)" />
                          <Area type="monotone" dataKey="ch4" stroke="#fbbf24" fillOpacity={0.1} fill="#fbbf24" />
                          <Area type="monotone" dataKey="co2" stroke="#f87171" fillOpacity={0.1} fill="#f87171" />
                          <RechartsTooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', fontSize: '10px' }} />
                        </AreaChart>
                      </ResponsiveContainer>
                      <div className="text-[9px] text-center text-slate-600 uppercase tracking-widest mt-1">SOâ‚‚ Concentration (Âµg/mÂ³)</div>
                    </div>
                  </div>
                </div>

                <div>
                  <SectionLabel badge={readings.length}>Recent Readings</SectionLabel>
                  <div className="space-y-2">
                    {readings.slice(0, 5).map((r, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-slate-800/30 border border-slate-800 flex items-center justify-between">
                        <div>
                          <div className="text-[10px] font-bold text-slate-300 truncate w-40">{r.source_name}</div>
                          <div className="text-[9px] text-slate-500 font-mono">{new Date(r.timestamp).toLocaleTimeString()}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] font-bold text-indigo-400">{r.so2_ugm3.toFixed(1)} <span className="text-[8px] text-slate-600">Âµg/mÂ³</span></div>
                          <div className="text-[9px] text-emerald-400">CO2: {r.co2_ppm.toFixed(0)} ppm</div>
                          <div className="text-[9px] text-amber-400">CH4: {r.ch4_ppm.toFixed(2)} ppm</div>
                          <div className="text-[9px] text-slate-500">{r.wind_speed_ms.toFixed(1)}m/s {degToCompass(r.wind_deg)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'predict' && (
              <motion.div 
                key="predict"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-6"
              >
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-orange-500/10 border border-orange-500/20">
                    <h3 className="text-sm font-semibold text-orange-400 mb-2 flex items-center gap-2">
                      <Navigation size={16} /> Gaussian Plume Model
                    </h3>
                    <p className="text-[11px] text-slate-400 leading-relaxed mb-4">
                      Predict downwind pollutant dispersion based on stack height, emission rate, and atmospheric stability.
                    </p>
                    <button 
                      onClick={handleRunPlume}
                      className="w-full py-2 bg-orange-600 hover:bg-orange-500 text-white rounded-lg text-xs font-bold transition-all shadow-lg shadow-orange-500/20"
                    >
                      Run Prediction
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700">
                      <div className="text-[9px] text-slate-500 uppercase font-bold mb-1">Stack Height</div>
                      <div className="text-lg font-bold text-slate-200">50m</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700">
                      <div className="text-[9px] text-slate-500 uppercase font-bold mb-1">Emission Rate</div>
                      <div className="text-lg font-bold text-slate-200">120g/s</div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <SectionLabel>Atmospheric Params</SectionLabel>
                    <div className="flex items-center justify-between p-3 rounded-xl bg-slate-800/30 border border-slate-800">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-900 flex items-center justify-center text-indigo-400">
                          <Wind size={16} />
                        </div>
                        <div>
                          <div className="text-[11px] font-bold">Wind Speed</div>
                          <div className="text-[10px] text-slate-500">5.0 m/s</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-bold">Direction</div>
                        <div className="text-[10px] text-slate-500">220° (SW)</div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'timeseries' && (
              <motion.div 
                key="timeseries"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-6"
              >
                <div className="p-4 rounded-2xl bg-indigo-600/10 border border-indigo-500/20">
                  <h3 className="text-sm font-semibold text-indigo-400 mb-2 flex items-center gap-2">
                    <Clock size={16} /> Time Series Analysis
                  </h3>
                  <p className="text-[11px] text-slate-400 leading-relaxed mb-4">
                    Analyze historical pollution data for the current map center to apply ML forecasting algorithms.
                  </p>
                  
                  <div className="space-y-3 mb-4">
                    <div className="space-y-1">
                      <label className="text-[10px] uppercase font-bold text-slate-500">Start Date</label>
                      <input 
                        type="date" 
                        value={tsRange.start}
                        onChange={e => setTsRange(prev => ({ ...prev, start: e.target.value }))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-1.5 text-xs outline-none focus:border-indigo-500 text-slate-300"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] uppercase font-bold text-slate-500">End Date</label>
                      <input 
                        type="date" 
                        value={tsRange.end}
                        onChange={e => setTsRange(prev => ({ ...prev, end: e.target.value }))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-1.5 text-xs outline-none focus:border-indigo-500 text-slate-300"
                      />
                    </div>
                  </div>

                  <button 
                    onClick={handleFetchTimeSeries}
                    disabled={isFetchingTS}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all shadow-lg shadow-indigo-500/20 flex items-center justify-center gap-2"
                  >
                    {isFetchingTS ? <Wind size={14} className="animate-spin" /> : <Activity size={14} />}
                    Fetch History
                  </button>
                </div>

                {timeSeriesData.length > 0 && (
                  <div className="space-y-4">
                    <SectionLabel>Pollution Trend & ML Forecast</SectionLabel>
                    <div className="h-[200px] bg-slate-900 border border-slate-800 rounded-xl p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={timeSeriesData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                          <XAxis 
                            dataKey="timestamp" 
                            hide 
                          />
                          <YAxis 
                            stroke="#475569" 
                            fontSize={10} 
                            tickLine={false} 
                            axisLine={false}
                          />
                          <RechartsTooltip 
                            contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', fontSize: '10px' }}
                            labelStyle={{ display: 'none' }}
                          />
                          <Line type="monotone" dataKey="so2" stroke="#818cf8" strokeWidth={2} dot={false} name="Actual SO2" />
                          <Line type="monotone" dataKey="ch4" stroke="#fbbf24" strokeWidth={1} dot={false} name="CH4" />
                          <Line type="monotone" dataKey="co2" stroke="#f87171" strokeWidth={1} dot={false} name="CO2" />
                          <Line type="monotone" dataKey="predicted_so2" stroke="#f97316" strokeWidth={2} strokeDasharray="5 5" dot={false} name="ML Prediction" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex justify-center gap-4 text-[10px] font-bold uppercase tracking-wider">
                      <div className="flex items-center gap-1.5 text-indigo-400">
                        <div className="w-3 h-0.5 bg-indigo-400" /> Actual
                      </div>
                      <div className="flex items-center gap-1.5 text-orange-500">
                        <div className="w-3 h-0.5 bg-orange-500 border-t border-dashed" /> ML Forecast
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'mllab' && (
              <motion.div 
                key="mllab"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-6"
              >
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                  <h3 className="text-sm font-semibold text-emerald-400 mb-2 flex items-center gap-2">
                    <FlaskConical size={16} /> Python ML Lab
                  </h3>
                  <p className="text-[11px] text-slate-400 leading-relaxed mb-4">
                    Write and test custom Python scripts against the live industrial dataset. Powered by Pyodide (WASM).
                  </p>
                  
                  <div className="space-y-3">
                    <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar no-scrollbar">
                      <button 
                        onClick={() => setMlCode(`import pandas as pd\n# Top 5 countries by asset count\nprint(sources_df['country'].value_counts().head(5))`)}
                        className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-[9px] font-bold text-slate-400 hover:text-emerald-400 whitespace-nowrap"
                      >
                        Top Hubs
                      </button>
                      <button 
                        onClick={() => setMlCode(`import pandas as pd\n# Average emission rates by type\nprint(sources_df.groupby('type')['rate_peak'].mean())`)}
                        className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-[9px] font-bold text-slate-400 hover:text-emerald-400 whitespace-nowrap"
                      >
                        Avg Emissions
                      </button>
                      <button 
                        onClick={() => setMlCode(`import pandas as pd\n# Correlation between height and peak rate\nprint(sources_df[['height', 'rate_peak']].corr())`)}
                        className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-[9px] font-bold text-slate-400 hover:text-emerald-400 whitespace-nowrap"
                      >
                        Correlation
                      </button>
                    </div>

                    <div className="relative group">
                      <div className="absolute -top-2 left-3 px-1.5 bg-slate-900 text-[9px] font-bold text-slate-500 uppercase tracking-widest border border-slate-800 rounded">Script Editor</div>
                      <textarea 
                        value={mlCode}
                        onChange={e => setMlCode(e.target.value)}
                        className="w-full h-48 bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-[11px] text-emerald-500/90 outline-none focus:border-emerald-500/50 transition-all resize-none"
                        spellCheck={false}
                      />
                    </div>

                    <button 
                      onClick={handleRunML}
                      disabled={isExecutingML}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2"
                    >
                      {isExecutingML ? <Wind size={14} className="animate-spin" /> : <Play size={14} />}
                      Execute Script
                    </button>
                  </div>
                </div>

                {mlOutput && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <SectionLabel>Console Output</SectionLabel>
                      <button 
                        onClick={() => setMlOutput('')}
                        className="text-[9px] font-bold text-slate-500 hover:text-slate-300 uppercase tracking-widest"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-300 whitespace-pre-wrap max-h-[300px] overflow-y-auto custom-scrollbar">
                      {mlOutput}
                    </div>
                  </div>
                )}

                <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800">
                  <div className="flex items-center gap-2 mb-2">
                    <Activity size={14} className="text-slate-500" />
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Available DataFrames</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <code className="text-emerald-400">sources_df</code>
                      <span className="text-slate-600">Industrial Assets</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <code className="text-emerald-400">readings_df</code>
                      <span className="text-slate-600">Sensor Readings</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'gan' && (
              <motion.div 
                key="gan"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-6"
              >
                <div className="p-4 rounded-2xl bg-fuchsia-600/10 border border-fuchsia-500/20">
                  <h3 className="text-sm font-semibold text-fuchsia-400 mb-2 flex items-center gap-2">
                    <BrainCircuit size={16} /> GAN Source Attribution
                  </h3>
                  <p className="text-[11px] text-slate-400 leading-relaxed mb-4">
                    Generative Adversarial Networks reconstruct hidden emission sources by minimizing the difference between generated plumes and observed sensor data.
                  </p>
                  
                  <button 
                    onClick={handleRunGAN}
                    disabled={isRunningGAN}
                    className="w-full py-2 bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all shadow-lg shadow-fuchsia-500/20 flex items-center justify-center gap-2"
                  >
                    {isRunningGAN ? <Zap size={14} className="animate-pulse" /> : <Activity size={14} />}
                    Run Reconstruction
                  </button>

                  {isRunningGAN && (
                    <div className="mt-4 space-y-2">
                      <div className="flex justify-between text-[9px] font-bold uppercase text-slate-500">
                        <span>Generator Training</span>
                        <span>{ganProgress}%</span>
                      </div>
                      <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                        <motion.div 
                          className="h-full bg-fuchsia-500"
                          initial={{ width: 0 }}
                          animate={{ width: `${ganProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {ganData && (
                  <div className="space-y-4">
                    <SectionLabel badge={ganData.predicted_sources.length}>Identified Sources</SectionLabel>
                    <div className="space-y-2">
                      {ganData.predicted_sources.map((s: any, i: number) => (
                        <div key={i} className="p-3 rounded-xl bg-slate-800/50 border border-slate-700">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <div className="w-2 h-2 rounded-full bg-fuchsia-500 shadow-[0_0_8px_rgba(217,70,239,0.5)]" />
                              <span className="text-xs font-bold text-slate-200">Predicted Source {i+1}</span>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-400">{(s.confidence * 100).toFixed(1)}% Conf.</span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed italic mb-2">
                            "{s.reasoning}"
                          </p>
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className="text-slate-500">Est. Rate:</span>
                            <span className="text-fuchsia-400">{s.predicted_rate.toFixed(1)} g/s</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="flex items-center gap-2 mb-2">
                        <ShieldAlert size={14} className="text-slate-500" />
                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Model Convergence</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        <div className="text-slate-600">Iterations:</div>
                        <div className="text-slate-400 font-mono text-right">{ganData.iterations}</div>
                        <div className="text-slate-600">Disc. Loss:</div>
                        <div className="text-slate-400 font-mono text-right">{ganData.discriminator_loss}</div>
                        <div className="text-slate-600">Gen. Loss:</div>
                        <div className="text-slate-400 font-mono text-right">{ganData.generator_loss}</div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

        </div>

        {/* Footer */}
        <footer className="p-3 border-t border-slate-800 text-[9px] text-slate-600 text-center uppercase tracking-[0.2em]">
          MapML v1.0 · Industrial Intelligence
        </footer>
      </aside>

      {/* --- Map --- */}
      <main className="flex-1 relative">
        <MapContainer 
          center={mapCenter} 
          zoom={mapZoom} 
          className="w-full h-full"
          zoomControl={false}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          />
          <MapController center={mapCenter} zoom={mapZoom} />
          
          {/* Test Marker */}
          <Marker 
            position={mapCenter}
            icon={L.divIcon({
              html: '<div class="w-4 h-4 bg-red-500 rounded-full border-2 border-white"></div>',
              className: '',
              iconSize: [16, 16],
              iconAnchor: [8, 8]
            })}
          >
            <Popup>Test Marker at Center</Popup>
          </Marker>
          
          {/* Industrial Sources */}
          {sources.map(s => {
            const lat = typeof s.lat === 'string' ? parseFloat(s.lat) : s.lat;
            const lon = typeof s.lon === 'string' ? parseFloat(s.lon) : s.lon;
            
            if (isNaN(lat) || isNaN(lon)) return null;

            return (
              <Marker 
                key={s.id} 
                position={[lat, lon]}
                icon={L.divIcon({
                  html: `<div class="w-6 h-6 rounded-full bg-indigo-600/20 border-2 border-indigo-500 flex items-center justify-center text-indigo-400 shadow-lg shadow-indigo-500/20"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M17 18h1"/><path d="M12 18h1"/><path d="M7 18h1"/></svg></div>`,
                  className: '',
                  iconSize: [24, 24],
                  iconAnchor: [12, 12]
                })}
              >
                <Popup className="custom-popup">
                  <div className="p-1">
                    <h3 className="font-bold text-slate-900">{s.name}</h3>
                    <p className="text-xs text-slate-600 mb-2">{s.type.replace('_', ' ')} · {s.country}</p>
                    <div className="flex gap-1 flex-wrap">
                      {s.pollutants && (Array.isArray(s.pollutants) ? s.pollutants.map(p => (
                        <span key={p} className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">{p}</span>
                      )) : s.pollutants.split(',').map((p: string) => (
                        <span key={p} className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">{p.trim()}</span>
                      )))}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Custom Markers */}
          {customMarkers.map((m, i) => (
            <CircleMarker 
              key={i} 
              center={[m.lat, m.lon]} 
              radius={m.type === 'source' ? 8 : 6}
              pathOptions={{ 
                fillColor: m.type === 'source' ? '#f97316' : '#818cf8', 
                color: '#fff', 
                weight: 2, 
                fillOpacity: 0.8 
              }}
            >
              <Tooltip direction="top" offset={[0, -5]} opacity={1}>
                <span className="text-[10px] font-bold uppercase">{m.type}</span>
              </Tooltip>
            </CircleMarker>
          ))}

          {/* Plume Prediction */}
          {plumeData && plumeData.points && (
            plumeData.points.map((p: any, i: number) => (
              <CircleMarker 
                key={i}
                center={[p.lat, p.lon]}
                radius={12}
                pathOptions={{
                  fillColor: '#f97316',
                  fillOpacity: Math.min(p.value / plumeData.max_concentration, 0.6),
                  stroke: false
                }}
              />
            ))
          )}

          {/* External Data Points */}
          {externalData.map((d, i) => (
            <CircleMarker 
              key={`ext-${i}`}
              center={[d.lat, d.lon]}
              radius={5}
              pathOptions={{
                fillColor: d.type === 'openaq' ? '#10b981' : '#6366f1',
                color: '#fff',
                weight: 1,
                fillOpacity: 0.9
              }}
            >
              <Popup>
                <div className="p-1">
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">{d.type === 'openaq' ? 'OpenAQ Station' : 'Uploaded Point'}</div>
                  <h4 className="font-bold text-slate-900">{d.label}</h4>
                  <div className="text-lg font-bold text-indigo-600">{d.value.toFixed(2)} <span className="text-xs text-slate-500">{d.unit}</span></div>
                </div>
              </Popup>
            </CircleMarker>
          ))}

          {/* GAN Predicted Sources */}
          {ganData && ganData.predicted_sources.map((s: any, i: number) => (
            <CircleMarker 
              key={`gan-${i}`}
              center={[s.lat, s.lon]}
              radius={10}
              pathOptions={{
                fillColor: '#d946ef',
                color: '#fff',
                weight: 2,
                fillOpacity: 0.8,
                dashArray: '5, 5'
              }}
            >
              <Popup>
                <div className="p-1">
                  <div className="text-[10px] font-bold uppercase text-fuchsia-500 mb-1">GAN Predicted Source</div>
                  <h4 className="font-bold text-slate-900">Source Reconstruction #{i+1}</h4>
                  <div className="text-sm font-bold text-emerald-600 mb-1">Confidence: {(s.confidence * 100).toFixed(1)}%</div>
                  <p className="text-[10px] text-slate-600 italic">"{s.reasoning}"</p>
                </div>
              </Popup>
            </CircleMarker>
          ))}

          {/* Map Interaction Layer */}
          <div className="leaflet-top leaflet-left pointer-events-none" style={{ top: '20px', left: '20px', zIndex: 1000 }}>
            <div className="flex flex-col gap-2">
              {/* Location Search Bar */}
              <div className="pointer-events-auto w-72 bg-slate-900/90 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
                <form onSubmit={handleLocationSearch} className="flex items-center p-2 gap-2">
                  <Search size={16} className="text-slate-500 ml-1" />
                  <input 
                    type="text" 
                    placeholder="Search location or asset..." 
                    className="bg-transparent border-none text-xs text-white focus:ring-0 w-full placeholder:text-slate-600 outline-none"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {isSearching && <Wind size={14} className="animate-spin text-indigo-400 mr-1" />}
                </form>

                {searchResults.length > 0 && (
                  <div className="border-t border-slate-800 max-h-60 overflow-y-auto custom-scrollbar">
                    <div className="p-2 text-[9px] font-bold text-slate-500 uppercase tracking-widest bg-slate-950/50">
                      Nearby Industrial Assets
                    </div>
                    {searchResults.map((s) => (
                      <button 
                        key={s.id}
                        onClick={() => selectSearchResult(s)}
                        className="w-full text-left p-2 hover:bg-indigo-600/20 transition-colors border-b border-slate-800/50 last:border-none group"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-bold text-slate-200 group-hover:text-indigo-300 truncate">{s.name}</span>
                          <span className="text-[9px] text-slate-500">{s.country}</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {s.pollutants && (Array.isArray(s.pollutants) ? s.pollutants.map((p, i) => (
                            <span key={i} className="text-[8px] px-1 bg-slate-800 text-slate-400 rounded border border-slate-700">
                              {p.trim()}
                            </span>
                          )) : s.pollutants.split(',').map((p: string, i: number) => (
                            <span key={i} className="text-[8px] px-1 bg-slate-800 text-slate-400 rounded border border-slate-700">
                              {p.trim()}
                            </span>
                          )))}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Map Controls */}
              <div className="pointer-events-auto bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-lg p-2 shadow-2xl w-fit">
                <div className="flex flex-col gap-2">
                  <button onClick={() => { setMapCenter([51.1657, 10.4515]); setMapZoom(6); }} className="p-2 hover:bg-slate-800 rounded-md text-slate-400 transition-all" title="Reset View">
                    <MapPin size={18} />
                  </button>
                  <div className="w-full h-px bg-slate-800" />
                  <button onClick={() => setMapMode(mapMode === 'source' ? 'none' : 'source')} className={cn("p-2 rounded-md transition-all", mapMode === 'source' ? "bg-orange-500 text-white" : "hover:bg-slate-800 text-slate-400")} title="Add Source">
                    <Factory size={18} />
                  </button>
                  <button onClick={() => { setCustomMarkers([]); setPlumeData(null); setGanData(null); setSearchResults([]); }} className="p-2 hover:bg-slate-800 rounded-md text-slate-400 transition-all" title="Clear Map">
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="leaflet-bottom leaflet-right pointer-events-none" style={{ bottom: '20px', right: '20px' }}>
             {/* Legend */}
             {plumeData && (
               <div className="pointer-events-auto bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-xl p-4 shadow-2xl w-64">
                 <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-3">Plume Concentration</h4>
                 <div className="h-2 w-full bg-gradient-to-right from-transparent to-orange-500 rounded-full mb-2" />
                 <div className="flex justify-between text-[10px] font-mono text-slate-400">
                   <span>0 Âµg/mÂ³</span>
                   <span>{plumeData.max_concentration.toFixed(0)} Âµg/mÂ³</span>
                 </div>
                 <div className="mt-3 pt-3 border-t border-slate-800 text-[9px] text-slate-500">
                   Stability: {plumeData.params.stability} Â· Wind: {plumeData.params.wind_deg}Â° @ {plumeData.params.wind_spd}m/s
                 </div>
               </div>
             )}
          </div>

          {/* Map Click Handler */}
          <MapClickHandler onClick={handleMapClick} />
        </MapContainer>
      </main>

      {/* --- Global Styles --- */}
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 10px; }
        .custom-popup .leaflet-popup-content-wrapper { background: #0f172a; color: #f1f5f9; border: 1px solid #1e293b; border-radius: 12px; }
        .custom-popup .leaflet-popup-tip { background: #0f172a; }
        .bg-gradient-to-right { background: linear-gradient(to right, transparent, #f97316); }
      `}</style>
    </div>
  );
}
