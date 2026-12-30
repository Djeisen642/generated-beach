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
    // Brown noise via leaky integrator.
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
  }
  return buf;
}

export function createOceanAudio(config: BeachConfig): OceanAudio {
  let ctx: AudioContext | null = null;
  let state: AudioState = 'muted';
  let masterGain: GainNode | null = null;
  let surfSource: AudioBufferSourceNode | null = null;
  let breezeSource: AudioBufferSourceNode | null = null;
  let surfLowpass: BiquadFilterNode | null = null;
  let surfGain: GainNode | null = null;
  let breezeGain: GainNode | null = null;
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

    // Surf channel.
    surfLowpass = ctx.createBiquadFilter();
    surfLowpass.type = 'lowpass';
    surfLowpass.frequency.value = AUDIO_CONFIG.surfLowpassMinHz;
    surfLowpass.Q.value = 0.8;

    const surfBandpass = ctx.createBiquadFilter();
    surfBandpass.type = 'bandpass';
    surfBandpass.frequency.value = AUDIO_CONFIG.surfBandpassCenterHz;
    surfBandpass.Q.value = AUDIO_CONFIG.surfBandpassQ;

    surfGain = ctx.createGain();
    surfGain.gain.value = AUDIO_CONFIG.surfRumbleBaseGain * gainScale;

    surfSource = ctx.createBufferSource();
    surfSource.buffer = noiseBuf;
    surfSource.loop = true;
    surfSource.connect(surfLowpass);
    surfLowpass.connect(surfBandpass);
    surfBandpass.connect(surfGain);
    surfGain.connect(masterGain);
    surfSource.start();

    // Breeze channel.
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = AUDIO_CONFIG.breezeFilterHz;
    breezeFilter.Q.value = AUDIO_CONFIG.breezeFilterQ;

    breezeGain = ctx.createGain();
    breezeGain.gain.value = AUDIO_CONFIG.breezeBaseGain * gainScale;

    breezeSource = ctx.createBufferSource();
    breezeSource.buffer = noiseBuf;
    breezeSource.loop = true;
    breezeSource.playbackRate.value = 0.9;
    breezeSource.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(masterGain);
    breezeSource.start();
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
    if (state !== 'active' || !ctx || !surfLowpass || !surfGain || !breezeGain) return;

    const now = ctx.currentTime;
    const smooth = AUDIO_CONFIG.gainSmoothingSeconds;

    const lpFreq = AUDIO_CONFIG.surfLowpassMinHz +
      frame.breakerEnergy * (AUDIO_CONFIG.surfLowpassMaxHz - AUDIO_CONFIG.surfLowpassMinHz);
    surfLowpass.frequency.setTargetAtTime(lpFreq, now, smooth);

    const rumble = AUDIO_CONFIG.surfRumbleBaseGain +
      frame.swellEnergy * (AUDIO_CONFIG.surfRumblePeakGain - AUDIO_CONFIG.surfRumbleBaseGain);
    surfGain.gain.setTargetAtTime(rumble * gainScale, now, smooth);

    const breeze = AUDIO_CONFIG.breezeBaseGain + frame.breezeGust * AUDIO_CONFIG.breezeGustGain;
    breezeGain.gain.setTargetAtTime(breeze * gainScale, now, smooth);
  };

  return {
    getState: () => state,
    toggle,
    update,
    dispose: () => {
      surfSource?.stop();
      breezeSource?.stop();
      void ctx?.close();
    },
  };
}
