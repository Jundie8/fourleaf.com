/* Four Leaf Labs: the playful layer. Every page works without this file, and it makes
   no network requests. It adds, where the page has the markup for it:
   the clover (lean, spin, a ladybug), the YourMenu diet demo,
   a sticky index for the legal pages, the FAQ's
   expand-all, copy-address, back-to-top, and a leaf rain if you type "luck". */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches; // the device's own setting
  const calm = () => reduced() || root.classList.contains('still'); // or the pause button
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /* A handful of leaves thrown from a point. Skipped when motion is reduced. */
  function burst(x, y) {
    if (calm()) return;
    const colours = ['var(--green)', 'var(--ask)', 'var(--green-deep)'];
    const n = 18;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = 'spark';
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.background = colours[i % colours.length];
      document.body.appendChild(el);
      const angle = (Math.PI * 2 * i) / n + Math.random() * 0.5;
      const dist = 50 + Math.random() * 90;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist - 30;
      el.animate(
        [
          { transform: 'translate(0, 0) rotate(0) scale(.4)', opacity: 1 },
          { transform: `translate(${dx}px, ${dy + 100}px) rotate(${Math.random() * 540 - 270}deg) scale(1)`, opacity: 0 },
        ],
        { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' }
      ).onfinish = () => el.remove();
    }
  }

  /* ---- a pause button for everything that moves, on every page --------------
     The choice lasts for the visit. field.js listens for "fl-motion"; style.css uses .still. */
  function pauseButton() {
    const header = $('.site-header .wrap');
    if (!header) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'motion';
    const show = () => {
      const still = root.classList.contains('still');
      b.innerHTML = `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${still ? 'M4 2v14l12-7z' : 'M3 2h4v14H3zM11 2h4v14h-4z'}"/></svg>`;
      b.title = still ? 'Play motion' : 'Pause motion';
      b.setAttribute('aria-label', b.title);
    };
    b.addEventListener('click', () => {
      const still = root.classList.toggle('still');
      try { if (still) sessionStorage['fl-still'] = 1; else sessionStorage.removeItem('fl-still'); } catch (e) { /* only this page, then */ }
      show();
      dispatchEvent(new Event('fl-motion'));
    });
    show();
    header.append(b);
  }

  /* ---- the YourMenu demo: tap a diet, watch the menu re-sort -------------- */
  function demo(root) {
    // The app's own three outcomes and rules. An ingredient the kitchen can leave out (data-hold)
    // makes a dish "With a tweak"; one it is built on makes it "Not for you". So does anything on
    // the allergy list, always: the app never suggests asking for an allergen to be removed.
    const ALLERGY = ['nuts'];
    const FORBID = { vegan: ['meat', 'fish', 'dairy', 'egg'], gf: ['gluten'], nuts: ['nuts'], mush: ['mushroom'] };
    // a few everyday words people type, mapped to the tags the menu uses
    const SYNONYMS = { milk: 'dairy', cheese: 'dairy', cream: 'dairy', lactose: 'dairy', wheat: 'gluten', flour: 'gluten', bread: 'gluten', pasta: 'gluten', peanut: 'nuts', almond: 'nuts', cashew: 'nuts', seafood: 'fish', pork: 'meat', beef: 'meat' };
    const LABEL = { go: 'For you', ask: 'With a tweak', stop: 'Not for you' };
    const RANK = { go: 0, ask: 1, stop: 2 };
    const chipBox = $('.chips', root);
    const list = $('.dishes', root);
    const rows = $$('li', list); // data-i is each dish's place on the menu; it breaks ties within a group
    const status = $('.demo-status', root);
    const form = $('.own', root);
    const input = $('input', form);
    const note = $('.own-note', form);
    const pressed = c => c.getAttribute('aria-pressed') === 'true';
    // The strike-through and italics, in words, for screen readers. Kept beside each ingredient, not in it,
    // so these words never match something a person types.
    const said = new Map($$('.ings span', list).map(ing => {
      const next = ing.nextElementSibling;
      if (next && next.matches('.sr-only')) return [ing, next];
      const el = document.createElement('i');
      el.className = 'sr-only';
      ing.after(el);
      return [ing, el];
    }));
    const say = ing => {
      const words = [ing.classList.contains('hit') && 'flagged', ing.classList.contains('inf') && 'not printed on the menu'].filter(Boolean);
      said.get(ing).textContent = words.length ? ` (${words.join(', ')})` : '';
    };
    const words = () => $$('[data-custom]', root).filter(pressed).map(c => c.dataset.custom);

    // "eggs" should find "egg", "tomatoes" should find "tomato"
    const forms = w => [...new Set([w, w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, '')])].filter(x => x.length >= 3);
    function matches(word, ing) {
      const text = ing.textContent.toLowerCase();
      const tags = ing.dataset.t.split(' ').filter(Boolean);
      return forms(word).some(f => text.includes(f) || tags.some(t => t.includes(f)) || (SYNONYMS[f] && tags.includes(SYNONYMS[f])));
    }

    function sort(animate) {
      const forbid = new Set($$('[data-diet]', root).filter(pressed).flatMap(c => FORBID[c.dataset.diet]));
      const custom = words();
      const count = { go: 0, ask: 0, stop: 0 };
      rows.forEach(li => {
        const ings = $$('.ings span', li);
        const hits = ings.filter(i => i.dataset.t.split(' ').some(t => forbid.has(t)) || custom.some(w => matches(w, i)));
        ings.forEach(i => { i.classList.toggle('hit', hits.includes(i)); say(i); });
        const allergic = hits.some(i => i.dataset.t.split(' ').some(t => forbid.has(t) && ALLERGY.includes(t)));
        const state = !hits.length ? 'go' : !allergic && hits.every(i => i.hasAttribute('data-hold')) ? 'ask' : 'stop';
        li.dataset.state = state;
        $('.tag', li).textContent = LABEL[state];
        count[state]++;
      });

      const before = new Map(rows.map(li => [li, li.getBoundingClientRect().top]));
      [...rows]
        .sort((a, b) => RANK[a.dataset.state] - RANK[b.dataset.state] || a.dataset.i - b.dataset.i)
        .forEach(li => list.appendChild(li));
      if (animate && !calm()) {
        rows.forEach(li => {
          const dy = before.get(li) - li.getBoundingClientRect().top;
          if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.34,1.3,.64,1)' });
        });
      }
      status.textContent = `${count.go} for you, ${count.ask} with a tweak, ${count.stop} not for you.` + (note.hidden ? '' : ' ' + note.textContent);
    }

    // When the demo first scrolls into view, a scan line sweeps down the list and each
    // dish lights up with its verdict as it passes. Skipped when motion is reduced.
    let settle = () => {};
    if (!calm() && 'IntersectionObserver' in window) {
      const SWEEP = 1300;
      const dishes = [...list.children];
      let timers = [];
      list.classList.add('waiting');
      dishes.forEach(li => li.classList.add('pending'));
      settle = () => {
        timers.forEach(clearTimeout);
        timers = [];
        list.classList.remove('waiting', 'scanning');
        dishes.forEach(li => li.classList.remove('pending'));
      };
      new IntersectionObserver((entries, io) => {
        if (!entries.some(e => e.isIntersecting)) return;
        io.disconnect();
        list.classList.add('scanning');
        dishes.forEach((li, i) => timers.push(setTimeout(() => li.classList.remove('pending'), 150 + (SWEEP * (i + 0.5)) / dishes.length)));
        timers.push(setTimeout(settle, SWEEP + 400));
      }, { threshold: 0.4 }).observe(list);
    }

    // which dishes does a word flag? (used for the little note under the field)
    const flaggedBy = word => rows.filter(li => $$('.ings span', li).some(i => matches(word, i))).map(li => $('b', li).textContent);
    const niceList = a => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
    const tell = (text, wrong) => {
      note.textContent = text;
      note.hidden = !text;
      if (wrong) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else input.removeAttribute('aria-invalid');
      if (text) status.textContent = text;
    };

    chipBox.addEventListener('click', e => {
      const x = e.target.closest('.chip-x');
      const chip = e.target.closest('[data-diet], [data-custom]');
      if (!x && !chip) return;
      settle(); // a tap during the sweep finishes it straight away
      if (x) {
        const own = x.closest('.chip-own');
        tell('');
        own.remove();
        input.focus();
      } else {
        chip.setAttribute('aria-pressed', pressed(chip) ? 'false' : 'true');
        tell('');
      }
      sort(true);
    });

    form.addEventListener('submit', e => {
      e.preventDefault();
      const word = input.value.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!word) return tell('Type a food to avoid first.', true);
      if (word.length < 3) return tell('Try a word with at least three letters.', true);
      if ($$('[data-custom]', root).some(c => c.dataset.custom === word)) return tell(`“${word}” is already on your list.`, true);
      if ($$('[data-custom]', root).length >= 4) return tell('That’s plenty for a demo. Remove one to add another.', true);
      settle();
      const own = document.createElement('span');
      own.className = 'chip-own';
      own.innerHTML = '<button type="button" class="chip" aria-pressed="true"></button><button type="button" class="chip-x"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg></button>';
      const chip = $('.chip', own);
      chip.dataset.custom = word;
      chip.textContent = `No ${word}`;
      const x = $('.chip-x', own);
      x.setAttribute('aria-label', `Remove ${word}`);
      chipBox.appendChild(own);
      input.value = '';
      const found = flaggedBy(word);
      tell(found.length ? `“${word}” shows up in ${niceList(found)}.` : `Nothing on this menu has “${word}”. Good news.`);
      sort(true);
    });
    sort(false);
  }

  /* ---- the hero clover leans toward your cursor --------------------------- */
  function lean(root) {
    if (!matchMedia('(pointer: fine)').matches) return;
    const box = $('.clover-box', root);
    const leaves = $$('.lg', root);
    let raf = 0, x = 0, y = 0;

    function apply() {
      raf = 0;
      const r = box.getBoundingClientRect();
      const dx = x - (r.left + r.width / 2);
      const dy = y - (r.top + r.height * 0.42);
      const reach = Math.max(0.25, 1 - Math.hypot(dx, dy) / 900); // nearer cursor, stronger lean
      const toward = Math.atan2(dx, -dy); // 0 = straight up, clockwise
      leaves.forEach((leaf, i) => {
        const a = Math.cos(toward - (i * Math.PI) / 2);
        leaf.style.setProperty('--lean', (-(Math.max(0, a) ** 2) * 6 * reach).toFixed(1) + 'px');
      });
    }
    const rest = () => leaves.forEach(l => l.style.removeProperty('--lean'));

    addEventListener('pointermove', e => {
      if (calm() || e.pointerType !== 'mouse') return;
      x = e.clientX;
      y = e.clientY;
      raf ||= requestAnimationFrame(apply);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', rest);
  }

  /* ---- drag the clover to spin it; let go and it coasts ----------------------- */
  // With the clover field running, field.js does the turning (it has the wind to reckon with);
  // this still tells a drag from a click.
  function spin(root) {
    if (reduced()) return;
    const box = $('.clover-box', root);
    let angle = 0, velocity = 0, down = null, moved = false, frame = 0, lastX = 0, lastT = 0;
    const field = () => document.documentElement.classList.contains('scene-on');
    const set = a => { angle = a; box.style.setProperty('--spin', a.toFixed(1) + 'deg'); };

    function coast() {
      velocity *= 0.94;
      set(angle + velocity);
      frame = Math.abs(velocity) > 0.05 ? requestAnimationFrame(coast) : 0;
    }
    // The leaf under a press. The clover field knows how the flower is drawn right now; the flat one goes by the nearest leaf.
    let pressed = null;
    const inputs = $$('input', box);
    const leafAt = e => {
      if (e.target.closest('.bug')) return null;
      const i = box.leafAt?.(e.clientX, e.clientY);
      if (i !== undefined) return inputs[i] || null;
      let best = null, near = (32 * box.clientWidth) / 120;
      for (const input of inputs) {
        const c = $('.leaf', input.parentElement).getBoundingClientRect(), d = Math.hypot(e.clientX - c.left - c.width / 2, e.clientY - c.top - c.height / 2);
        if (d < near) { near = d; best = input; }
      }
      return best;
    };
    box.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pressed = leafAt(e);
      cancelAnimationFrame(frame);
      down = { x: e.clientX, id: e.pointerId, t: performance.now() };
      moved = false;
      lastX = e.clientX;
      lastT = performance.now();
      velocity = 0;
    });
    box.addEventListener('pointermove', e => {
      if (!down || e.pointerId !== down.id) return;
      if (!moved && (Math.abs(e.clientX - down.x) < (e.pointerType === 'mouse' ? 18 : 6) || (e.pointerType === 'mouse' && performance.now() - down.t < 180))) return; // a tap or a click is not a drag
      if (!moved) { moved = true; box.setPointerCapture(e.pointerId); box.classList.add('spinning'); }
      const dx = e.clientX - lastX;
      const now = performance.now();
      velocity = Math.max(-26, Math.min(26, (dx * 0.8) / Math.max(1, (now - lastT) / 16)));
      if (!field()) set(angle + dx * 0.8);
      lastX = e.clientX;
      lastT = now;
    });
    const end = e => {
      if (!down || e.pointerId !== down.id) return;
      down = null;
      box.classList.remove('spinning');
      if (moved && !field() && Math.abs(velocity) > 0.3) frame = requestAnimationFrame(coast);
    };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    // A drag must not also pick a leaf. A click picks the one that was pressed, even if it has turned a little since.
    box.addEventListener('click', e => {
      if (e.target.matches('input')) return;
      const leaf = moved ? null : pressed;
      if (!moved && !leaf) return;
      e.preventDefault();
      e.stopPropagation();
      moved = false;
      pressed = null;
      if (leaf) { leaf.focus({ preventScroll: true, focusVisible: false }); leaf.click(); }
    }, true);
  }

  /* ---- a ladybug flies in and wanders the clover; poke it and it flies off --------------- */
  function ladybug(root) {
    if (reduced()) return;
    const box = $('.clover-box', root);
    const bug = document.createElement('i');
    bug.className = 'bug';
    bug.setAttribute('aria-hidden', 'true');
    bug.innerHTML = '<svg viewBox="-10 -13 20 25"><path d="M-2-9L-4-12M2-9L4-12" stroke="#2b2622" stroke-width="1" stroke-linecap="round"/><circle cy="-8" r="3.4" fill="#2b2622"/><ellipse cy="2" rx="7.5" ry="9" fill="#dc2626"/><path d="M0-7V11" stroke="#2b2622" stroke-width="1"/><g fill="#2b2622"><circle cx="-3.6" cy="-1" r="1.5"/><circle cx="3.6" cy="-1" r="1.5"/><circle cx="-3.4" cy="5" r="1.3"/><circle cx="3.4" cy="5" r="1.3"/></g></svg>';

    const spots = [[60, 25], [90, 54], [60, 83], [30, 54]]; // the middle of each leaf, in the clover's 120-unit space
    const scale = () => box.clientWidth / 120;
    let x = 60, y = 25, heading = 0, last = -1, timer = 0, gone = false;

    function walkTo(nx, ny) {
      let a = (Math.atan2(nx - x, -(ny - y)) * 180) / Math.PI;
      a += 360 * Math.round((heading - a) / 360); // turn the short way round
      heading = a;
      bug.style.setProperty('--a', a + 'deg');
      bug.style.setProperty('--x', nx * scale() + 'px');
      bug.style.setProperty('--y', ny * scale() + 'px');
      bug.classList.add('walking');
      setTimeout(() => bug.classList.remove('walking'), 2600);
      x = nx;
      y = ny;
    }

    function wander() {
      if (gone) return;
      if (!document.hidden && !calm()) {
        let i;
        do { i = Math.floor(Math.random() * spots.length); } while (i === last);
        last = i;
        walkTo(60, 54); // through the middle, so it never walks on air
        timer = setTimeout(() => {
          if (calm()) return wander(); // paused meanwhile
          walkTo(spots[i][0] + (Math.random() - 0.5) * 8, spots[i][1] + (Math.random() - 0.5) * 8);
          timer = setTimeout(wander, 4200 + Math.random() * 3200);
        }, 2600);
        return;
      }
      timer = setTimeout(wander, 4200 + Math.random() * 3200);
    }

    bug.addEventListener('landed', () => {
      bug.classList.replace('in', 'on');
      timer = setTimeout(wander, 3500);
    }, { once: true });

    bug.addEventListener('click', () => {
      gone = true;
      clearTimeout(timer);
      const r = bug.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2);
      bug.classList.add('fly');
      setTimeout(() => bug.remove(), 1300);
    });

    setTimeout(function arrive() {
      if (calm()) return setTimeout(arrive, 1000); // not while things are paused
      bug.style.setProperty('--x', x * scale() + 'px');
      bug.style.setProperty('--y', y * scale() + 'px');
      const walk = document.createElement('i'); // turns with the leaves when the clover is spun
      walk.className = 'bug-walk';
      walk.appendChild(bug);
      box.appendChild(walk);
      bug.classList.add('in');
      // The clover field flies it in and says when it has landed. Without the field it comes in a simpler way.
      if (document.documentElement.classList.contains('scene-on')) return;
      const at = (dx, dy) => `${(x * scale() + dx).toFixed(1)}px ${(y * scale() + dy).toFixed(1)}px`;
      const far = -box.getBoundingClientRect().left - x * scale() - 40;
      bug.animate({
        translate: [at(far, 90), at(far * 0.45, 120), at(far * 0.12, 30), at(0, 0)],
        rotate: ['90deg', '80deg', '50deg', '0deg'],
        scale: [0.7, 0.7, 0.85, 1],
      }, { duration: 3800, easing: 'cubic-bezier(.3, .5, .4, 1)' }).onfinish = () => bug.dispatchEvent(new Event('landed'));
    }, 4000);
  }

  /* ---- long pages get a clover that shows reading progress ----------------- */
  function toTop() {
    const doc = document.documentElement;
    if (doc.scrollHeight < innerHeight * 2.2) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'totop';
    b.setAttribute('aria-label', 'Back to top');
    b.innerHTML = '<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="track" cx="22" cy="22" r="19"/><circle class="ring" cx="22" cy="22" r="19" pathLength="100"/></svg><i class="glyph"></i>';
    document.body.appendChild(b);

    let raf = 0;
    const update = () => {
      raf = 0;
      const max = doc.scrollHeight - innerHeight;
      b.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max).toFixed(3) : 0);
      b.classList.toggle('on', scrollY > 480);
    };
    addEventListener('scroll', () => { raf ||= requestAnimationFrame(update); }, { passive: true });
    addEventListener('resize', update);
    b.addEventListener('click', () => {
      scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
      const main = $('main');
      if (main) main.focus({ preventScroll: true });
    });
    update();
  }

  /* ---- not everyone has a mail app set up: offer to copy the address --------- */
  function copyButton(link) {
    if (!navigator.clipboard) return;
    const address = link.href.replace(/^mailto:/, '');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'button ghost';
    btn.textContent = 'Copy address';
    const status = document.createElement('span');
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    link.after(btn, status);
    let timer = 0;
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(address);
        btn.textContent = 'Copied';
        btn.classList.add('done');
        status.textContent = 'Address copied to the clipboard';
      } catch (e) {
        btn.textContent = 'Press Cmd/Ctrl+C';
        status.textContent = 'Couldn’t copy. The address is selected: press Command or Control and C.';
        const range = document.createRange();
        range.selectNodeContents(link);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }
      clearTimeout(timer);
      timer = setTimeout(() => { btn.textContent = 'Copy address'; btn.classList.remove('done'); status.textContent = ''; }, 2200);
    });
  }

  /* ---- legal pages: section links, and a sticky "you are here" index on wide screens ---- */
  function legal() {
    const main = $('main.prose');
    if (!main) return;
    const heads = $$('h2[id]', main);
    const names = new Map(heads.map(h => [h.id, h.textContent.trim()]));

    heads.forEach(h => {
      h.tabIndex = -1; // so a jump can land focus on the section for screen readers
      const a = document.createElement('a');
      a.className = 'anchor';
      a.href = '#' + h.id;
      a.setAttribute('aria-label', `Link to “${names.get(h.id)}”`);
      a.textContent = '#';
      h.appendChild(a);
    });
    const land = () => { const h = heads.find(x => '#' + x.id === decodeURI(location.hash)); if (h) h.focus({ preventScroll: true }); };
    addEventListener('hashchange', land);

    const toc = $('.toc', main);
    if (!toc || heads.length < 3) return;
    const side = document.createElement('nav');
    side.className = 'toc-side';
    side.setAttribute('aria-label', 'On this page');
    side.innerHTML = '<div class="toc-side-inner"><p class="toc-title">On this page</p><ol></ol></div>';
    const ol = $('ol', side);
    heads.forEach(h => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = names.get(h.id);
      li.appendChild(a);
      ol.appendChild(li);
    });
    toc.after(side);

    const links = $$('a', side);
    let queued = false;
    function spy() {
      queued = false;
      let current = null;
      for (const h of heads) { if (h.getBoundingClientRect().top <= 150) current = h; else break; }
      links.forEach(a => {
        if (current && a.getAttribute('href') === '#' + current.id) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
    }
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(spy); } }, { passive: true });
    spy();
  }

  /* ---- type "luck" anywhere and it rains leaves --------------------------------- */
  function rain() {
    if (calm()) return;
    const colours = ['var(--green)', 'var(--green-deep)', 'var(--ask)'];
    for (let i = 0; i < 44; i++) {
      const el = document.createElement('i');
      el.className = 'spark';
      const size = 14 + Math.random() * 14;
      el.style.cssText = `left:${Math.random() * 100}vw;top:-30px;width:${size}px;height:${size * 1.06}px;background:${colours[i % 3]}`;
      document.body.appendChild(el);
      el.animate(
        [
          { transform: 'translate(0, 0) rotate(0)', opacity: 1 },
          { transform: `translate(${Math.random() * 160 - 80}px, ${innerHeight + 60}px) rotate(${180 + Math.random() * 540}deg)`, opacity: 0.9 },
        ],
        { duration: 2600 + Math.random() * 2600, delay: Math.random() * 1500, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'backwards' }
      ).onfinish = () => el.remove();
    }
  }
  let typed = '';
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
    const t = document.activeElement;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    typed = (typed + e.key.toLowerCase()).slice(-4);
    if (typed === 'luck') { typed = ''; rain(); }
  });

  /* ---- the FAQ: open or close every answer at once --------------------------------- */
  function faqTools() {
    const faq = $('.faq:not(.in-group)'); // YourMenu's grouped questions are short enough without the button
    const items = faq ? $$('details', faq) : [];
    if (items.length < 3) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'linklike faq-all';
    const wrap = document.createElement('div');
    wrap.className = 'faq-tools';
    wrap.appendChild(btn);
    faq.before(wrap);
    const sync = () => { const all = items.every(d => d.open); btn.textContent = all ? 'Collapse all' : 'Expand all'; btn.setAttribute('aria-expanded', String(all)); };
    btn.addEventListener('click', () => { const open = !items.every(d => d.open); items.forEach(d => { d.open = open; }); sync(); });
    items.forEach(d => d.addEventListener('toggle', sync));
    sync();
  }

  // The 404 page says which address wasn't found.
  const lost = $('[data-path]');
  if (lost && location.pathname !== '/404.html') { lost.textContent = location.pathname; lost.closest('p').hidden = false; }

  /* ---- small touches ----------------------------------------------------- */
  // A link to #some-question opens that FAQ item.
  function openFromHash() {
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { return; } // a malformed hash is just ignored
    const el = id && document.getElementById(id);
    if (el && el.tagName === 'DETAILS') el.open = true;
  }
  addEventListener('hashchange', openFromHash);
  // Printed pages should show every answer.
  addEventListener('beforeprint', () => $$('details').forEach(d => (d.open = true)));

  pauseButton();
  $$('[data-demo]').forEach(demo);
  $$('.clover').forEach(lean);
  $$('.clover').forEach(spin);
  $$('.clover').forEach(ladybug);
  $$('[data-copy]').forEach(copyButton);
  legal();
  faqTools();
  toTop();
  openFromHash();

  console.log('%c Four Leaf Labs %c apps worth finding. Found a bug? support@tryfourleaf.com. (Try typing “luck” on the page.)', 'background:#047857;color:#fff;border-radius:6px;padding:2px 6px;font-weight:700', '');
})();
