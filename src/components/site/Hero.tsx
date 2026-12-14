import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { HERO_SLIDES as SL } from "./hero/hero.config";
import "./hero/hero.css";

const N = SL.length;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const E3 = (t: number) => 1 - Math.pow(1 - t, 3);
const SS = (t: number) => t * t * (3 - 2 * t);
const f2 = (n: number) => n.toFixed(1);

// Slide 1 backdrop: full-width clay running track in perspective (vanishing point 50% / 42%).
const HZ = 378;
function trackSvg(lanes: number, half: number, sw: number, cls: string) {
  const l: ReactNode[] = [];
  for (let k = 0; k <= lanes; k++) {
    const bx = 800 - half + (2 * half * k) / lanes;
    l.push(<line key={k} x1="800" y1={HZ} x2={f2(bx)} y2="900" />);
  }
  const sy = 560, t = (sy - HZ) / (900 - HZ);
  return (
    <svg className={cls} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`sacLf${cls}`} gradientUnits="userSpaceOnUse" x1="0" y1={HZ} x2="0" y2="900">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".35" stopColor="#fff" stopOpacity=".22" />
          <stop offset="1" stopColor="#fff" stopOpacity=".32" />
        </linearGradient>
      </defs>
      <g stroke={`url(#sacLf${cls})`} strokeWidth={sw}>{l}</g>
      <line x1={f2(800 - half * t)} y1={sy} x2={f2(800 + half * t)} y2={sy} stroke="#fff" strokeOpacity=".09" strokeWidth={sw * 1.2} />
    </svg>
  );
}
function trackLines() {
  return (
    <>
      <div className="tk-surf" />
      {trackSvg(8, 2600, 2.5, "tk-d")}
      {trackSvg(5, 1500, 4.5, "tk-m")}
      <div className="tk-hz" />
      <div className="tk-fade" />
    </>
  );
}
function mandala() {
  const p: ReactNode[] = [];
  for (let k = 0; k < 16; k++) p.push(<ellipse key={`a${k}`} cx="50" cy="20" rx="4.4" ry="12" transform={`rotate(${k * 22.5} 50 50)`} fill="#f5d36b" fillOpacity=".085" />);
  for (let k = 0; k < 16; k++) p.push(<ellipse key={`b${k}`} cx="50" cy="34" rx="2.8" ry="7.5" transform={`rotate(${k * 22.5 + 11.25} 50 50)`} fill="#f5d36b" fillOpacity=".11" />);
  for (let k = 0; k < 32; k++) p.push(<circle key={`c${k}`} cx="50" cy="4.6" r=".9" transform={`rotate(${k * 11.25} 50 50)`} fill="#f5d36b" fillOpacity=".3" />);
  return (
    <div className="mdl">
      <svg viewBox="0 0 100 100">{p}</svg>
    </div>
  );
}
const THEMES: (() => ReactNode)[] = [
  trackLines,
  () => (
    <>
      <div className="bm" style={{ left: "6vw" }} />
      <div className="bm r" style={{ left: "72vw", animationDelay: "-3s" }} />
      <div className="stg" style={{ bottom: "10svh", width: "min(54vw,72svh)", aspectRatio: "6/1" }} />
    </>
  ),
  mandala,
];

const words = (s: string) =>
  s.trim().split(" ").map((x, i, arr) => (
    <span key={i}>
      <span className="m">
        <span className="wd">{x}</span>
      </span>
      {i < arr.length - 1 ? " " : ""}
    </span>
  ));

type Layer = { bg: HTMLDivElement; th: HTMLDivElement; w: HTMLDivElement; sh: HTMLDivElement; fig: HTMLDivElement; gl: HTMLDivElement; f: HTMLImageElement; tl: HTMLDivElement; tr: HTMLDivElement; k: HTMLDivElement; wd: HTMLElement[] };

export function Hero() {
  const [active, setActive] = useState(0);
  const heroRef = useRef<HTMLElement | null>(null);
  const refs = useRef<Partial<Record<keyof Layer, HTMLElement>>[]>(SL.map(() => ({})));
  const api = useRef<{ goTo: (i: number) => void; rel: (d: number) => void }>({ goTo: () => {}, rel: () => {} });
  const set = (i: number, key: keyof Layer) => (el: HTMLElement | null) => {
    if (el) refs.current[i]![key] = el;
  };
  const alignHero = () => {
    const top = heroRef.current?.getBoundingClientRect().top;
    if (top !== undefined && top < -1) window.scrollTo({ left: 0, top: window.scrollY + top, behavior: "instant" });
  };
  const selectSlide = (i: number) => { alignHero(); api.current.goTo(i); };

  useEffect(() => {
    // preload the other two figures
    SL.slice(1).forEach((s) => {
      const im = new Image();
      im.src = s.img;
    });
  }, []);

  useEffect(() => {
    const L: Layer[] = refs.current.map((r) => ({ ...(r as unknown as Layer), wd: Array.from((r.tl as HTMLElement).querySelectorAll<HTMLElement>(".wd")) }));
    const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
    let vh = innerHeight, disp = 0, frame = 0, current = 0, cur = -1;
    const show = (e: HTMLElement, on: boolean) => { e.style.visibility = on ? "visible" : "hidden"; };
    const setBackdropWillChange = (enabled: boolean) => {
      L.forEach((layer) => { layer.bg.style.willChange = enabled ? "clip-path" : "auto"; });
    };

    function render(pos: number) {
      const W = innerWidth, H = vh, mobile = W < 700 || W < vh, m = mobile ? 0.6 : 1, cx = W / 2, cy = H * 0.55, R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
      const v = L.map((_, i) => (i ? clamp((pos - (i - 1) - 0.04) / 0.7, 0, 1) : 1));
      for (let i = 0; i < N; i++) {
        const d = pos - i, ad = Math.abs(d), o = L[i]!, on = ad < 1, sg = d >= 0 ? 1 : -1;
        const hide = i < N - 1 && v[i + 1]! >= 1;
        show(o.bg, !hide && v[i]! > 0);
        o.bg.style.clipPath = i === 0 || v[i]! >= 1 ? "none" : `circle(${R * SS(v[i]!)}px at 50% 55%)`;
        [o.th, o.w, o.sh, o.fig, o.tl, o.tr].forEach((e) => show(e, on));
        o.tr.setAttribute("aria-hidden", String(Math.round(pos) !== i));
        if (!on) continue;
        o.th.style.opacity = String(1 - SS(clamp(ad / 0.85, 0, 1)));
        o.th.style.transform = `translate3d(${-sg * W * 0.06 * E3(clamp(ad / 0.85, 0, 1))}px,0,0) scale(${1 + ad * 0.08})`;
        o.w.style.opacity = String(1 - SS(clamp(ad / 0.9, 0, 1)));
        o.w.style.transform = `translate3d(${-sg * W * 0.45 * E3(clamp(ad / 0.9, 0, 1))}px,0,0)`;
        o.gl.style.opacity = String(1 - clamp(ad / 0.7, 0, 1));
        o.gl.style.transform = `scale(${1 + ad * 0.18})`;
        let x, y, sc, rt, op;
        if (d < 0) {
          const f = clamp((d + 0.6) / 0.6, 0, 1), e = E3(f);
          x = (1 - e) * W * 0.09; y = (1 - e) * H * (mobile ? 0.05 : 0.1); sc = 0.88 + 0.12 * e; rt = (1 - e) * 4; op = clamp(f * 1.6, 0, 1);
        } else {
          const f = clamp(d / 0.45, 0, 1), e = SS(f);
          x = -e * W * 0.12; y = -e * H * (mobile ? 0.025 : 0.08); sc = 1 - 0.1 * e; rt = -4 * e; op = 1 - f;
        }
        o.f.style.opacity = String(op);
        o.f.style.transform = `translate3d(${x}px,${y}px,0) rotate(${rt}deg) scale(${sc})`;
        o.sh.style.opacity = String(op);
        o.sh.style.transform = `translate3d(${x}px,0,0)`;
        const P = d < 0 ? clamp((d + 0.5) / 0.5, 0, 1) : clamp((0.5 - d) / 0.5, 0, 1), st = d > 0 ? -1 : 1;
        o.wd.forEach((e, k) => {
          const p = clamp((P - k * 0.07) / 0.58, 0, 1);
          e.style.transform = `translate3d(0,${st * (1 - E3(p)) * 110}%,0)`;
        });
        o.k.style.opacity = String(P);
        o.k.style.transform = `translate3d(0,${st * (1 - P) * 20 * m}px,0)`;
        const pr = clamp(P * 1.5 - 0.5, 0, 1);
        o.tr.style.opacity = String(pr);
        o.tr.style.transform = `translate3d(0,${st * (1 - pr) * 44 * m}px,0)`;
      }
      const c = Math.round(pos);
      if (c !== cur) {
        cur = c;
        setActive(c);
        L.forEach((o, i) => {
          o.fig.classList.toggle("on", i === c);
          o.th.classList.toggle("on", i === c);
          o.sh.classList.toggle("on", i === c);
        });
      }
    }
    function goTo(i: number) {
      const next = (i + N) % N;
      if (next === current) return;
      current = next;
      cancelAnimationFrame(frame);
      if (reduce) {
        setBackdropWillChange(false);
        disp = next;
        render(disp);
        return;
      }
      setBackdropWillChange(true);
      const from = disp, start = performance.now(), duration = 650;
      const animate = (now: number) => {
        const t = clamp((now - start) / duration, 0, 1);
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        disp = from + (next - from) * e;
        render(disp);
        if (t < 1) frame = requestAnimationFrame(animate);
        else {
          disp = next;
          render(disp);
          setBackdropWillChange(false);
        }
      };
      frame = requestAnimationFrame(animate);
    }
    const hero = L[0]!.bg.closest(".sh-hero");
    const onResize = () => { vh = innerHeight; render(disp); };
    const onKey = (e: KeyboardEvent) => {
      if (!hero?.contains(document.activeElement)) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        alignHero();
        goTo(current + (e.key === "ArrowRight" ? 1 : -1));
      }
    };
    api.current = { goTo, rel: (d) => goTo(current + d) };
    addEventListener("resize", onResize);
    addEventListener("keydown", onKey);

    render(0);

    return () => {
      removeEventListener("resize", onResize);
      removeEventListener("keydown", onKey);
      cancelAnimationFrame(frame);
      setBackdropWillChange(false);
    };
  }, []);

  const hid = (i: number) => ({ visibility: i === 0 ? ("visible" as const) : ("hidden" as const) });
  const s = SL[active]!;

  return (
    <div className="sac-hero-root">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,300;1,400&display=swap" precedence="default" />
      <div className="sh-track">
        <section ref={heroRef} className="sh-hero" aria-roledescription="carousel" aria-label="Featured">
          <h1 className="sh-sr">{s.a + s.e}</h1>
          <div className="sh-stage">
            {SL.map((sl, i) => (
              <div key={`bg${i}`} ref={set(i, "bg")} aria-hidden className="bg" style={{ ...hid(i), ["--rm" as string]: sl.rm[0], ["--rm2" as string]: sl.rm[1], background: i === 0 ? "linear-gradient(to bottom,#3d1408 0%,#6a240e 30%,#a8462a 42%,#8a3a22 100%)" : `radial-gradient(90% 95% at 50% 55%,${sl.bg})` }} />
            ))}
            {SL.map((sl, i) => (
              <div key={`c${i}`} style={{ display: "contents" }}>
                <div ref={set(i, "th")} aria-hidden className="th" style={hid(i)}>{THEMES[i]!()}</div>
                <div ref={set(i, "w")} aria-hidden className="w" style={{ ...hid(i), ["--z" as string]: sl.z }}>{sl.w}</div>
                <div ref={set(i, "sh")} aria-hidden className="sh" style={{ ...hid(i), ["--fy" as string]: sl.fy }} />
                <div ref={set(i, "fig")} className="fig" style={hid(i)}>
                  <div ref={set(i, "gl")} aria-hidden className={i === 0 ? "gl gl-weak" : "gl"} style={{ ["--g" as string]: sl.g }} />
                  <img ref={set(i, "f")} className="f" src={sl.img} alt={i === active ? sl.alt : ""} aria-hidden={i !== active} width={1600} height={900} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} decoding="async" />
                </div>
              </div>
            ))}
            <div className={active === 0 ? "veil veil-lite" : "veil"} aria-hidden />
            {SL.map((sl, i) => (
              <div key={`t${i}`} style={{ display: "contents" }}>
                <div ref={set(i, "tl")} className="tl" aria-hidden style={{ ...hid(i), ["--ac" as string]: sl.ac }}>
                  <div ref={set(i, "k")} className="k">{sl.k}</div>
                  <div className="h1">
                    {words(sl.a)} <em>{words(sl.e)}</em>
                  </div>
                </div>
                <div ref={set(i, "tr")} className="tr" style={hid(i)}>
                  <p className="pp">{sl.p}</p>
                  <div className="sh-actions">
                    <Link to="/events" tabIndex={i === active ? 0 : -1} className="sh-cta group inline-flex shrink-0 items-center gap-2 bg-primary px-4 py-3 text-[12px] font-bold uppercase tracking-[0.12em] text-primary-foreground sm:gap-3 sm:px-6 sm:py-3.5 sm:tracking-[0.16em]">
                      Explore events
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1 sm:h-4 sm:w-4" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="sh-sp" aria-hidden>
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} style={{ left: `${8 + i * 10.5}%`, ["--t" as string]: `${14 + ((i * 7) % 9)}s`, ["--dl" as string]: `${-(i * 3.3)}s`, ["--dx" as string]: `${(i % 2 ? 1 : -1) * (20 + i * 6)}px` }} />
            ))}
          </div>
          <div className="sh-tabs">
            {SL.map((sl, i) => (
              <button type="button" key={sl.k} className={i === active ? "on" : ""} aria-pressed={i === active} onClick={() => selectSlide(i)}>{sl.k}</button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
