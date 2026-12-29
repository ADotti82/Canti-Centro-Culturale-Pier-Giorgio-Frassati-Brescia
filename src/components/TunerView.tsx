import {
  AlertCircle,
  Check,
  Lock,
  Mic,
  MicOff,
  Minus,
  Plus,
  RotateCcw,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {loadTunerSettings, saveTunerSettings} from '../lib/storage';
import {
  analyzeFrequency,
  detectPitchYIN,
  findClosestGuitarString,
  formatNoteName,
  GUITAR_TUNINGS,
  midiToFrequency,
  NOTE_NAMES_INTL,
  NOTE_NAMES_IT,
  ReferenceTonePlayer,
} from '../lib/tunerEngine';
import type {TunerMode, TunerNotation, TunerSettings} from '../lib/types';

interface ActiveDetection {
  frequency: number;
  midi: number;
  cents: number;
  targetFrequency: number;
  rms: number;
  activeStringNumber: number | null;
}

const IN_TUNE_THRESHOLD_CENTS = 4;

export function TunerView() {
  const [tunerSettings, setTunerSettings] = useState<TunerSettings>(loadTunerSettings);
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [detection, setDetection] = useState<ActiveDetection | null>(null);
  const [signalLevel, setSignalLevel] = useState(0);

  // Guitar manual string lock & tuned status tracking
  const [lockedStringNumber, setLockedStringNumber] = useState<number | null>(null);
  const [tunedStrings, setTunedStrings] = useState<Record<number, boolean>>({});

  // Reference tone player state
  const [playingMidi, setPlayingMidi] = useState<number | null>(null);
  const [sustainedTone, setSustainedTone] = useState(false);
  const [chromaticOctave, setChromaticOctave] = useState<3 | 4 | 5>(4);

  // Mutable refs for audio processing loop
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const bufferRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const smoothedFreqRef = useRef<number | null>(null);
  const lastValidTimeRef = useRef<number>(0);
  const inTuneSinceRef = useRef<{stringNum: number; since: number} | null>(null);
  const tonePlayerRef = useRef<ReferenceTonePlayer | null>(null);

  // Keep latest settings accessible inside RAF callback without restarting mic
  const settingsRef = useRef(tunerSettings);
  settingsRef.current = tunerSettings;
  const lockedStringRef = useRef(lockedStringNumber);
  lockedStringRef.current = lockedStringNumber;

  const activeTuning = useMemo(
    () =>
      GUITAR_TUNINGS.find((t) => t.id === tunerSettings.guitarTuningId) ||
      GUITAR_TUNINGS[0],
    [tunerSettings.guitarTuningId],
  );
  const activeTuningRef = useRef(activeTuning);
  activeTuningRef.current = activeTuning;

  const updateSettings = useCallback((patch: Partial<TunerSettings>) => {
    setTunerSettings((prev) => {
      const next = {...prev, ...patch};
      saveTunerSettings(next);
      return next;
    });
  }, []);

  const stopTone = useCallback(() => {
    tonePlayerRef.current?.stop();
    setPlayingMidi(null);
  }, []);

  const stopListening = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    smoothedFreqRef.current = null;
    inTuneSinceRef.current = null;
    setIsListening(false);
    setSignalLevel(0);
    setDetection(null);
  }, []);

  // Full cleanup when leaving TunerView
  useEffect(() => {
    tonePlayerRef.current = new ReferenceTonePlayer();
    return () => {
      stopListening();
      tonePlayerRef.current?.dispose();
      tonePlayerRef.current = null;
    };
  }, [stopListening]);

  // Reset tuned checkmarks when changing guitar tuning preset
  useEffect(() => {
    setTunedStrings({});
    setLockedStringNumber(null);
  }, [tunerSettings.guitarTuningId]);

  const startListening = useCallback(async () => {
    setMicError(null);
    stopTone();

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError(
        'Il browser attuale non supporta l’accesso al microfono. Puoi comunque usare i toni di riferimento qui sotto per accordare a orecchio.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);
      analyserRef.current = analyser;
      bufferRef.current = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

      setIsListening(true);

      const tick = () => {
        const currentAnalyser = analyserRef.current;
        const currentBuffer = bufferRef.current;
        const currentCtx = audioCtxRef.current;
        if (!currentAnalyser || !currentBuffer || !currentCtx) return;

        currentAnalyser.getFloatTimeDomainData(currentBuffer);

        // Compute normalized visual input level
        let sumSq = 0;
        for (let i = 0; i < currentBuffer.length; i++) {
          sumSq += currentBuffer[i] * currentBuffer[i];
        }
        const rms = Math.sqrt(sumSq / currentBuffer.length);
        setSignalLevel(Math.min(1, rms * 8));

        const now = performance.now();
        const pitch = detectPitchYIN(currentBuffer, currentCtx.sampleRate, {
          minFreq: 60,
          maxFreq: 1200,
          rmsThreshold: 0.008,
          yinThreshold: 0.16,
        });

        if (pitch && pitch.clarity >= 0.72) {
          const prevFreq = smoothedFreqRef.current;
          // Smooth small pitch variations; jump immediately on new note (>4% jump)
          const smoothed =
            prevFreq !== null && Math.abs(pitch.frequency - prevFreq) / prevFreq < 0.04
              ? prevFreq * 0.72 + pitch.frequency * 0.28
              : pitch.frequency;

          smoothedFreqRef.current = smoothed;
          lastValidTimeRef.current = now;

          const curSettings = settingsRef.current;
          const curTuning = activeTuningRef.current;
          const curLock = lockedStringRef.current;

          if (curSettings.mode === 'guitar') {
            let targetDef = curTuning.strings.find((s) => s.stringNumber === curLock) || null;
            let cents = 0;
            let targetFrequency = 0;

            if (targetDef) {
              const res = analyzeFrequency(smoothed, curSettings.referenceA4, targetDef.midi);
              cents = res.cents;
              targetFrequency = res.targetFrequency;
            } else {
              const closest = findClosestGuitarString(
                smoothed,
                curTuning,
                curSettings.referenceA4,
              );
              targetDef = closest.stringDef;
              cents = closest.cents;
              targetFrequency = closest.targetFrequency;
            }

            setDetection({
              frequency: smoothed,
              midi: targetDef.midi,
              cents,
              targetFrequency,
              rms,
              activeStringNumber: targetDef.stringNumber,
            });

            // Mark guitar string as tuned after holding within ±4 cents for 550ms
            if (Math.abs(cents) <= IN_TUNE_THRESHOLD_CENTS) {
              if (
                !inTuneSinceRef.current ||
                inTuneSinceRef.current.stringNum !== targetDef.stringNumber
              ) {
                inTuneSinceRef.current = {stringNum: targetDef.stringNumber, since: now};
              } else if (now - inTuneSinceRef.current.since >= 550) {
                const sn = targetDef.stringNumber;
                setTunedStrings((prev) => (prev[sn] ? prev : {...prev, [sn]: true}));
              }
            } else if (inTuneSinceRef.current?.stringNum === targetDef.stringNumber) {
              inTuneSinceRef.current = null;
            }
          } else {
            const res = analyzeFrequency(smoothed, curSettings.referenceA4, null);
            setDetection({
              frequency: smoothed,
              midi: res.midi,
              cents: res.cents,
              targetFrequency: res.targetFrequency,
              rms,
              activeStringNumber: null,
            });
          }
        } else if (now - lastValidTimeRef.current > 850) {
          smoothedFreqRef.current = null;
          inTuneSinceRef.current = null;
          setDetection(null);
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopListening();
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setMicError(
          'Permesso al microfono negato. Consenti l’accesso al microfono nelle impostazioni del browser oppure usa i toni di riferimento qui sotto per accordare a orecchio.',
        );
      } else if (err instanceof DOMException && err.name === 'NotFoundError') {
        setMicError(
          'Nessun microfono rilevato su questo dispositivo. Puoi comunque usare i toni di riferimento qui sotto.',
        );
      } else {
        setMicError(
          'Impossibile avviare il microfono. Verifica che nessuna altra app lo stia occupando o usa i toni di riferimento.',
        );
      }
    }
  }, [stopListening, stopTone]);

  const handlePlayTone = useCallback(
    (midi: number) => {
      if (playingMidi === midi) {
        stopTone();
        return;
      }
      // Pause microphone while playing reference tone so audio does not feed back
      if (isListening) {
        stopListening();
      }
      const freq = midiToFrequency(midi, tunerSettings.referenceA4);
      setPlayingMidi(midi);
      tonePlayerRef.current?.play(freq, sustainedTone, () => {
        setPlayingMidi((cur) => (cur === midi ? null : cur));
      });
    },
    [isListening, playingMidi, stopListening, stopTone, sustainedTone, tunerSettings.referenceA4],
  );

  // Derived gauge presentation
  const clampedCents = detection ? Math.max(-50, Math.min(50, detection.cents)) : 0;
  const needleAngle = (clampedCents / 50) * 66; // degrees from vertical (-66 .. +66)
  const isInTune = detection !== null && Math.abs(detection.cents) <= IN_TUNE_THRESHOLD_CENTS;
  const isNear = detection !== null && !isInTune && Math.abs(detection.cents) <= 15;
  const isFlat = detection !== null && detection.cents < -IN_TUNE_THRESHOLD_CENTS;
  const isSharp = detection !== null && detection.cents > IN_TUNE_THRESHOLD_CENTS;

  const displayedNote = useMemo(() => {
    if (detection) {
      return formatNoteName(detection.midi, tunerSettings.notation);
    }
    if (tunerSettings.mode === 'guitar' && lockedStringNumber !== null) {
      const target = activeTuning.strings.find((s) => s.stringNumber === lockedStringNumber);
      if (target) return formatNoteName(target.midi, tunerSettings.notation);
    }
    return null;
  }, [detection, tunerSettings.notation, tunerSettings.mode, lockedStringNumber, activeTuning]);

  const statusText = useMemo(() => {
    if (!isListening) return 'Tocca “Attiva microfono” per iniziare';
    if (!detection) return 'In ascolto… suona una corda';
    if (isInTune) return 'Intonata';
    if (isFlat) {
      return tunerSettings.mode === 'guitar'
        ? 'Calante · tendi leggermente la corda'
        : 'Calante (nota bassa)';
    }
    if (isSharp) {
      return tunerSettings.mode === 'guitar'
        ? 'Crescente · allenta leggermente la corda'
        : 'Crescente (nota alta)';
    }
    return 'In ascolto…';
  }, [isListening, detection, isInTune, isFlat, isSharp, tunerSettings.mode]);

  const chromaticNoteNames =
    tunerSettings.notation === 'it' ? NOTE_NAMES_IT : NOTE_NAMES_INTL;

  return (
    <div className="space-y-5 pb-8 max-w-3xl mx-auto">
      {/* Header & Top Bar Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50">
            Accordatore
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Rilevazione microfono in tempo reale e toni di riferimento offline.
          </p>
        </div>

        {/* Quick Notation Toggle & Calibration */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Notazione note"
            className="inline-flex rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] p-0.5"
          >
            {(
              [
                {id: 'it', label: 'DO RE MI'},
                {id: 'intl', label: 'C D E'},
              ] as {id: TunerNotation; label: string}[]
            ).map(({id, label}) => (
              <button
                key={id}
                type="button"
                onClick={() => updateSettings({notation: id})}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  tunerSettings.notation === id
                    ? 'bg-teal-800 text-white dark:bg-teal-600'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* LA4 Calibration Stepper */}
          <div className="inline-flex items-center rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] p-0.5">
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  referenceA4: Math.max(432, tunerSettings.referenceA4 - 1),
                })
              }
              aria-label="Abbassa frequenza di riferimento LA4"
              className="min-h-[38px] min-w-[36px] rounded-lg flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateSettings({referenceA4: 440})}
              title="Ripristina 440 Hz"
              className="px-2 text-xs font-chords font-semibold text-stone-700 dark:text-stone-200 tabular-nums cursor-pointer"
            >
              LA4 {tunerSettings.referenceA4} Hz
            </button>
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  referenceA4: Math.min(448, tunerSettings.referenceA4 + 1),
                })
              }
              aria-label="Alza frequenza di riferimento LA4"
              className="min-h-[38px] min-w-[36px] rounded-lg flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Mode Switcher (Chitarra / Cromatico) */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-1.5">
        {(
          [
            {id: 'guitar', label: 'Chitarra (6 corde)'},
            {id: 'chromatic', label: 'Cromatico libero'},
          ] as {id: TunerMode; label: string}[]
        ).map(({id, label}) => (
          <button
            key={id}
            type="button"
            onClick={() => updateSettings({mode: id})}
            className={`min-h-[44px] rounded-xl text-sm font-medium transition-colors cursor-pointer ${
              tunerSettings.mode === id
                ? 'bg-teal-800 text-white dark:bg-teal-600 shadow-xs'
                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/70'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main Precision Gauge Card */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-7 shadow-xs">
        {/* Semicircular SVG Precision Dial */}
        <div className="relative max-w-sm mx-auto">
          <svg
            viewBox="0 0 320 176"
            className="w-full h-auto overflow-visible"
            aria-hidden="true"
          >
            {/* Background arc */}
            <path
              d="M 32 156 A 128 128 0 0 1 288 156"
              fill="none"
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* Sweet spot arc (±4 cents at top center) */}
            <path
              d="M 146 28.8 A 128 128 0 0 1 174 28.8"
              fill="none"
              className={
                isInTune
                  ? 'stroke-teal-600 dark:stroke-teal-400'
                  : 'stroke-teal-700/35 dark:stroke-teal-400/30'
              }
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* Tick marks (-50, -25, 0, +25, +50) */}
            {[-50, -25, 0, 25, 50].map((val) => {
              const deg = (val / 50) * 66;
              const rad = ((deg - 90) * Math.PI) / 180;
              const r1 = 109;
              const r2 = val === 0 ? 139 : 134;
              const x1 = 160 + Math.cos(rad) * r1;
              const y1 = 156 + Math.sin(rad) * r1;
              const x2 = 160 + Math.cos(rad) * r2;
              const y2 = 156 + Math.sin(rad) * r2;
              const lx = 160 + Math.cos(rad) * 94;
              const ly = 156 + Math.sin(rad) * 94;
              return (
                <g key={val}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    className={
                      val === 0
                        ? 'stroke-teal-800 dark:stroke-teal-300'
                        : 'stroke-stone-400 dark:stroke-stone-600'
                    }
                    strokeWidth={val === 0 ? 2.5 : 1.5}
                    strokeLinecap="round"
                  />
                  <text
                    x={lx}
                    y={ly + 4}
                    textAnchor="middle"
                    className="fill-stone-400 dark:fill-stone-500 text-[10px] font-chords"
                  >
                    {val === 0 ? '0' : val > 0 ? `+${val}` : val}
                  </text>
                </g>
              );
            })}

            {/* Flat / Sharp labels */}
            <text
              x="22"
              y="172"
              textAnchor="middle"
              className="fill-stone-500 dark:fill-stone-400 text-[12px] font-semibold"
            >
              ♭
            </text>
            <text
              x="298"
              y="172"
              textAnchor="middle"
              className="fill-stone-500 dark:fill-stone-400 text-[12px] font-semibold"
            >
              ♯
            </text>

            {/* Animated Needle */}
            <g
              style={{
                transformOrigin: '160px 156px',
                transform: `rotate(${needleAngle}deg)`,
                transition: 'transform 110ms ease-out',
              }}
            >
              <line
                x1="160"
                y1="156"
                x2="160"
                y2="34"
                className={
                  !detection
                    ? 'stroke-stone-300 dark:stroke-stone-700'
                    : isInTune
                      ? 'stroke-teal-700 dark:stroke-teal-400'
                      : isNear
                        ? 'stroke-amber-600 dark:stroke-amber-400'
                        : 'stroke-red-600 dark:stroke-red-400'
                }
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <circle
                cx="160"
                cy="156"
                r="7"
                className={
                  !detection
                    ? 'fill-stone-400 dark:fill-stone-600'
                    : isInTune
                      ? 'fill-teal-700 dark:fill-teal-400'
                      : isNear
                        ? 'fill-amber-600 dark:fill-amber-400'
                        : 'fill-red-600 dark:fill-red-400'
                }
              />
            </g>
          </svg>
        </div>

        {/* Central Note & Live Telemetry Readout */}
        <div className="text-center mt-1 space-y-1.5">
          <div className="flex items-baseline justify-center gap-1">
            <span
              className={`font-display text-5xl sm:text-6xl font-semibold tracking-tight transition-colors ${
                isInTune
                  ? 'text-teal-800 dark:text-teal-300'
                  : detection
                    ? 'text-stone-900 dark:text-stone-50'
                    : 'text-stone-300 dark:text-stone-700'
              }`}
            >
              {displayedNote ? displayedNote.name : '—'}
            </span>
            {displayedNote && (
              <span className="font-chords text-xl font-medium text-stone-500 dark:text-stone-400 tabular-nums">
                {displayedNote.octave}
              </span>
            )}
          </div>

          <p
            className={`text-sm font-medium ${
              isInTune
                ? 'text-teal-800 dark:text-teal-300'
                : isNear
                  ? 'text-amber-700 dark:text-amber-400'
                  : isFlat || isSharp
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            {statusText}
          </p>

          <p className="font-chords text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            {detection
              ? `${detection.frequency.toFixed(1)} Hz · ${
                  detection.cents > 0 ? `+${detection.cents.toFixed(0)}` : detection.cents.toFixed(0)
                } cent · rif. ${detection.targetFrequency.toFixed(1)} Hz`
              : `Riferimento LA4 = ${tunerSettings.referenceA4} Hz`}
          </p>

          {/* Subtle Signal Level Meter when active */}
          <div className="max-w-[200px] mx-auto pt-1">
            <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-teal-700/75 dark:bg-teal-400/75 transition-all duration-75"
                style={{width: `${Math.round(signalLevel * 100)}%`}}
              />
            </div>
          </div>
        </div>

        {/* Microphone Error Recovery */}
        {micError && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
            <span>{micError}</span>
          </div>
        )}

        {/* Primary Thumb-Friendly Microphone Action */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={isListening ? stopListening : () => void startListening()}
            className={`min-h-[50px] px-6 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer ${
              isListening
                ? 'bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-900 dark:text-stone-100'
                : 'bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white shadow-xs'
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="w-4 h-4" />
                Metti in pausa microfono
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                Attiva microfono
              </>
            )}
          </button>

          {playingMidi !== null && (
            <button
              type="button"
              onClick={stopTone}
              className="min-h-[50px] px-4 rounded-2xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <VolumeX className="w-4 h-4" />
              Ferma tono
            </button>
          )}
        </div>
      </section>

      {/* GUITAR MODE: Preset Selector & 6 Tactile String Controls */}
      {tunerSettings.mode === 'guitar' ? (
        <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                Corde della chitarra
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Tocca una corda per bloccarla, oppure l’icona altoparlante per ascoltare il tono di riferimento.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Scegli accordatura chitarra"
                value={tunerSettings.guitarTuningId}
                onChange={(e) => updateSettings({guitarTuningId: e.target.value})}
                className="min-h-[40px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-xs font-medium text-stone-800 dark:text-stone-200 cursor-pointer"
              >
                {GUITAR_TUNINGS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSustainedTone((v) => !v)}
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  sustainedTone
                    ? 'border-teal-800/30 bg-teal-800/10 text-teal-900 dark:border-teal-400/30 dark:bg-teal-400/15 dark:text-teal-200'
                    : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                }`}
              >
                {sustainedTone ? 'Tono continuo' : 'Tono pizzicato'}
              </button>

              {Object.keys(tunedStrings).length > 0 && (
                <button
                  type="button"
                  onClick={() => setTunedStrings({})}
                  aria-label="Azzera spunte corde accordate"
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 6 Strings Grid (6ª grave -> 1ª acuta) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {activeTuning.strings.map((s) => {
              const note = formatNoteName(s.midi, tunerSettings.notation);
              const targetHz = midiToFrequency(s.midi, tunerSettings.referenceA4);
              const isLocked = lockedStringNumber === s.stringNumber;
              const isActiveDetected = detection?.activeStringNumber === s.stringNumber;
              const isTuned = Boolean(tunedStrings[s.stringNumber]);
              const isPlaying = playingMidi === s.midi;

              return (
                <div
                  key={s.stringNumber}
                  className={`rounded-2xl border p-3 flex items-center justify-between gap-2 transition-all ${
                    isActiveDetected && isInTune
                      ? 'border-teal-600 bg-teal-50/80 dark:border-teal-400 dark:bg-teal-950/40'
                      : isLocked || isActiveDetected
                        ? 'border-teal-700/60 bg-teal-800/[0.04] dark:border-teal-400/50 dark:bg-teal-400/[0.08]'
                        : 'border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-[#0d1517]/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setLockedStringNumber((prev) =>
                        prev === s.stringNumber ? null : s.stringNumber,
                      )
                    }
                    className="flex-1 min-w-0 min-h-[46px] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 tabular-nums">
                        {s.stringNumber}ª corda
                      </span>
                      {isLocked && (
                        <Lock className="w-3 h-3 text-teal-800 dark:text-teal-300" aria-label="Bloccata" />
                      )}
                      {isTuned && (
                        <Check
                          className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400"
                          aria-label="Accordata"
                        />
                      )}
                    </div>
                    <p className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50 leading-tight mt-0.5">
                      {note.name}
                      <span className="font-chords text-xs font-normal text-stone-500 ml-0.5">
                        {note.octave}
                      </span>
                    </p>
                    <p className="font-chords text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                      {targetHz.toFixed(1)} Hz
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePlayTone(s.midi)}
                    aria-label={
                      isPlaying
                        ? `Ferma tono ${note.full}`
                        : `Ascolta tono di riferimento ${note.full}`
                    }
                    className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      isPlaying
                        ? 'bg-teal-800 text-white dark:bg-teal-500'
                        : 'bg-white dark:bg-[#131e21] border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-teal-700/50'
                    }`}
                  >
                    {isPlaying ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {lockedStringNumber !== null && (
            <div className="flex items-center justify-between rounded-xl bg-stone-50 dark:bg-[#0d1517] px-3.5 py-2.5 text-xs text-stone-600 dark:text-stone-300">
              <span>
                Rilevazione bloccata sulla <strong>{lockedStringNumber}ª corda</strong>.
              </span>
              <button
                type="button"
                onClick={() => setLockedStringNumber(null)}
                className="inline-flex items-center gap-1 font-medium text-teal-800 dark:text-teal-300 hover:underline cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Torna a rilevamento automatico
              </button>
            </div>
          )}
        </section>
      ) : (
        /* CHROMATIC MODE: 12-Note Reference Pitch Pad (Diapason / Corista) */
        <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                Toni di riferimento (Diapason cromatico)
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Tocca una nota per ascoltarne l’intonazione o dare la nota iniziale al coro.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] p-0.5">
                {([3, 4, 5] as const).map((oct) => (
                  <button
                    key={oct}
                    type="button"
                    onClick={() => setChromaticOctave(oct)}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium tabular-nums cursor-pointer ${
                      chromaticOctave === oct
                        ? 'bg-teal-800 text-white dark:bg-teal-600'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    Ott. {oct}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setSustainedTone((v) => !v)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                  sustainedTone
                    ? 'border-teal-800/30 bg-teal-800/10 text-teal-900 dark:border-teal-400/30 dark:bg-teal-400/15 dark:text-teal-200'
                    : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                }`}
              >
                {sustainedTone ? 'Continuo' : 'Pizzicato'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {chromaticNoteNames.map((label, idx) => {
              const midi = (chromaticOctave + 1) * 12 + idx;
              const freq = midiToFrequency(midi, tunerSettings.referenceA4);
              const isPlaying = playingMidi === midi;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => handlePlayTone(midi)}
                  className={`min-h-[58px] rounded-2xl border px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isPlaying
                      ? 'border-teal-700 bg-teal-800 text-white dark:bg-teal-600 dark:border-teal-500'
                      : 'border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0d1517]/50 hover:border-teal-700/40'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-sm leading-tight">
                      {label}
                      <span className="font-chords text-[11px] opacity-70 ml-0.5">
                        {chromaticOctave}
                      </span>
                    </p>
                    <p className="font-chords text-[11px] opacity-70 tabular-nums mt-0.5">
                      {freq.toFixed(1)} Hz
                    </p>
                  </div>
                  <Volume2 className="w-4 h-4 shrink-0 opacity-75" />
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
