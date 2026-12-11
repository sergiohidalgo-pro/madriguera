/* Madriguera player: builds a lesson from its data and shows any instant t of it.
 *
 * render(t) is a pure function of t: it picks the scene playing at t and sets every CSS
 * animation in it to its position at t. Something else moves t forward:
 * - the lesson page, whose voice clips are the clock (it posts {t:'sync', time, playing});
 * - this file's own silent clock, when the lesson is embedded without voice;
 * - an exporter calling window.Madriguera.seek(t) frame by frame.
 */
(function () {
  "use strict";
  var cfg = JSON.parse(document.getElementById("lesson").textContent);
  var data = cfg.data, plan = cfg.plan, items = plan.items;
  var doc = document, body = doc.body;

  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Floating particles at fixed positions: the same lesson always looks the same.
  function backdrop(sky, deco) {
    var bg = el("div", "bg");
    bg.style.background = "linear-gradient(160deg," + sky[0] + "," + sky[1] + ")";
    for (var k = 0; k < 6; k++) {
      var p = el("span", "p", deco);
      p.setAttribute("aria-hidden", "true");
      p.style.left = ((k * 37 + 7) % 92) + "%";
      p.style.top = ((k * 53 + 11) % 85) + "%";
      p.style.animationDelay = (k * 0.45).toFixed(2) + "s";
      bg.appendChild(p);
    }
    return bg;
  }

  // Subtitle words appear one after another across the time the line is spoken.
  function subtitle(say, speak) {
    var p = el("p", "sub"), words = say.split(/\s+/).filter(Boolean), hot = false;
    var step = words.length ? (speak * 0.9) / words.length : 0;
    words.forEach(function (w, k) {
      var marks = w.split("*").length - 1, on = hot || marks > 0;
      if (marks % 2) hot = !hot;
      var s = el("span", on ? "hot" : "", w.split("*").join(""));
      s.style.animationDelay = (k * step).toFixed(2) + "s";
      p.appendChild(s);
      p.appendChild(doc.createTextNode(" "));
    });
    return p;
  }

  var OUTRO_ART =
    "<svg viewBox='0 0 400 400' aria-hidden='true'><defs><clipPath id='burrow'><rect x='0' y='0' width='400' height='300'/></clipPath></defs>" +
    "<g class='widen'><ellipse cx='200' cy='304' rx='150' ry='40' fill='#2e1065'/><ellipse cx='200' cy='300' rx='118' ry='26' fill='#0b0717' stroke='#a16207' stroke-width='8'/></g>" +
    "<g clip-path='url(#burrow)'><g class='rise'>" +
    "<g class='wiggle'><rect x='160' y='58' width='28' height='92' rx='14' fill='#f5f3ff' stroke='#1e1b4b' stroke-width='6'/><rect x='168' y='72' width='12' height='64' rx='6' fill='#f9a8d4'/>" +
    "<rect x='212' y='58' width='28' height='92' rx='14' fill='#f5f3ff' stroke='#1e1b4b' stroke-width='6'/><rect x='220' y='72' width='12' height='64' rx='6' fill='#f9a8d4'/></g>" +
    "<ellipse cx='200' cy='280' rx='64' ry='72' fill='#f5f3ff' stroke='#1e1b4b' stroke-width='6'/>" +
    "<circle cx='200' cy='178' r='54' fill='#f5f3ff' stroke='#1e1b4b' stroke-width='6'/>" +
    "<g class='blink'><circle cx='181' cy='170' r='7' fill='#1e1b4b'/><circle cx='219' cy='170' r='7' fill='#1e1b4b'/></g>" +
    "<circle cx='166' cy='192' r='9' fill='#f9a8d4' opacity='.7'/><circle cx='234' cy='192' r='9' fill='#f9a8d4' opacity='.7'/>" +
    "<ellipse cx='200' cy='190' rx='8' ry='6' fill='#f472b6'/><path d='M188 202 q12 12 24 0' fill='none' stroke='#1e1b4b' stroke-width='5' stroke-linecap='round'/>" +
    "</g></g>" +
    "<g class='rise'><ellipse cx='168' cy='298' rx='18' ry='11' fill='#f5f3ff' stroke='#1e1b4b' stroke-width='5'/><ellipse cx='232' cy='298' rx='18' ry='11' fill='#f5f3ff' stroke='#1e1b4b' stroke-width='5'/></g>" +
    "<g fill='#fde68a'><g transform='translate(92 110)'><text class='pop' font-size='34' style='animation-delay:1.3s'>✦</text></g>" +
    "<g transform='translate(300 96)'><text class='pop' font-size='26' style='animation-delay:1.6s'>✦</text></g>" +
    "<g transform='translate(318 210)'><text class='pop' font-size='30' style='animation-delay:1.9s'>✦</text></g></g></svg>";

  function outroScene() {
    var s = el("section", "scene outro");
    var art = el("div", "art");
    art.innerHTML = OUTRO_ART;
    var brand = el("div", "brand"), name = el("p", "name");
    "Madriguera".split("").forEach(function (c, k) {
      var l = el("span", "", c);
      l.style.animationDelay = (0.9 + k * 0.06).toFixed(2) + "s";
      name.appendChild(l);
    });
    brand.appendChild(name);
    brand.appendChild(el("p", "tag", "Cualquier curiosidad, una lección en segundos."));
    brand.appendChild(el("p", "url", "madriguera-sh.vercel.app"));
    s.appendChild(art);
    s.appendChild(brand);
    return s;
  }

  // Check question: the options appear while it is read, then a bar runs out the thinking time.
  // The answer item shows the same card with the right option lit. Both depend only on t.
  var LETTERS = ["A", "B", "C"];
  function checkScene(it, reveal) {
    var c = data.check, s = el("section", "scene check" + (reveal ? " answer" : ""));
    var last = data.scenes[data.scenes.length - 1];
    s.appendChild(backdrop(last.sky, "?"));
    var art = el("div", "art"), card = el("div", "quiz");
    card.appendChild(el("p", "q", c.question));
    var ol = el("ol", "opts");
    c.options.forEach(function (o, k) {
      var li = el("li", reveal && k === c.answer ? "right" : "");
      li.appendChild(el("b", "", LETTERS[k]));
      li.appendChild(doc.createTextNode(o));
      if (!reveal) li.style.animationDelay = (0.6 + k * 0.5).toFixed(2) + "s";
      ol.appendChild(li);
    });
    card.appendChild(ol);
    if (!reveal) {
      var think = el("div", "think");
      think.style.animationDelay = it.speak.toFixed(2) + "s";
      think.style.animationDuration = Math.max(0.5, it.dur - it.speak).toFixed(2) + "s";
      card.appendChild(think);
    }
    art.appendChild(card);
    s.appendChild(art);
    s.appendChild(reveal ? subtitle(c.explain ? "La respuesta es la *" + LETTERS[c.answer] + "*. " + c.explain : "La respuesta es la *" + LETTERS[c.answer] + "*.", it.speak) : el("p", "sub ask", "¿Cuál es?"));
    return s;
  }

  // ---------- build ----------
  body.style.setProperty("--hot", data.accent);
  var intro = el("div");
  intro.id = "intro";
  var introArt = el("div", "art");
  introArt.innerHTML = data.intro_svg;
  var playBtn = el("button", "", "▶ Ver lección");
  playBtn.id = "play";
  intro.appendChild(backdrop(data.scenes[0].sky, data.scenes[0].deco));
  intro.appendChild(introArt);
  intro.appendChild(el("h1", "", data.title));
  if (data.hook) intro.appendChild(el("p", "", data.hook));
  intro.appendChild(playBtn);

  var scenes = items.map(function (it, i) {
    if (it.kind === "outro") return outroScene();
    if (it.kind === "check" || it.kind === "answer") return checkScene(it, it.kind === "answer");
    var s = el("section", "scene" + (it.kind === "final" ? " final" : ""));
    var art = el("div", "art");
    if (it.kind === "final") {
      var last = data.scenes[data.scenes.length - 1];
      s.appendChild(backdrop([last.sky[1], last.sky[0]], "✦"));
      var ul = el("ul", "facts");
      data.final.facts.forEach(function (f) { ul.appendChild(el("li", "", f)); });
      art.appendChild(ul);
      s.appendChild(art);
      s.appendChild(subtitle(data.final.say, it.speak));
    } else {
      var sc = data.scenes[i];
      s.appendChild(backdrop(sc.sky, sc.deco));
      art.innerHTML = sc.svg;
      s.appendChild(art);
      s.appendChild(subtitle(sc.say, it.speak));
    }
    return s;
  });
  var bar = el("div");
  bar.id = "bar";
  body.appendChild(intro);
  scenes.forEach(function (s) { body.appendChild(s); });
  body.appendChild(bar);

  // ---------- render(t) ----------
  var shown = -1, playing = false;
  function itemAt(t) {
    var i = 0;
    while (i < items.length - 1 && t >= items[i + 1].start) i++;
    return i;
  }
  function render(t) {
    t = Math.max(0, Math.min(t, plan.total));
    var i = itemAt(t);
    if (i !== shown) {
      scenes.forEach(function (s, k) { s.classList.toggle("on", k === i); });
      shown = i;
    }
    var local = (t - items[i].start) * 1000;
    scenes[i].getAnimations({ subtree: true }).forEach(function (a) {
      // play() on an animation past its end rewinds it to 0, so finished ones stay paused
      // (fill keeps their last frame) and only the rest run.
      var end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
      a.pause();
      a.currentTime = local;
      if (playing && local < end) a.play();
    });
    // SVG's own <animate> tags keep a separate clock that getAnimations() does not see.
    scenes[i].querySelectorAll("svg").forEach(function (svg) {
      if (!svg.pauseAnimations || svg.ownerSVGElement) return;
      svg.pauseAnimations();
      svg.setCurrentTime(local / 1000);
      if (playing) svg.unpauseAnimations();
    });
    bar.style.transform = "scaleX(" + (t / plan.total).toFixed(4) + ")";
  }

  // ---------- clock ----------
  // t = base + wall time since ref while playing. The lesson page corrects base with the
  // voice clip's own time several times a second, so the audio stays the master.
  var base = 0, ref = 0, started = false, driven = false, raf = 0, lastIdx = -1;
  function now() { return playing ? base + (performance.now() - ref) / 1000 : base; }
  function frame() {
    raf = 0;
    if (!playing) return;
    var t = now();
    if (t >= plan.total) {
      base = plan.total; playing = false; render(plan.total); lastIdx = -1;
      return;
    }
    var i = itemAt(t);
    if (i !== lastIdx) { lastIdx = i; render(t); }
    else bar.style.transform = "scaleX(" + (t / plan.total).toFixed(4) + ")";
    raf = requestAnimationFrame(frame);
  }
  function go(t, play) {
    if (!started) { started = true; intro.classList.add("gone"); }
    base = Math.max(0, Math.min(t, plan.total));
    ref = performance.now();
    playing = play && base < plan.total;
    lastIdx = itemAt(base);
    render(base);
    if (playing && !raf) raf = requestAnimationFrame(frame);
  }

  playBtn.addEventListener("click", function () { if (!driven) go(0, true); });
  body.addEventListener("click", function (e) {
    if (!started || e.target === playBtn) return;
    if (driven) parent.postMessage({ t: "tap" }, "*");
    else go(now() >= plan.total ? 0 : now(), !playing);
  });

  addEventListener("message", function (e) {
    if (e.source !== parent || !e.data) return;
    var d = e.data;
    if (d.t === "sync") {
      driven = true;
      var drift = Math.abs(now() - d.time);
      if (!started || d.playing !== playing || drift > 0.25 || itemAt(d.time) !== shown) go(d.time, d.playing);
      else { base = d.time; ref = performance.now(); }
    }
  });

  window.Madriguera = {
    total: plan.total,
    seek: function (t) { go(t, false); },
    play: function () { go(now(), true); },
    pause: function () { go(now(), false); },
  };
})();
