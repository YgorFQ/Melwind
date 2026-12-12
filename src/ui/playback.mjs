/** Return a randomized copy with Fisher–Yates, preserving the caller's queue. */
export function shuffled(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export class Playback {
  /** Wire the HTML audio element to queue controls and renderer callbacks. */
  constructor(audio, { changed, time, error }) {
    this.audio = audio;
    this.changed = changed;
    this.onError = error;
    this.queue = [];
    this.order = [];
    this.cursor = -1;
    this.repeat = 'off';
    this.shuffle = false;
    for (const event of ['timeupdate', 'durationchange', 'loadedmetadata']) audio.addEventListener(event, time);
    for (const event of ['play', 'pause', 'volumechange']) audio.addEventListener(event, changed);
    audio.addEventListener('ended', () => this.next(true));
    audio.addEventListener('error', () => {
      if (this.id !== null) {
        error('Não foi possível reproduzir esta faixa. Confira o formato e se o arquivo está disponível.');
        changed();
      }
    });
  }

  /** Return the current track ID, if a track is loaded. */
  get id() { return this.order[this.cursor] ?? null; }

  /** Return the queued IDs scheduled after the current track. */
  get upcoming() { return this.order.slice(this.cursor + 1); }

  /** Replace the queue and begin playback from the requested track. */
  start(ids, id) {
    if (!ids.length || !ids.includes(id)) return;
    this.queue = [...ids];
    this.order = this.shuffle ? [id, ...shuffled(ids.filter(item => item !== id))] : [...ids];
    this.cursor = this.order.indexOf(id);
    this.load();
  }

  /** Load the audio for the current queue cursor and request playback. */
  load() {
    if (this.id === null) return;
    this.audio.src = 'melwind://audio/' + this.id;
    this.play();
    this.changed();
  }

  /** Start or resume the current source, ignoring superseded playback requests. */
  play() {
    this.audio.play().catch(error => {
      if (error.name !== 'AbortError' && error.name !== 'NotSupportedError') this.onError('A reprodução não pôde iniciar.');
    });
  }

  /** Pause or resume the current source. */
  toggle() {
    if (this.id === null) return;
    if (this.audio.paused) this.play();
    else this.audio.pause();
  }

  /** Navigate forward, observing the chosen repeat behavior on automatic transitions. */
  next(ended = false) {
    if (this.id === null) return;
    if (ended && this.repeat === 'one') {
      this.audio.currentTime = 0;
      this.play();
      return;
    }
    if (this.cursor + 1 < this.order.length) this.cursor++;
    else if (this.repeat === 'all') this.cursor = 0;
    else { this.changed(); return; }
    this.load();
  }

  /** Restart a playing track or switch to the previous queue item. */
  previous() {
    if (this.id === null) return;
    if (this.audio.currentTime > 3 || this.cursor === 0) {
      this.audio.currentTime = 0;
      return;
    }
    this.cursor--;
    this.load();
  }

  /** Begin playback of a queued item and keep the queue order. */
  jump(id) {
    const index = this.order.indexOf(id);
    if (index < 0) return;
    this.cursor = index;
    this.load();
  }

  /** Add a new track to the end of the current queue. */
  enqueue(id) {
    if (this.order.includes(id)) return;
    this.queue.push(id);
    this.order.push(id);
    this.changed();
  }

  /** Set random playback, keeping the active item and its played history. */
  setShuffle(active) {
    if (this.shuffle === active) return;
    this.shuffle = active;
    const history = this.order.slice(0, this.cursor + 1);
    const remaining = this.queue.filter(id => !history.includes(id));
    this.order = [...history, ...(active ? shuffled(remaining) : remaining)];
    this.changed();
  }

  /** Remove unavailable IDs from the queue and clear a removed current track. */
  retain(ids) {
    const current = this.id;
    if (current !== null && !ids.has(current)) {
      this.clear();
      return;
    }
    this.queue = this.queue.filter(id => ids.has(id));
    this.order = this.order.filter(id => ids.has(id));
    this.cursor = this.order.indexOf(current);
  }

  /** Remove a pending track from the queue. */
  remove(id) {
    if (id === this.id) return;
    const current = this.id;
    this.queue = this.queue.filter(item => item !== id);
    this.order = this.order.filter(item => item !== id);
    this.cursor = this.order.indexOf(current);
    this.changed();
  }

  /** Stop playback and reset the queue. */
  clear() {
    this.cursor = -1;
    this.queue = [];
    this.order = [];
    this.audio.removeAttribute('src');
    this.audio.load();
    this.changed();
  }
}
