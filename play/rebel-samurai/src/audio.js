import { clamp } from './math.js';
import { createDrawSound } from './scabbard-audio.js';

const musicLevel = .32;
const preferenceKey = 'rebel-samurai.audio.';

function readAudioPreference(channel) {
  try { return globalThis.localStorage?.getItem(preferenceKey + channel) !== 'off'; }
  catch { return true; }
}

function saveAudioPreference(channel, on) {
  try { globalThis.localStorage?.setItem(preferenceKey + channel, on ? 'on' : 'off'); }
  catch { /* The in-memory setting still applies for this session. */ }
}

// Each entry holds two separate performances by the same voice actor.
// The articulation values are used only while a recording is unavailable.
const enemyReactions = [
  { light:'pain-enemy-light', strong:'pain-enemy-strong', pitch:112, length:.28, vowel:[650,1220,2500], breath:.07 },
  { light:'pain-enemy-light-2', strong:'pain-enemy-strong-2', pitch:96, length:.21, vowel:[410,900,2250], breath:.05 },
  { light:'pain-enemy-light-3', strong:'pain-enemy-strong-3', pitch:124, length:.31, vowel:[490,1660,2550], breath:.18 },
  { light:'pain-enemy-light-4', strong:'pain-enemy-strong-4', pitch:105, length:.24, vowel:[550,1020,2100], breath:.10 },
];

// Local CC0 voice recordings; procedural sword air and bright metal resonances.
export class SwordAudio {
  recentEnemyReactions = [];
  paused = false;
  musicOn = readAudioPreference('music');
  muted = !readAudioPreference('effects');
  unlockRequested = false;
  musicLoad = null;
  drawSources = new Map();
  constructor() { this.context=null;this.enabled=false;this.cooldowns=new Map();this.air=new Map();this.samples=new Map();this.samplePromise=null;this.voicing=new Map();this.stats={swooshes:0,clangs:0,hits:0,pains:0,deaths:0,recordedVoices:0}; }
  async unlock() {
    this.unlockRequested = true;
    if(this.paused || (this.muted && !this.musicOn))return;
    try {
      if(!this.context) {
        const Audio=window.AudioContext||window.webkitAudioContext;
        if(!Audio)return;
        this.context=new Audio();this.master=this.context.createGain();this.master.gain.value=.3;
        const compressor=this.context.createDynamicsCompressor();compressor.threshold.value=-16;compressor.ratio.value=5;
        this.master.connect(compressor);compressor.connect(this.context.destination);
        this.effectsGain = this.context.createGain();
        this.effectsGain.gain.value = this.muted ? 0 : 1;
        this.effectsGain.connect(this.master);
        this.musicGain=this.context.createGain();
        this.musicGain.gain.value=this.musicOn ? musicLevel : 0;
        this.musicGain.connect(this.master);
        this.noise=this.context.createBuffer(1,this.context.sampleRate*.8,this.context.sampleRate);
        const data=this.noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        this.loadVoices();
        if(this.musicOn)this.loadMusic();
      }
      await this.syncContext();
    } catch { this.enabled=false; }
  }
  async syncContext() {
    const context = this.context;
    const pausing = this.paused;
    try {
      if (pausing) await context.suspend();
      else await context.resume();
    } catch { /* A new user gesture can retry a blocked context. */ }
    this.enabled = !this.paused && context.state === 'running';
    // A fast Resume can arrive before the browser finishes suspending.
    if (pausing !== this.paused && context.state === (this.paused ? 'running' : 'suspended')) {
      return this.syncContext();
    }
  }
  setChannelGain(channel, level) {
    if (!channel) return;
    const t = this.context.currentTime;
    channel.gain.cancelScheduledValues(t);
    if (this.paused || this.context.state !== 'running') channel.gain.setValueAtTime(level, t);
    else channel.gain.setTargetAtTime(level, t, .015);
  }
  toggle() {
    this.muted = !this.muted;
    saveAudioPreference('effects', !this.muted);
    this.setChannelGain(this.effectsGain, this.muted ? 0 : 1);
    if (this.muted) this.silenceAir();
    this.unlock();
  }
  setPaused(value) {
    if(this.paused===value)return;
    this.paused=value;
    if (value) {
      this.enabled = false;
      if (this.context) this.syncContext();
    } else if (this.unlockRequested) this.unlock();
  }
  setMusicOn(value) {
    this.musicOn=value;
    saveAudioPreference('music', value);
    this.setChannelGain(this.musicGain, value ? musicLevel : 0);
    if(value && this.musicGain)this.loadMusic();
    this.unlock();
  }
  loadMusic() {
    if(this.musicLoad)return this.musicLoad;
    this.musicLoad=(async()=>{
      const response=await fetch(new URL('../assets/audio/sakura-shamisen.mp3',import.meta.url));
      if(!response.ok)throw new Error('Music asset '+response.status);
      const buffer=await this.context.decodeAudioData(await response.arrayBuffer());
      const source=this.context.createBufferSource();
      source.buffer=buffer;source.loop=true;source.connect(this.musicGain);source.start();
      return source;
    })().catch(()=>{this.musicLoad=null;});
    return this.musicLoad;
  }
  loadVoices() {
    if(this.samplePromise)return this.samplePromise;
    const names=['pain-player-light','pain-player-strong','death-player','death-enemy',
      ...enemyReactions.flatMap(take=>[take.light,take.strong])];
    this.samplePromise=Promise.allSettled(names.map(async name=>{
      const response=await fetch(new URL('../assets/audio/'+name+'.wav',import.meta.url));
      if(!response.ok)throw new Error('Voice asset '+response.status);
      this.samples.set(name,await this.context.decodeAudioData(await response.arrayBuffer()));
    }));return this.samplePromise;
  }
  silenceAir(who) {
    if(!this.context)return;
    for(const [id,air] of this.air){
      if(who===undefined||who===id){this.setChannelGain(air.gain, 0);air.moving=false;}
    }
  }
  ready(key,seconds) {
    if(!this.enabled||this.muted||this.paused)return false;
    const time=this.context.currentTime;if(time<(this.cooldowns.get(key)||0))return false;
    this.cooldowns.set(key,time+seconds);return true;
  }
  bus(pan=0) {const p=this.context.createStereoPanner();p.pan.value=clamp(pan,-.8,.8);p.connect(this.effectsGain ?? this.master);return p;}
  updateDraw(who, elapsed, duration, speed) {
    const active = this.drawSources.get(who);
    if (elapsed < 0 || elapsed >= duration) {
      if (active) this.stopDraw(who);
      return;
    }
    if (!this.enabled || this.muted || this.paused) return;
    const c = this.context;
    this.drawBuffer ??= createDrawSound(c);
    const rate = speed * this.drawBuffer.duration / duration;
    if (active) {
      active.source.playbackRate.value = rate;
      return;
    }
    const source = c.createBufferSource(), gain = c.createGain();
    const enemy = who !== 'player', out = this.bus(enemy ? .23 : -.16);
    source.buffer = this.drawBuffer;
    source.playbackRate.value = rate;
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.linearRampToValueAtTime(enemy ? .65 : .92, c.currentTime + .006);
    source.connect(gain); gain.connect(out);
    source.onended = () => { source.disconnect(); gain.disconnect(); out.disconnect(); };
    this.drawSources.set(who, { source, gain });
    source.start(c.currentTime, elapsed / duration * this.drawBuffer.duration);
  }
  stopDraw(who) {
    const voice = this.drawSources.get(who);
    if (!voice) return;
    this.drawSources.delete(who);
    const now = this.context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, .003);
    voice.source.stop(now + .013);
  }
  swoosh(speed,who='player',pan=0) {
    if(!this.enabled||this.muted||this.paused)return;
    const c=this.context,t=c.currentTime;
    if(!this.air.has(who)) {
      const source=c.createBufferSource();source.buffer=this.noise;source.loop=true;
      const high=c.createBiquadFilter();high.type='highpass';high.frequency.value=650;
      const broad=c.createBiquadFilter();broad.type='bandpass';broad.Q.value=.75;
      const whistle=c.createBiquadFilter();whistle.type='bandpass';whistle.Q.value=5;
      const whistleGain=c.createGain();whistleGain.gain.value=.22;
      const gain=c.createGain();gain.gain.value=0;const out=this.bus(pan);
      source.connect(high);high.connect(broad);broad.connect(gain);high.connect(whistle);whistle.connect(whistleGain);whistleGain.connect(gain);gain.connect(out);source.start();
      this.air.set(who,{source,broad,whistle,gain,out,moving:false,lastUpdate:-1});
    }
    const air=this.air.get(who);if(t-air.lastUpdate<.007)return;air.lastUpdate=t;
    const power=clamp((speed-.65)/14,0,1);
    const level=Math.pow(power,1.7)*.46;
    air.gain.gain.cancelAndHoldAtTime(t);air.gain.gain.setTargetAtTime(level,t,level>air.gain.gain.value?.012:.032);
    air.broad.frequency.setTargetAtTime(1100+speed*65,t,.025);air.whistle.frequency.setTargetAtTime(1800+speed*80,t,.025);
    if(speed>1.1&&!air.moving){air.moving=true;this.stats.swooshes++;}else if(speed<.55)air.moving=false;
  }
  clang(power=1,pan=0) {
    if(!this.ready('clang',.095))return;
    const strength=Math.sqrt(clamp(power/1.6,0,1));
    const c=this.context,t=c.currentTime,out=this.bus(pan),base=1570+Math.random()*120,volume=1.55+2.26*strength;
    const high=c.createBiquadFilter();high.type='highpass';high.frequency.value=720;high.connect(out);
    [1,1.49,2.27,3.03,4.11,5.43].forEach((ratio,i)=>{
      const oscillator=c.createOscillator(),gain=c.createGain(),decay=[.48,.82,.52,.36,.23,.15][i]*(.62+.38*strength);oscillator.type='sine';oscillator.frequency.setValueAtTime(base*ratio,t);oscillator.frequency.exponentialRampToValueAtTime(base*ratio*.998,t+decay);
      gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(volume*[.13,.115,.075,.045,.028,.016][i],t+.0015);gain.gain.exponentialRampToValueAtTime(.0001,t+decay);
      oscillator.connect(gain);gain.connect(high);oscillator.start(t);oscillator.stop(t+decay+.02);
      if(i===1)oscillator.onended=()=>{high.disconnect();out.disconnect();};
    });
    const click=c.createBufferSource(),clickFilter=c.createBiquadFilter(),clickGain=c.createGain();click.buffer=this.noise;clickFilter.type='highpass';clickFilter.frequency.value=3200;
    clickGain.gain.setValueAtTime(.22*volume,t);clickGain.gain.exponentialRampToValueAtTime(.0001,t+.023);
    click.connect(clickFilter);clickFilter.connect(clickGain);clickGain.connect(high);click.start(t);click.stop(t+.028);
    this.stats.clangs++;
  }
  hit(power=1,pan=0) {
    if(!this.ready('hit',.06))return;
    const c=this.context,t=c.currentTime,out=this.bus(pan),source=c.createBufferSource();source.buffer=this.noise;
    const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=700+power*400;
    const gain=c.createGain();gain.gain.setValueAtTime(.16+Math.min(.28,power*.08),t);gain.gain.exponentialRampToValueAtTime(.001,t+.14);
    source.connect(filter);filter.connect(gain);gain.connect(out);source.start(t);source.stop(t+.16);source.onended=()=>out.disconnect();this.stats.hits++;
  }
  chooseEnemyReaction(tier) {
    const decoded = enemyReactions.filter(take => this.samples.has(take[tier]));
    const pool = decoded.length ? decoded : enemyReactions;
    // A partially loaded bank can have fewer than three usable takes.
    let choices = pool.filter(take => !this.recentEnemyReactions.includes(take));
    if (!choices.length) choices = pool.filter(take => take !== this.recentEnemyReactions.at(-1));
    if (!choices.length) choices = pool;
    const take = choices[Math.floor(Math.random() * choices.length)];
    this.recentEnemyReactions.push(take);
    if (this.recentEnemyReactions.length > 2) this.recentEnemyReactions.shift();
    return take;
  }
  vocal(power=1,dying=false,who='enemy') {
    const enemyWound = !dying && who === 'enemy';
    const interval = dying ? .8 : enemyWound ? .40 + clamp(power, 0, 1.5) * .08 : .34;
    if(!this.ready((dying?'dying-':'pain-')+who,interval))return;
    const quietDeath = dying && who === 'player';
    const tier = power > (enemyWound ? .70 : .30) ? 'strong' : 'light';
    const reaction = enemyWound ? this.chooseEnemyReaction(tier) : null;
    const sampleName = dying ? 'death-'+who : reaction?.[tier] ?? 'pain-'+who+'-'+tier;
    const sample = this.samples.get(sampleName);
    if(sample) {
      const c=this.context,t=c.currentTime,source=c.createBufferSource(),gain=c.createGain(),out=this.bus(who==='player'?-.18:.22);
      const old=this.voicing.get(who);if(old){old.gain.gain.cancelAndHoldAtTime(t);old.gain.gain.setTargetAtTime(0,t,.012);old.source.stop(t+.055);}
      source.buffer = sample;
      source.playbackRate.value = quietDeath ? .91 : .97 + Math.random() * .06;
      const duration = sample.duration / source.playbackRate.value;
      const level = dying ? (quietDeath ? .52 : 1.05) : .45 + Math.min(.65, power * .45);
      gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(level,t+.008);gain.gain.setValueAtTime(level,t+Math.max(.01,duration-.07));gain.gain.linearRampToValueAtTime(0,t+duration);
      source.connect(gain);gain.connect(out);source.start(t);source.stop(t+duration+.01);
      const voice={source,gain};this.voicing.set(who,voice);source.onended=()=>{out.disconnect();if(this.voicing.get(who)===voice)this.voicing.delete(who);};
      this.stats.recordedVoices++;if(dying)this.stats.deaths++;else this.stats.pains++;return;
    }
    const c = this.context, t = c.currentTime;
    const d = dying ? (quietDeath ? .52 : .82) : (reaction?.length??.25) + clamp(power,0,1.5) * .085;
    const out=this.bus(who==='player'?-.18:.22),envelope=c.createGain();envelope.connect(out);
    envelope.gain.setValueAtTime(.0001,t);
    const peak = dying ? (quietDeath ? .13 : .34) : .23 + Math.min(.10,power*.06);
    envelope.gain.exponentialRampToValueAtTime(peak, t + (quietDeath ? .055 : .024));
    envelope.gain.exponentialRampToValueAtTime(quietDeath ? .045 : dying ? .19 : .14, t+d*.35);
    envelope.gain.exponentialRampToValueAtTime(.0001,t+d);
    const pitch=(quietDeath?103:who==='player'?131:reaction?.pitch??111)*(1+(Math.random()-.5)*.10);
    const throat=c.createOscillator();throat.type=quietDeath?'triangle':'sawtooth';
    throat.frequency.setValueAtTime(pitch*(dying?1.1:1.18),t);
    throat.frequency.exponentialRampToValueAtTime(pitch*(dying?.62:.83),t+d);
    const flutter=c.createOscillator(),flutterGain=c.createGain();flutter.frequency.value=27+Math.random()*10;flutterGain.gain.value=pitch*.027;flutter.connect(flutterGain);flutterGain.connect(throat.frequency);
    // Parallel vocal formants turn the glottal pulse into a short breathy "ah/uh".
    const formants=dying?[520,1040,2250]:reaction?.vowel??[650,1220,2500];
    formants.forEach((frequency,i)=>{
      const filter=c.createBiquadFilter(),gain=c.createGain();filter.type='bandpass';filter.Q.value=[5.5,8,10][i];
      filter.frequency.setValueAtTime(frequency,t);filter.frequency.linearRampToValueAtTime(frequency*(dying?.76:.89),t+d);
      gain.gain.value=[.68,.35,.15][i];throat.connect(filter);filter.connect(gain);gain.connect(envelope);
    });
    const breath=c.createBufferSource();breath.buffer=this.noise;breath.loop=true;
    const air=c.createBiquadFilter(),airGain=c.createGain();air.type='bandpass';air.frequency.value=dying?700:1150;air.Q.value=.65;
    airGain.gain.setValueAtTime(.035,t);airGain.gain.linearRampToValueAtTime(dying?.14:reaction?.breath??.07,t+d*.65);airGain.gain.linearRampToValueAtTime(0,t+d);
    breath.connect(air);air.connect(airGain);airGain.connect(envelope);
    throat.start(t);flutter.start(t);breath.start(t);throat.stop(t+d);flutter.stop(t+d);breath.stop(t+d);
    throat.onended=()=>{out.disconnect();envelope.disconnect();};
    if(dying)this.stats.deaths++;else this.stats.pains++;
  }
  pain(power=1,who='enemy') {this.vocal(power,false,who);}
  death(who='enemy') {this.vocal(1,true,who);}
}
