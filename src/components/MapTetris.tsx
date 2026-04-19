import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  ComposableMap, 
  Geographies, 
  Geography, 
  Sphere, 
  Graticule,
  ZoomableGroup
} from 'react-simple-maps';
import { feature } from 'topojson-client';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Globe, Trophy, AlertTriangle, RefreshCcw, 
  Heart, MousePointer2, ZoomIn, Zap, Timer, 
  ChevronRight, Volume2, VolumeX, ShieldCheck
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { geoCentroid, geoPath, geoMercator } from 'd3-geo';
import useSound from 'use-sound';

// GeoJSON for countries
const geoUrl = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

// Sound Assets (Using quality royalty-free short UI sounds)
const SUCCESS_SOUND = 'https://assets.mixkit.co/active_storage/sfx/2010/2010-preview.mp3';
const ERROR_SOUND = 'https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3';
const CLICK_SOUND = 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3';
const GAME_OVER_SOUND = 'https://assets.mixkit.co/active_storage/sfx/2014/2014-preview.mp3';

interface Country {
  id: string;
  name: string;
  geometry: any;
  centroid: [number, number]; // [lon, lat]
}

type GameMode = 'ENDLESS' | 'TIME_ATTACK' | 'ZEN';

const MapTetris: React.FC = () => {
  const [countries, setCountries] = useState<Country[]>([]);
  const [placedCountries, setPlacedCountries] = useState<Set<string>>(new Set());
  const [activeCountry, setActiveCountry] = useState<Country | null>(null);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [gameState, setGameState] = useState<'start' | 'playing' | 'gameover' | 'mode_selection'>('start');
  const [gameMode, setGameMode] = useState<GameMode>('ENDLESS');
  const [message, setMessage] = useState<{ text: string, type: 'success' | 'error' } | null>(null);
  const [timeLeft, setTimeLeft] = useState(60);
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  const mapContainerRef = useRef<HTMLDivElement>(null);

  // Sounds
  const [playSuccess] = useSound(SUCCESS_SOUND, { volume: 0.5, soundEnabled });
  const [playError] = useSound(ERROR_SOUND, { volume: 0.4, soundEnabled });
  const [playClick] = useSound(CLICK_SOUND, { volume: 0.3, soundEnabled });
  const [playGameOver] = useSound(GAME_OVER_SOUND, { volume: 0.5, soundEnabled });

  // Timer Logic for Time Attack
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (gameState === 'playing' && gameMode === 'TIME_ATTACK' && timeLeft > 0) {
      timer = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
    } else if (timeLeft === 0 && gameMode === 'TIME_ATTACK') {
      setGameState('gameover');
      playGameOver();
    }
    return () => clearInterval(timer);
  }, [gameState, gameMode, timeLeft]);

  // Load High Score
  useEffect(() => {
    const saved = localStorage.getItem(`map-match-highscore-${gameMode}`);
    if (saved) setHighScore(parseInt(saved));
    else setHighScore(0);
  }, [gameMode]);

  // Sync High Score
  useEffect(() => {
    if (score > highScore) {
      setHighScore(score);
      localStorage.setItem(`map-match-highscore-${gameMode}`, score.toString());
    }
  }, [score, highScore, gameMode]);

  // Handle Game Over sound
  useEffect(() => {
    if (gameState === 'gameover') {
      playGameOver();
    }
  }, [gameState]);

  // Load and pre-process countries
  useEffect(() => {
    fetch(geoUrl)
      .then(res => res.json())
      .then(data => {
        const countriesData = feature(data, data.objects.countries) as any;
        const processed = countriesData.features
          .filter((f: any) => f.properties.name !== "Antarctica")
          .map((f: any) => ({
            id: f.id,
            name: f.properties.name,
            geometry: f.geometry,
            centroid: geoCentroid(f),
          }));
        setCountries(processed);
      });
  }, []);

  const selectNextCountry = () => {
    if (countries.length === 0) return;
    const available = countries.filter(c => !placedCountries.has(c.id));
    if (available.length === 0) {
      setGameState('gameover');
      confetti({ particleCount: 200, spread: 120 });
      return;
    }
    const next = available[Math.floor(Math.random() * available.length)];
    setActiveCountry(next);
  };

  useEffect(() => {
    if (gameState === 'playing' && !activeCountry) {
      selectNextCountry();
    }
  }, [gameState, activeCountry]);

  const handleMapClick = (geo: any) => {
    if (gameState !== 'playing' || !activeCountry) return;
    playClick();

    if (geo.id === activeCountry.id) {
      // Success
      const mapRect = mapContainerRef.current?.getBoundingClientRect();
      if (mapRect) {
        // Project center for confetti
        const projection = geoMercator().scale(160).translate([mapRect.width / 2, mapRect.height / 2]);
        const [tx, ty] = projection(activeCountry.centroid) || [0, 0];
        handleSuccess(activeCountry, mapRect, tx, ty);
      }
    } else {
      // Failure - only if it's actually another country
      if (gameMode !== 'ZEN') {
        handleFailure(activeCountry);
      } else {
        setMessage({ text: "Try again, Commander.", type: 'error' });
        playError();
      }
    }
    
    setTimeout(() => setMessage(null), 1500);
  };

  const handleSuccess = (country: Country, mapRect: DOMRect, targetPx: number, targetPy: number) => {
    playSuccess();
    setPlacedCountries(prev => new Set(prev).add(country.id));
    
    // Mode specific rewards
    if (gameMode === 'TIME_ATTACK') {
      setTimeLeft(prev => Math.min(prev + 5, 99));
    }
    
    setScore(s => s + (gameMode === 'ZEN' ? 100 : 200));
    setMessage({ text: `Protocol Success: ${country.name}`, type: 'success' });
    
    confetti({
      particleCount: 80,
      spread: 70,
      colors: ['#3b82f6', '#ffffff', '#60a5fa'],
      origin: { 
        x: (mapRect.left + targetPx) / window.innerWidth, 
        y: (mapRect.top + targetPy) / window.innerHeight 
      }
    });
    setActiveCountry(null);
  };

  const handleFailure = (country: Country) => {
    playError();
    setLives(l => {
      const next = l - 1;
      if (next === 0) setGameState('gameover');
      return next;
    });
    setMessage({ text: `Relocation Error: ${country.name}`, type: 'error' });
  };

  const renderSilhouette = (country: Country, size = 120) => {
    const projection = geoMercator().fitSize([size, size], country.geometry);
    const pathGenerator = geoPath().projection(projection);
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <path 
          d={pathGenerator(country.geometry) || ""} 
          fill="currentColor" 
          stroke="white"
          strokeWidth="1"
          fillOpacity="0.4"
        />
      </svg>
    );
  };

  return (
    <div className="relative w-full h-screen bg-[#020202] text-white overflow-hidden font-sans select-none flex flex-col">
      {/* Dynamic Background */}
      <div className="absolute inset-0 pointer-events-none transition-all duration-1000 z-0">
        <div className="absolute inset-0 opacity-[0.05]" style={{ 
          backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)',
          backgroundSize: '40px 40px' 
        }} />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-blue-900/10 to-transparent" />
      </div>

      {/* Top HUD - Absolute Overlay */}
      <header className="absolute top-0 left-0 w-full p-4 md:p-8 flex justify-between items-start z-50 pointer-events-none">
        <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="flex flex-col gap-2 pointer-events-auto">
          <div className="flex items-center gap-3 md:gap-4">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-600/30">
              <Globe className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black italic uppercase tracking-tighter">Map Match</h1>
              <div className="flex items-center gap-2">
                <span className="text-[7px] md:text-[9px] font-mono font-bold px-1.5 py-0.5 bg-white/10 rounded uppercase text-blue-400">{gameMode}</span>
                <p className="text-[7px] md:text-[8px] font-mono font-bold opacity-30 tracking-[0.2em] uppercase hidden md:block">Tactical Positioning System</p>
              </div>
            </div>
          </div>
        </motion.div>

        <div className="flex items-center gap-2 md:gap-4 pointer-events-auto">
          {/* Audio Toggle */}
          <button 
            onClick={() => { setSoundEnabled(!soundEnabled); playClick(); }}
            className="bg-white/5 backdrop-blur-3xl border border-white/10 p-2 md:p-3 rounded-xl md:rounded-2xl hover:bg-white/10 transition-colors"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 md:w-5 md:h-5 text-blue-400" /> : <VolumeX className="w-4 h-4 md:w-5 md:h-5 text-gray-500" />}
          </button>

          {/* Time / Lives */}
          <div className="bg-white/5 backdrop-blur-3xl border border-white/10 px-3 md:px-6 py-2 md:py-3 rounded-2xl flex items-center gap-3">
             {gameMode === 'TIME_ATTACK' ? (
               <div className="flex items-center gap-2">
                 <Timer className={`w-4 h-4 ${timeLeft < 10 ? 'text-red-500 animate-pulse' : 'text-blue-400'}`} />
                 <span className={`font-mono text-lg md:text-xl font-bold ${timeLeft < 10 ? 'text-red-500' : 'text-blue-100'}`}>{timeLeft}s</span>
               </div>
             ) : (
               <div className="flex items-center gap-1.5 md:gap-3">
                 {gameMode === 'ZEN' ? (
                   <ShieldCheck className="w-4 h-4 md:w-5 md:h-5 text-blue-400" />
                 ) : (
                   Array.from({ length: 3 }).map((_, i) => (
                     <Heart key={i} className={`w-3.5 h-3.5 md:w-4 md:h-4 transition-colors duration-500 ${i < lives ? 'fill-red-500 text-red-500' : 'text-white/10'}`} />
                   ))
                 )}
               </div>
             )}
          </div>

          {/* Score */}
          <div className="bg-white/5 backdrop-blur-3xl border border-white/10 px-4 md:px-8 py-2 md:py-3 rounded-2xl flex flex-col items-end min-w-[100px] md:min-w-[150px]">
            <span className="text-[7px] md:text-[9px] uppercase tracking-[0.2em] font-black opacity-30 mb-0.5">Tactical Score</span>
            <div className="flex items-baseline gap-1.5 md:gap-2 leading-none">
              <span className="text-lg md:text-2xl font-mono text-blue-100">{score.toString().padStart(5, '0')}</span>
              <span className="text-[7px] md:text-[8px] opacity-20 font-mono hidden sm:block">HI {highScore.toString().padStart(5, '0')}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Area - Expanded Map */}
      <main className="relative z-10 w-full flex-1 overflow-hidden bg-[#050505] flex items-center justify-center">
        <div ref={mapContainerRef} className="relative w-full h-full flex items-center justify-center overflow-hidden">
          
          {/* Zoom Hint */}
          <div className="absolute top-32 right-8 z-20 bg-black/40 backdrop-blur-xl border border-white/10 px-4 py-2 rounded-xl flex items-center gap-2 pointer-events-none opacity-40">
            <ZoomIn className="w-3 h-3" />
            <span className="text-[10px] uppercase font-black tracking-widest leading-none">Scroll to Zoom</span>
          </div>

          <ComposableMap 
            projection="geoMercator"
            projectionConfig={{ scale: 160, center: [0, 15] }}
            className="w-full h-full"
          >
            <ZoomableGroup center={[0, 15]} zoom={1} minZoom={0.5} maxZoom={10}>
              <Sphere stroke="#ffffff15" strokeWidth={0.5} id={""} />
              <Graticule stroke="#ffffff08" strokeWidth={0.5} />
              <Geographies geography={geoUrl}>
                {({ geographies }) =>
                  geographies.map((geo) => {
                    if (geo.properties.name === "Antarctica") return null;
                    const isPlaced = placedCountries.has(geo.id);
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        onClick={() => handleMapClick(geo)}
                        fill={isPlaced ? "#3b82f6" : "#ffffff10"}
                        stroke={isPlaced ? "#60a5fa" : "#ffffff40"}
                        strokeWidth={isPlaced ? 1.5 : 0.8}
                        className="cursor-crosshair transition-all duration-300"
                        style={{
                          default: { outline: "none" },
                          hover: { 
                            fill: isPlaced ? "#3b82f6" : "#ffffff20",
                            stroke: "#ffffff",
                            strokeWidth: 1.5,
                            outline: "none" 
                          },
                          pressed: { outline: "none", filter: "brightness(1.5)" }
                        }}
                      />
                    );
                  })
                }
              </Geographies>
            </ZoomableGroup>
          </ComposableMap>
        </div>
      </main>

      {/* Deployment Card Area - Space Optimized */}
      <footer className="relative w-full h-auto px-4 pb-10 md:pb-8 flex items-center justify-center z-[100] mt-auto">
        <AnimatePresence mode="wait">
          {activeCountry && gameState === 'playing' ? (
            <motion.div 
              key={activeCountry.id}
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -10, opacity: 0 }}
              className="relative flex flex-col items-center w-full max-w-xl"
            >
              <div className="w-full bg-white/5 backdrop-blur-3xl border border-white/10 p-4 md:p-6 rounded-[32px] md:rounded-[40px] shadow-2xl flex items-center gap-6 md:gap-8">
                <div className="text-blue-500 p-2 bg-blue-500/5 rounded-2xl border border-blue-500/10 shrink-0">
                  {renderSilhouette(activeCountry, 70)}
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-1 h-1 rounded-full bg-blue-500 animate-pulse" />
                    <span className="text-[10px] font-mono font-black uppercase tracking-[0.4em] text-blue-500/60 truncate">Identification Profile</span>
                  </div>
                  <h3 className="text-2xl md:text-4xl font-black italic tracking-tighter uppercase leading-none truncate pr-2">{activeCountry.name}</h3>
                  <div className="mt-2 flex items-center gap-2 opacity-30">
                    <MousePointer2 className="w-3 h-3" />
                    <span className="text-[8px] md:text-[10px] uppercase tracking-[0.2em] font-black leading-none">Find & Stabilize Territory on Grid</span>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="flex flex-col items-center opacity-10 py-2">
               <RefreshCcw className="w-5 h-5 mb-2 animate-spin-slow" />
               <span className="text-[8px] uppercase font-black tracking-widest text-white">Targeting...</span>
            </div>
          )}
        </AnimatePresence>
      </footer>

      {/* Feedback Messages */}
      <AnimatePresence>
        {message && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[200] pointer-events-none"
          >
            <div className={`px-12 py-8 rounded-[40px] backdrop-blur-3xl border shadow-[0_32px_80px_rgba(0,0,0,0.8)] flex flex-col items-center gap-4 ${
              message.type === 'success' ? 'bg-blue-500/10 border-blue-500/20 text-blue-400' : 'bg-red-500/10 border-red-500/20 text-red-500'
            }`}>
               {message.type === 'success' ? <Trophy className="w-12 h-12" /> : <AlertTriangle className="w-12 h-12" />}
               <span className="text-2xl font-black uppercase tracking-[0.2em] italic">{message.text}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Screens */}
      {gameState !== 'playing' && (
        <div className="absolute inset-0 bg-black/98 backdrop-blur-[60px] flex items-center justify-center z-[1000] p-6">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="max-w-2xl w-full text-center">
            {gameState === 'start' ? (
              <div className="space-y-12">
                <div>
                  <div className="w-24 h-24 bg-blue-600/10 rounded-[32px] border border-blue-500/20 flex items-center justify-center mx-auto mb-8">
                    <Globe className="w-12 h-12 text-blue-500 animate-pulse" />
                  </div>
                  <h2 className="text-5xl md:text-7xl font-black italic uppercase tracking-tighter mb-4 leading-none truncate">Map<span className="text-blue-600">Match</span></h2>
                  <p className="text-gray-500 text-[10px] md:text-xs leading-relaxed uppercase tracking-[0.3em] max-w-sm mx-auto opacity-60">
                    Stabilize the global grid through territorial identification. Precision is mandatory.
                  </p>
                </div>
                
                <button 
                  onClick={() => { setGameState('mode_selection'); playClick(); }} 
                  className="group relative inline-flex items-center gap-4 bg-blue-600 px-12 py-6 rounded-full font-black tracking-[0.4em] uppercase text-xs hover:bg-blue-500 transition-all active:scale-95 shadow-2xl shadow-blue-600/30 overflow-hidden"
                >
                  <span className="relative z-10">Select Game Mode</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
                </button>
              </div>
            ) : gameState === 'mode_selection' ? (
              <div className="space-y-10">
                <div className="text-center">
                  <h3 className="text-3xl font-black italic uppercase tracking-tighter mb-2">Select Mode</h3>
                  <div className="h-0.5 w-12 bg-blue-600 mx-auto" />
                </div>

                <div className="grid md:grid-cols-3 gap-4">
                  {[
                    { id: 'ENDLESS', icon: Zap, title: 'Endless', desc: '3 Lives. No Clock. Strategic Mastery.' },
                    { id: 'TIME_ATTACK', icon: Timer, title: 'Speedrun', desc: '60s Start. +5s per Match. High Octane.' },
                    { id: 'ZEN', icon: ShieldCheck, title: 'Zen', desc: 'Infinite Lives. No Stress. Global Guru.' }
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      onClick={() => {
                        setGameMode(mode.id as GameMode);
                        setLives(3);
                        setScore(0);
                        setTimeLeft(60);
                        setPlacedCountries(new Set());
                        setGameState('playing');
                        playClick();
                      }}
                      className="group bg-white/[0.03] border border-white/10 p-8 rounded-[40px] hover:bg-white/[0.08] hover:border-blue-500/30 transition-all hover:-translate-y-1 text-left flex flex-col gap-4"
                    >
                      <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center group-hover:bg-blue-600/20 group-hover:text-blue-400 transition-colors">
                        <mode.icon className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="text-xl font-black uppercase italic tracking-tighter mb-1">{mode.title}</h4>
                        <p className="text-[10px] text-gray-500 uppercase tracking-widest leading-loose font-bold">{mode.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>

                <button 
                  onClick={() => { setGameState('start'); playClick(); }}
                  className="text-xs uppercase tracking-widest font-black opacity-30 hover:opacity-100 transition-opacity"
                >
                  Return to Dashboard
                </button>
              </div>
            ) : (
              <div className="space-y-8">
                <div className="relative">
                  <div className="w-32 h-32 bg-red-600/10 rounded-[48px] border border-red-500/20 flex items-center justify-center mx-auto mb-8 shadow-[0_0_50px_rgba(239,68,68,0.1)]">
                     <AlertTriangle className="w-16 h-16 text-red-500" />
                  </div>
                  <h2 className="text-[10px] font-black tracking-[1em] mb-4 uppercase opacity-30">Grid Access Terminated</h2>
                </div>
                
                <div className="flex flex-col items-center">
                  <div className="text-[8rem] md:text-[12rem] font-mono leading-none tracking-tighter font-black text-transparent bg-clip-text bg-gradient-to-b from-white to-white/20">
                    {score}
                  </div>
                  <div className="h-2 w-24 bg-blue-600 mt-2 mb-12 shadow-[0_0_20px_rgba(37,99,235,0.5)]" />
                </div>

                <div className="flex flex-col gap-4 max-w-xs mx-auto w-full">
                  <button onClick={() => { setPlacedCountries(new Set()); setScore(0); setLives(3); setTimeLeft(60); setGameState('playing'); playClick(); }} className="bg-blue-600 text-white py-6 rounded-3xl font-black tracking-[0.4em] uppercase text-[10px] hover:bg-blue-500 transition-all active:scale-95 shadow-xl shadow-blue-600/20">
                    Restart Protocol
                  </button>
                  <button onClick={() => { setGameState('mode_selection'); playClick(); }} className="bg-white/5 text-white border border-white/10 py-6 rounded-3xl font-black tracking-[0.4em] uppercase text-[10px] hover:bg-white/10 transition-all">
                    Change Mode
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default MapTetris;


