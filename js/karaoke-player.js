/*
 * Karaoke player, built on the Skyshore player.
 *
 * Each track has a backing file (drums + instruments) and a vocal file of the same length.
 * The backing track leads; the vocal track follows it and is pulled back into step if it
 * ever drifts. Vocals are switched with the "vocals" toggle. While vocals are off the vocal
 * file isn't played, so it isn't downloaded either.
 *
 * Usage (see karaoke.html):
 *   <div class="sk-player" data-karaoke-player>
 *     <script type="application/json">
 *       [ { "title": "Angel", "artist": "Lana Saldania", "src": "media/karaoke/angel.mp3",
 *           "vocals": "media/karaoke/angel-vocals.mp3", "cover": "media/karaoke/cover.jpg" } ]
 *     </script>
 *   </div>
 */
(function () {
  'use strict';

  const ICONS = {
    play: '<svg viewBox="0 0 17 21" aria-hidden="true"><path d="M0 1.6C0 .4 1.3-.4 2.4.3l13.9 8.6c1 .6 1 2 0 2.6L2.4 20.1C1.3 20.8 0 20 0 18.8z"/></svg>',
    pause: '<svg viewBox="0 0 17 21" aria-hidden="true"><path d="M1.5 0h4.2v21H1.5zM11.3 0h4.2v21h-4.2z"/></svg>',
    prev: '<svg viewBox="0 0 16 11" aria-hidden="true" style="transform:scaleX(-1)"><path d="M0 .9v9.2c0 .7.8 1.1 1.4.7l6.2-4.6c.5-.4.5-1.1 0-1.4L1.4.2C.8-.2 0 .2 0 .9zm8 0v9.2c0 .7.8 1.1 1.4.7l6.2-4.6c.5-.4.5-1.1 0-1.4L9.4.2C8.8-.2 8 .2 8 .9z"/></svg>',
    next: '<svg viewBox="0 0 16 11" aria-hidden="true"><path d="M0 .9v9.2c0 .7.8 1.1 1.4.7l6.2-4.6c.5-.4.5-1.1 0-1.4L1.4.2C.8-.2 0 .2 0 .9zm8 0v9.2c0 .7.8 1.1 1.4.7l6.2-4.6c.5-.4.5-1.1 0-1.4L9.4.2C8.8-.2 8 .2 8 .9z"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3l4 4-4 4V8h-2.2l-3 3.5-1.3-1.5 3.4-4H17V3zM3 6h4.6l9.2 11H17v-3l4 4-4 4v-3h-1.1L6.7 8H3V6zm0 10h3.7l2.1-2.5 1.3 1.5L7.6 18H3v-2z"/></svg>',
    vol: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>',
    mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm16.6 3 2.1-2.1-1.4-1.4-2.1 2.1-2.1-2.1-1.4 1.4 2.1 2.1-2.1 2.1 1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z"/></svg>',
  };

  const DRIFT = 0.06; // seconds the vocal may wander before it is pulled back

  const fmt = (s) => {
    if (!isFinite(s) || s < 0) return '0:00';
    const m = Math.floor(s / 60);
    return m + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  };

  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );

  function KaraokePlayer(root, tracks) {
    if (!tracks) {
      const json = root.querySelector('script[type="application/json"]');
      tracks = json ? JSON.parse(json.textContent) : [];
    }
    if (!tracks.length) return;

    root.classList.add('sk-player');
    root.innerHTML = `<div class="sk-inner">
      <div class="sk-now">
        <div class="sk-cover" role="img"></div>
        <div class="sk-main">
          <div class="sk-info">
            <div class="sk-title"></div>
            <div class="sk-artist"></div>
          </div>
          <div class="sk-times"><span class="sk-cur">0:00</span><span class="sk-dur">0:00</span></div>
          <div class="sk-bar" role="slider" tabindex="0" aria-label="Seek"
               aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="sk-bar-track"><div class="sk-bar-buffer"></div><div class="sk-bar-fill"></div></div>
          </div>
          <div class="sk-controls">
            <button class="sk-btn sk-prev" aria-label="Previous track">${ICONS.prev}</button>
            <button class="sk-btn sk-play" aria-label="Play">${ICONS.play}</button>
            <button class="sk-btn sk-next" aria-label="Next track">${ICONS.next}</button>
            <span class="sk-spacer"></span>
            <button class="sk-vox" role="switch" aria-checked="true" aria-label="Vocals">
              ${ICONS.mic}<span class="sk-vox-label">vocals</span><span class="sk-vox-track"><span class="sk-vox-knob"></span></span>
            </button>
            <button class="sk-btn sk-shuffle" aria-label="Shuffle" aria-pressed="false">${ICONS.shuffle}</button>
            <div class="sk-vol-wrap">
              <button class="sk-btn sk-mute" aria-label="Mute">${ICONS.vol}</button>
              <div class="sk-vol-pop"><input type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume"></div>
            </div>
            <button class="sk-btn sk-toggle-list is-on" aria-label="Hide playlist" aria-pressed="true">${ICONS.list}</button>
          </div>
        </div>
      </div>
      <ol class="sk-list">
        ${tracks
          .map(
            (t, i) => `
        <li class="sk-row" tabindex="0" data-i="${i}">
          <span class="sk-num">${String(i + 1).padStart(2, '0')}</span>
          <span style="min-width:0">
            <div class="sk-row-title">${esc(t.title)}</div>
            <div class="sk-row-artist">${esc(t.artist)}</div>
          </span>
          <span class="sk-row-dur"></span>
        </li>`,
          )
          .join('')}
      </ol>
    </div>`;

    const $ = (s) => root.querySelector(s);
    const backing = new Audio();
    const vocal = new Audio();
    backing.preload = 'metadata';
    vocal.preload = 'none';
    [backing, vocal].forEach((a) => a.setAttribute('playsinline', ''));

    const el = {
      cover: $('.sk-cover'), title: $('.sk-title'), artist: $('.sk-artist'),
      cur: $('.sk-cur'), dur: $('.sk-dur'),
      bar: $('.sk-bar'), fill: $('.sk-bar-fill'), buffer: $('.sk-bar-buffer'),
      play: $('.sk-play'), prev: $('.sk-prev'), next: $('.sk-next'),
      vox: $('.sk-vox'), shuffle: $('.sk-shuffle'), mute: $('.sk-mute'), vol: $('.sk-vol-pop input'),
      listBtn: $('.sk-toggle-list'), list: $('.sk-list'),
      rows: [...root.querySelectorAll('.sk-row')],
    };

    let index = 0;
    let shuffle = false;
    let vocalsOn = true;
    let wantPlay = false;

    // Volume runs through Web Audio, because iPhone ignores a media element's volume.
    // The graph is made on the first tap (browsers only allow audio to start from one).
    let ctx = null, master = null, voxGain = null;
    function ensureGraph() {
      if (ctx) {
        if (ctx.state === 'suspended') ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        ctx = new AC();
        master = ctx.createGain();
        voxGain = ctx.createGain();
        voxGain.gain.value = vocalsOn ? 1 : 0;
        ctx.createMediaElementSource(backing).connect(master);
        ctx.createMediaElementSource(vocal).connect(voxGain).connect(master);
        master.connect(ctx.destination);
        master.gain.value = backing.muted ? 0 : +el.vol.value;
      } catch (e) {
        ctx = null; // fall back to element volume
      }
    }
    const fadeVocal = (to) => {
      if (voxGain) {
        const now = ctx.currentTime;
        voxGain.gain.cancelScheduledValues(now);
        voxGain.gain.setValueAtTime(voxGain.gain.value, now);
        voxGain.gain.linearRampToValueAtTime(to, now + 0.12);
      } else {
        vocal.volume = to;
      }
    };

    // Durations for the playlist, from file headers only.
    tracks.forEach((t, i) => {
      const probe = new Audio();
      probe.preload = 'metadata';
      probe.addEventListener(
        'loadedmetadata',
        () => {
          el.rows[i].querySelector('.sk-row-dur').textContent = fmt(probe.duration);
          probe.removeAttribute('src');
        },
        { once: true },
      );
      probe.src = t.src;
    });

    // ----- keep the vocal in step with the backing track -----
    function syncVocal(force) {
      if (!vocalsOn || !vocal.src) return;
      const d = vocal.currentTime - backing.currentTime;
      if (force || Math.abs(d) > DRIFT) {
        try {
          vocal.currentTime = backing.currentTime;
        } catch (e) {}
      }
    }
    function startVocal() {
      if (!vocalsOn) return;
      if (!vocal.src || vocal.dataset.track !== String(index)) {
        vocal.preload = 'auto';
        vocal.src = tracks[index].vocals;
        vocal.dataset.track = String(index);
      }
      syncVocal(true);
      if (!backing.paused) vocal.play().catch(() => {});
    }
    function stopVocal() {
      vocal.pause();
    }

    function updateProgress() {
      const d = backing.duration;
      const pct = d ? (backing.currentTime / d) * 100 : 0;
      el.fill.style.width = pct + '%';
      el.cur.textContent = fmt(backing.currentTime);
      el.bar.setAttribute('aria-valuenow', Math.round(pct));
      if (d && backing.buffered.length) {
        el.buffer.style.width = (backing.buffered.end(backing.buffered.length - 1) / d) * 100 + '%';
      }
      el.prev.disabled = index === 0 && backing.currentTime < 3 && !shuffle;
    }

    function setPlayingUI(on) {
      root.classList.toggle('is-playing', on);
      el.play.innerHTML = on ? ICONS.pause : ICONS.play;
      el.play.setAttribute('aria-label', on ? 'Pause' : 'Play');
    }

    function setMediaSession() {
      if (!('mediaSession' in navigator)) return;
      const t = tracks[index];
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: t.title,
          artist: t.artist,
          artwork: t.cover ? [{ src: new URL(t.cover, location.href).href, sizes: '600x600', type: 'image/jpeg' }] : [],
        });
      } catch (e) {}
    }

    function play() {
      ensureGraph();
      wantPlay = true;
      backing.play().catch(() => setPlayingUI(false));
    }
    function pause() {
      wantPlay = false;
      backing.pause();
    }

    function load(i, autoplay) {
      index = (i + tracks.length) % tracks.length;
      const t = tracks[index];
      el.title.textContent = t.title || '';
      el.artist.textContent = t.artist || '';
      el.cover.style.backgroundImage = t.cover ? `url("${encodeURI(t.cover)}")` : '';
      el.cover.setAttribute('aria-label', `${t.title} cover art`);
      el.rows.forEach((r, k) => r.classList.toggle('is-active', k === index));
      el.dur.textContent = '0:00';
      el.buffer.style.width = '0';
      stopVocal();
      vocal.removeAttribute('src');
      delete vocal.dataset.track;
      vocal.load();
      backing.src = t.src;
      updateProgress();
      setMediaSession();
      if (autoplay) play();
    }

    function nextIndex() {
      if (!shuffle || tracks.length < 2) return index + 1;
      let n;
      do n = Math.floor(Math.random() * tracks.length);
      while (n === index);
      return n;
    }

    const toggle = () => (backing.paused ? play() : pause());

    function seekTo(t) {
      if (!backing.duration) return;
      backing.currentTime = Math.min(Math.max(0, t), backing.duration);
      syncVocal(true);
      updateProgress();
    }
    function seekFromEvent(e) {
      const r = el.bar.getBoundingClientRect();
      const x = Math.min(Math.max(0, e.clientX - r.left), r.width);
      seekTo((x / r.width) * (backing.duration || 0));
    }

    // ----- controls -----
    el.play.addEventListener('click', toggle);
    el.prev.addEventListener('click', () => {
      if (backing.currentTime > 3) return seekTo(0);
      load(index - 1, !backing.paused);
    });
    el.next.addEventListener('click', () => load(nextIndex(), !backing.paused));

    el.vox.addEventListener('click', () => {
      ensureGraph();
      vocalsOn = !vocalsOn;
      el.vox.setAttribute('aria-checked', String(vocalsOn));
      root.classList.toggle('vocals-off', !vocalsOn);
      if (vocalsOn) {
        startVocal();
        fadeVocal(1);
      } else {
        fadeVocal(0);
        setTimeout(() => {
          if (!vocalsOn) stopVocal();
        }, 150);
      }
    });

    el.shuffle.addEventListener('click', () => {
      shuffle = !shuffle;
      el.shuffle.classList.toggle('is-on', shuffle);
      el.shuffle.setAttribute('aria-pressed', shuffle);
      updateProgress();
    });

    let muted = false;
    const applyVolume = () => {
      const v = muted ? 0 : +el.vol.value;
      if (master) master.gain.value = v;
      else backing.volume = v;
      const off = v === 0;
      el.mute.innerHTML = off ? ICONS.mute : ICONS.vol;
      el.mute.setAttribute('aria-label', off ? 'Unmute' : 'Mute');
    };
    el.mute.addEventListener('click', () => {
      muted = !muted;
      applyVolume();
    });
    el.vol.addEventListener('input', () => {
      muted = +el.vol.value === 0;
      applyVolume();
    });

    el.listBtn.addEventListener('click', () => {
      const show = el.list.hidden;
      el.list.hidden = !show;
      el.listBtn.classList.toggle('is-on', show);
      el.listBtn.setAttribute('aria-pressed', show);
      el.listBtn.setAttribute('aria-label', show ? 'Hide playlist' : 'Show playlist');
    });

    el.rows.forEach((r, i) => {
      const pick = () => (i === index ? toggle() : load(i, true));
      r.addEventListener('click', pick);
      r.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pick();
        }
      });
    });

    let dragging = false;
    el.bar.addEventListener('pointerdown', (e) => {
      dragging = true;
      el.bar.setPointerCapture(e.pointerId);
      seekFromEvent(e);
    });
    el.bar.addEventListener('pointermove', (e) => {
      if (dragging) seekFromEvent(e);
    });
    el.bar.addEventListener('pointerup', () => {
      dragging = false;
    });
    el.bar.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') seekTo(backing.currentTime + 5);
      else if (e.key === 'ArrowLeft') seekTo(backing.currentTime - 5);
      else return;
      e.preventDefault();
    });

    // ----- audio events: the backing track leads -----
    backing.addEventListener('play', () => {
      setPlayingUI(true);
      startVocal();
    });
    backing.addEventListener('pause', () => {
      setPlayingUI(false);
      stopVocal();
    });
    // if the backing stalls to buffer, the vocal waits with it
    backing.addEventListener('waiting', stopVocal);
    backing.addEventListener('playing', startVocal);
    // if the vocal falls behind while buffering, the timeupdate check below pulls it back in step
    backing.addEventListener('seeked', () => syncVocal(true));
    backing.addEventListener('loadedmetadata', () => {
      el.dur.textContent = fmt(backing.duration);
      el.rows[index].querySelector('.sk-row-dur').textContent = fmt(backing.duration);
    });
    backing.addEventListener('timeupdate', () => {
      updateProgress();
      if (!backing.paused) syncVocal(false);
    });
    backing.addEventListener('progress', updateProgress);
    backing.addEventListener('ended', () => {
      stopVocal();
      if (shuffle || index < tracks.length - 1) load(nextIndex(), true);
      else {
        wantPlay = false;
        setPlayingUI(false);
        backing.currentTime = 0;
        updateProgress();
      }
    });

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', play);
        navigator.mediaSession.setActionHandler('pause', pause);
        navigator.mediaSession.setActionHandler('previoustrack', () => el.prev.click());
        navigator.mediaSession.setActionHandler('nexttrack', () => el.next.click());
      } catch (e) {}
    }

    load(0, false);
    return { backing, vocal, load, toggle };
  }

  window.KaraokePlayer = KaraokePlayer;
  const init = () => document.querySelectorAll('[data-karaoke-player]').forEach((n) => KaraokePlayer(n));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
