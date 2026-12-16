// Tactical Sound Synthesizer using Web Audio API
// Master bus with DynamicsCompressor + filtered echo send + voice pooling

export interface GunshotOpts {
  distance?: number;
  pan?: number;
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private echoSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeVoices: number = 0;
  private readonly maxVoices: number = 20;

  private initCtx() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxClass) return;
      this.ctx = new AudioCtxClass();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.42;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Subtle tactical arena echo bus
      const delay = this.ctx.createDelay(0.5);
      delay.delayTime.value = 0.11;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.2;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;

      this.echoSend = this.ctx.createGain();
      this.echoSend.gain.value = 0.18;

      this.echoSend.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(this.compressor);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private getNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.noiseBuffer;
  }

  private createPanDest(pan?: number, useEcho = false): AudioNode | null {
    if (!this.ctx || !this.compressor) return null;
    if (typeof pan === 'number' && Number.isFinite(pan) && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      panner.connect(this.compressor);
      if (useEcho && this.echoSend) panner.connect(this.echoSend);
      return panner;
    }
    return this.compressor;
  }

  private trackVoice(durationSec: number) {
    this.activeVoices += 1;
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.max(40, Math.ceil(durationSec * 1000) + 30));
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 0.42, this.ctx.currentTime);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  // Play gunshot based on hero / archetype with optional spatial attenuation + stereo panning
  public playGunshot(
    heroId: string = 'assault',
    isLocalPlayer: boolean = true,
    opts: GunshotOpts = {}
  ) {
    if (this.isMuted || this.activeVoices >= this.maxVoices) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const dist = typeof opts.distance === 'number' ? Math.max(0, opts.distance) : 0;
    const distAtten = isLocalPlayer ? 1 : Math.max(0.14, 1 - dist / 1100);
    const vol = (isLocalPlayer ? 0.65 : 0.32) * distAtten;
    const dest = this.createPanDest(opts.pan, true) || this.compressor;
    const pitchJitter = 1 + (Math.random() - 0.5) * 0.06;

    if (heroId === 'sniper' || heroId === 'mirage' || heroId === 'valkyrie' || heroId === 'raven') {
      // Ọfà Ọ̀ṣọ́ọ̀sì: supersonic crack + sub punch
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920 * pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.32);

      gain.gain.setValueAtTime(vol * 1.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.37);
      this.trackVoice(0.37);

      this.playNoise(0.16, 1900, 320, vol * 0.85, dest);
    } else if (heroId === 'shotgun' || heroId === 'sparkle' || heroId === 'titan') {
      // Ibọn Ògún: heavy low chest-thump + wide scatter blast
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210 * pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.24);

      gain.gain.setValueAtTime(vol * 1.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.27);
      this.trackVoice(0.27);

      this.playNoise(0.21, 950, 140, vol * 1.0, dest);
    } else if (heroId === 'marksman' || heroId === 'bastion') {
      // Ìjì Ọya: sharp marksman snap
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(540 * pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(85, t + 0.16);

      gain.gain.setValueAtTime(vol * 0.85, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.19);
      this.trackVoice(0.19);

      this.playNoise(0.09, 2200, 500, vol * 0.6, dest);
    } else if (heroId === 'firefly') {
      // Plasma cannon sweep
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480 * pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(90, t + 0.22);

      gain.gain.setValueAtTime(vol * 0.9, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.25);
      this.trackVoice(0.25);
    } else {
      // Àrá Ṣàngó / Assault carbine
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340 * pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(78, t + 0.1);

      gain.gain.setValueAtTime(vol * 0.72, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.12);
      this.trackVoice(0.12);

      this.playNoise(0.06, 1850, 580, vol * 0.45, dest);
    }
  }

  private playNoise(
    duration: number,
    startFreq: number,
    endFreq: number,
    vol: number,
    dest?: AudioNode
  ) {
    if (!this.ctx || !this.compressor) return;
    const buf = this.getNoiseBuffer();
    if (!buf) return;

    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(startFreq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(50, endFreq), t + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest || this.compressor);

    noise.start(t);
    noise.stop(t + duration + 0.01);
  }

  // Hit impact
  public playHit(isArmor: boolean) {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = isArmor ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isArmor ? 660 : 220, t);
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.08);

    gain.gain.setValueAtTime(0.36, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playHitmarker(kind: 'hit' | 'crit' | 'kill' = 'hit') {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = kind === 'hit' ? 'triangle' : 'sine';
    const f0 = kind === 'kill' ? 1480 : kind === 'crit' ? 1240 : 880;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(kind === 'kill' ? 620 : 480, t + 0.065);

    gain.gain.setValueAtTime(kind === 'hit' ? 0.18 : 0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  public playHeadshot() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    [1318.5, 1975.5].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.025);
      gain.gain.setValueAtTime(0.28, t + idx * 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.025 + 0.16);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(t + idx * 0.025);
      osc.stop(t + idx * 0.025 + 0.17);
    });
  }

  public playShieldBreak() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1120, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.28);

    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.31);
    this.playNoise(0.18, 3200, 600, 0.35);
  }

  // Reload sound scaled by weapon archetype
  public playReload(heroId: string = 'assault') {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const pitchScale =
      heroId === 'shotgun' || heroId === 'titan' ? 0.78 : heroId === 'sniper' ? 1.12 : 1;

    const osc1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    osc1.frequency.setValueAtTime(900 * pitchScale, t);
    osc1.frequency.exponentialRampToValueAtTime(400 * pitchScale, t + 0.06);
    g1.gain.setValueAtTime(0.28, t);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc1.connect(g1);
    g1.connect(this.compressor);
    osc1.start(t);
    osc1.stop(t + 0.07);

    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.frequency.setValueAtTime(520 * pitchScale, t + 0.25);
    osc2.frequency.exponentialRampToValueAtTime(1120 * pitchScale, t + 0.32);
    g2.gain.setValueAtTime(0.32, t + 0.25);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc2.connect(g2);
    g2.connect(this.compressor);
    osc2.start(t + 0.25);
    osc2.stop(t + 0.33);
  }

  // Footstep scuff
  public playFootstep(isSprint: boolean = false) {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.05);

    gain.gain.setValueAtTime(isSprint ? 0.14 : 0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  // Pickup acquired
  public playPickup() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, t);
    osc.frequency.setValueAtTime(659.25, t + 0.06);
    osc.frequency.setValueAtTime(783.99, t + 0.12);

    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  // Ability activated
  public playAbility() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.exponentialRampToValueAtTime(950, t + 0.2);

    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  // Kill notification
  public playKill() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.055);
      gain.gain.setValueAtTime(0.34, t + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.15);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(t + idx * 0.055);
      osc.stop(t + idx * 0.055 + 0.16);
    });
  }

  // Rank-up promotion chord
  public playRankUp(tier: number = 1) {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const base = 392 + Math.min(8, Math.max(1, tier)) * 22;
    [base, base * 1.25, base * 1.5, base * 2].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.09);
      gain.gain.setValueAtTime(0.36, t + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.09 + 0.5);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(t + idx * 0.09);
      osc.stop(t + idx * 0.09 + 0.52);
    });
  }

  // Tactical Announcer Voice Synthesizer
  public speakAnnouncer(phrase: string) {
    if (this.isMuted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(phrase);
      utterance.pitch = 0.82;
      utterance.rate = 1.08;
      utterance.volume = 0.9;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find(
          (v) =>
            v.lang.startsWith('en') &&
            (v.name.includes('David') ||
              v.name.includes('Mark') ||
              v.name.includes('George') ||
              v.name.includes('Male') ||
              v.name.includes('Natural'))
        ) || voices.find((v) => v.lang.startsWith('en'));

      if (preferred) {
        utterance.voice = preferred;
      }

      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors gracefully
    }
  }

  // Killstreak & Callout Fanfare Synthesizer
  public playStreak(streakType: string) {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const dest = this.echoSend ? this.compressor : this.compressor;

    const playSubImpact = (freq = 80, decay = 0.45) => {
      if (!this.ctx || !this.compressor) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + decay);
      gain.gain.setValueAtTime(0.65, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + decay + 0.01);
    };

    if (streakType === 'headshot') {
      this.playHeadshot();
    } else if (streakType === 'clutch') {
      playSubImpact(95, 0.4);
      [523.25, 659.25, 987.77].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + i * 0.065);
        gain.gain.setValueAtTime(0.42, t + i * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.065 + 0.25);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.065);
        osc.stop(t + i * 0.065 + 0.26);
      });
    } else if (streakType === 'double_kill') {
      playSubImpact(90, 0.35);
      [293.66, 440, 587.33].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t + i * 0.08);
        gain.gain.setValueAtTime(0.4, t + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.22);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.08);
        osc.stop(t + i * 0.08 + 0.23);
      });
    } else if (streakType === 'triple_kill') {
      playSubImpact(100, 0.45);
      [329.63, 440, 554.37, 659.25].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t + i * 0.07);
        gain.gain.setValueAtTime(0.44, t + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.3);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.07);
        osc.stop(t + i * 0.07 + 0.31);
      });
    } else if (streakType === 'quad_kill') {
      playSubImpact(110, 0.5);
      [369.99, 440, 554.37, 739.99, 880].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(f, t + i * 0.06);
        gain.gain.setValueAtTime(0.45, t + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.35);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.06);
        osc.stop(t + i * 0.06 + 0.36);
      });
      this.playNoise(0.2, 1400, 400, 0.45);
    } else if (streakType === 'mega_kill' || streakType === 'godlike') {
      playSubImpact(130, 0.65);
      [293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t + i * 0.05);
        gain.gain.setValueAtTime(0.42, t + i * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.4);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.05);
        osc.stop(t + i * 0.05 + 0.41);
      });
      this.playNoise(0.25, 2000, 200, 0.5);
    } else if (streakType === 'rampage' || streakType === 'unstoppable') {
      playSubImpact(120, 0.55);
      [220, 277.18, 329.63, 440].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t + i * 0.08);
        osc.frequency.linearRampToValueAtTime(f * 1.5, t + i * 0.08 + 0.35);
        gain.gain.setValueAtTime(0.4, t + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.4);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.08);
        osc.stop(t + i * 0.08 + 0.41);
      });
    } else if (streakType === 'killing_spree' || streakType === 'dominating') {
      playSubImpact(100, 0.45);
      [196, 246.94, 293.66, 392].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + i * 0.09);
        gain.gain.setValueAtTime(0.44, t + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.35);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.09);
        osc.stop(t + i * 0.09 + 0.36);
      });
    } else if (streakType === 'shutdown') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(900, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.45);
      gain.gain.setValueAtTime(0.55, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.51);
      this.playNoise(0.2, 2500, 100, 0.42);
    } else {
      playSubImpact(85, 0.4);
      [330, 392, 493.88].forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + i * 0.08);
        gain.gain.setValueAtTime(0.38, t + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.25);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t + i * 0.08);
        osc.stop(t + i * 0.08 + 0.26);
      });
    }
  }

  public playBountyAlert() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    [0, 0.22, 0.44].forEach((offset) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(587.33, t + offset);
      osc.frequency.exponentialRampToValueAtTime(880, t + offset + 0.16);
      gain.gain.setValueAtTime(0.4, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.2);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(t + offset);
      osc.stop(t + offset + 0.21);
    });
  }

  public playBountyClaimed() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.1);
      gain.gain.setValueAtTime(0.45, t + idx * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.1 + 0.6);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(t + idx * 0.1);
      osc.stop(t + idx * 0.1 + 0.62);
    });
  }

  public playTeleport() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(1400, t + 0.55);

    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.44, t + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.72);

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(160, t + 0.35);
    sub.frequency.exponentialRampToValueAtTime(35, t + 0.75);

    subGain.gain.setValueAtTime(0.52, t + 0.35);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);

    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(t + 0.35);
    sub.stop(t + 0.86);
  }

  public playIntruderAlert() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    [0, 0.3, 0.6].forEach((offset) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, t + offset);
      osc.frequency.exponentialRampToValueAtTime(330, t + offset + 0.22);

      gain.gain.setValueAtTime(0.48, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.26);

      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(t + offset);
      osc.stop(t + offset + 0.27);
    });
  }

  public playDeath() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.45);

    gain.gain.setValueAtTime(0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.52);
  }

  /** Metallic plasma deflection chime when hitting an active directional shield. */
  public playShieldHit() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.11);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1780, t);
    osc2.frequency.exponentialRampToValueAtTime(860, t + 0.08);

    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.compressor);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.14);
    osc2.stop(t + 0.14);
  }

  /** Crisp rising chime for post-match XP bar & line reveals. */
  public playXpTick(step = 0) {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const freq = Math.min(1320, 520 + Math.max(0, step) * 48);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, t + 0.05);

    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  /** Ascending arpeggio when player levels up post-match. */
  public playLevelUp() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = t + i * 0.075;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.28, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  /** Bright chime when a skin or trail unlocks. */
  public playUnlock() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx || !this.compressor) return;

    const t = this.ctx.currentTime;
    const notes = [659.25, 880, 1174.66];
    notes.forEach((freq, i) => {
      const start = t + i * 0.06;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.24, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }
}

export const sounds = new SoundManager();
