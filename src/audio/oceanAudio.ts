import { AUDIO_CONFIG } from '../constants';
import type { BeachConfig, WaveAudioFrame, AudioState } from '../types';

export interface OceanAudio {
  readonly getState: () => AudioState;
  readonly toggle: () => void;
  readonly update: (frame: WaveAudioFrame) => void;
  readonly dispose: () => void;
}

function generateNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buf;
}

export function createOceanAudio(config: BeachConfig): OceanAudio {
  let ctx: AudioContext | null = null;
  let state: AudioState = 'muted';
  let masterGain: GainNode | null = null;
  let surfSource: AudioBufferSourceNode | null = null;
  let surfLowpass: BiquadFilterNode | null = null;
  let surfFizzFilter: BiquadFilterNode | null = null;
  let surfGain: GainNode | null = null;
  let surfFizzGain: GainNode | null = null;
  let initialized = false;
  const gainScale = config.wavePreset.audioGainScale;

  function init() {
    if (initialized) return;
    initialized = true;

    try {
      ctx = new AudioContext();
    } catch {
      state = 'unsupported';
      return;
    }

    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

    const noiseBuf = generateNoise(ctx, AUDIO_CONFIG.noiseDurationSeconds);

    // The low, filtered layer carries the body of the surf.
    surfLowpass = ctx.createBiquadFilter();
    surfLowpass.type = 'lowpass';
    surfLowpass.frequency.value = AUDIO_CONFIG.surfLowpassMinHz;
    surfLowpass.Q.value = 0.55;

    surfGain = ctx.createGain();
    surfGain.gain.value = AUDIO_CONFIG.surfRumbleBaseGain * gainScale;

    surfSource = ctx.createBufferSource();
    surfSource.buffer = noiseBuf;
    surfSource.loop = true;
    surfSource.connect(surfLowpass);
    surfLowpass.connect(surfGain);
    surfGain.connect(masterGain);

    // A separate, quiet high-frequency layer adds foam only as waves break.
    surfFizzFilter = ctx.createBiquadFilter();
    surfFizzFilter.type = 'bandpass';
    surfFizzFilter.frequency.value = AUDIO_CONFIG.surfBandpassCenterHz;
    surfFizzFilter.Q.value = AUDIO_CONFIG.surfBandpassQ;

    surfFizzGain = ctx.createGain();
    surfFizzGain.gain.value = AUDIO_CONFIG.surfFizzBaseGain * gainScale;

    surfSource.connect(surfFizzFilter);
    surfFizzFilter.connect(surfFizzGain);
    surfFizzGain.connect(masterGain);
    surfSource.start();
  }

  const toggle = () => {
    if (state === 'unsupported') return;
    init();
    if (!ctx || !masterGain) return;

    if (ctx.state === 'suspended') void ctx.resume();

    if (state === 'muted') {
      state = 'active';
      masterGain.gain.setTargetAtTime(
        AUDIO_CONFIG.masterGain,
        ctx.currentTime,
        AUDIO_CONFIG.toggleRampSeconds,
      );
    } else {
      state = 'muted';
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, AUDIO_CONFIG.toggleRampSeconds);
    }
  };

  const update = (frame: WaveAudioFrame) => {
    if (
      state !== 'active' ||
      !ctx ||
      !surfLowpass ||
      !surfFizzFilter ||
      !surfGain ||
      !surfFizzGain
    ) return;

    const now = ctx.currentTime;
    const smooth = AUDIO_CONFIG.gainSmoothingSeconds;

    const swellStrength = frame.waveStrength * frame.swellEnergy;
    const lpFreq = AUDIO_CONFIG.surfLowpassMinHz +
      swellStrength * (AUDIO_CONFIG.surfLowpassMaxHz - AUDIO_CONFIG.surfLowpassMinHz);
    surfLowpass.frequency.setTargetAtTime(lpFreq, now, smooth);

    const rumble = AUDIO_CONFIG.surfRumbleBaseGain +
      swellStrength * (AUDIO_CONFIG.surfRumblePeakGain - AUDIO_CONFIG.surfRumbleBaseGain);
    surfGain.gain.setTargetAtTime(rumble * gainScale, now, smooth);

    const breakStrength = frame.waveStrength * frame.breakerEnergy;
    const fizzFrequency = AUDIO_CONFIG.surfBandpassCenterHz +
      breakStrength * (AUDIO_CONFIG.surfBandpassMaxHz - AUDIO_CONFIG.surfBandpassCenterHz);
    surfFizzFilter.frequency.setTargetAtTime(fizzFrequency, now, smooth);

    const fizz = AUDIO_CONFIG.surfFizzBaseGain +
      breakStrength * (AUDIO_CONFIG.surfFizzPeakGain - AUDIO_CONFIG.surfFizzBaseGain);
    surfFizzGain.gain.setTargetAtTime(fizz * gainScale, now, smooth);
  };

  return {
    getState: () => state,
    toggle,
    update,
    dispose: () => {
      surfSource?.stop();
      void ctx?.close();
    },
  };
}
